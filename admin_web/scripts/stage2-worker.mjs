import { randomUUID } from 'node:crypto';
import { setTimeout as pause } from 'node:timers/promises';
import amqp from 'amqplib';
import prismaExport from '../lib/prisma.ts';
import { getStageReport, readReportFilter } from '../lib/stage2-reports.ts';
import { reportFile } from './stage2-report-files.mjs';

const prisma = prismaExport.default ?? prismaExport;
const maxAttempts = 8;
const queue = process.env.RABBITMQ_STAGE2_QUEUE || 'wisma.stage2.jobs';
const broker = process.env.RABBITMQ_URL;
const push = process.env.NOTIFICATION_PUSH_WEBHOOK_URL;
const pushSecret = process.env.NOTIFICATION_PUSH_WEBHOOK_TOKEN;
const once = process.argv.includes('--once');
let running = true;
let transport;
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { running = false; });

function reportTransport(next) {
  if (transport === next) return;
  transport = next;
  if (next === 'rabbitmq') console.info('[stage2-worker] RabbitMQ terhubung');
  else if (broker) console.warn('[stage2-worker] RabbitMQ belum tersedia. Outbox PostgreSQL aktif.');
  else console.info('[stage2-worker] Outbox PostgreSQL aktif');
}

async function releaseExpiredHolds() {
  await prisma.$executeRaw`
    WITH units_to_lock AS (
      SELECT u.id_unit FROM units u WHERE EXISTS (
        SELECT 1 FROM schedule_changes s JOIN reservations r ON s.id_reservasi = r.id_reservasi
        WHERE r.id_unit = u.id_unit AND s.status = 'AWAITING_PAYMENT' AND s.deadline <= now()
      ) ORDER BY u.id_unit LIMIT 30 FOR UPDATE SKIP LOCKED
    )
    UPDATE schedule_changes s SET status = 'EXPIRED', checkout_url = NULL
    FROM reservations r, units_to_lock u WHERE r.id_reservasi = s.id_reservasi AND r.id_unit = u.id_unit
      AND s.status = 'AWAITING_PAYMENT' AND s.deadline <= now()`;
  await prisma.$executeRaw`
    WITH units_to_lock AS (
      SELECT u.id_unit FROM units u WHERE EXISTS (
        SELECT 1 FROM reservations r WHERE r.id_unit = u.id_unit
          AND r.status_pesanan = 'Menunggu Pembayaran' AND r.batas_pembayaran <= now()
      ) ORDER BY u.id_unit LIMIT 30 FOR UPDATE SKIP LOCKED
    )
    UPDATE reservations r SET status_pesanan = 'Batal'
    FROM units_to_lock u WHERE r.id_unit = u.id_unit
      AND r.status_pesanan = 'Menunggu Pembayaran' AND r.batas_pembayaran <= now()`;
}

async function claim(id) {
  const lease = randomUUID();
  const rows = await prisma.$queryRaw`
    UPDATE outbox_jobs SET lease = ${lease}::uuid, lease_until = now() + interval '3 minutes', attempts = attempts + 1
    WHERE id = (
      SELECT id FROM outbox_jobs WHERE done_at IS NULL AND failed_at IS NULL AND available_at <= now()
        AND (lease_until IS NULL OR lease_until <= now()) AND (${id ?? null}::bigint IS NULL OR id = ${id ?? null}::bigint)
      ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED
    ) RETURNING id, kind, payload, lease, attempts`;
  return rows[0];
}

async function finish(job, update) {
  await prisma.$transaction(async tx => {
    const current = await tx.outboxJob.updateMany({ where: { id: job.id, lease: job.lease, done_at: null },
      data: { done_at: new Date(), lease: null, lease_until: null } });
    if (current.count && update) await update(tx);
  });
}

async function deliverNotice(job) {
  const data = job.payload;
  await finish(job, async tx => {
    const recipients = [];
    if (data.guest && data.guestTitle) {
      const guest = await tx.user.findFirst({ where: { id_user: data.guest, role: 'tamu' }, select: { id_user: true } });
      if (guest) recipients.push({ recipient_id: guest.id_user, title: data.guestTitle, guest: true });
    }
    if (data.adminTitle) {
      const admins = await tx.user.findMany({ where: { role: 'admin' }, select: { id_user: true } });
      recipients.push(...admins.map(admin => ({ recipient_id: admin.id_user, title: data.adminTitle, guest: false })));
    }
    for (const recipient of recipients) {
      await tx.userNotice.createMany({ data: { job_id: job.id, recipient_id: recipient.recipient_id,
        title: recipient.title, reservation_id: data.reservation, admin_path: data.adminPath }, skipDuplicates: true });
      if (recipient.guest && push && pushSecret) {
        await tx.outboxJob.create({ data: { kind: 'PUSH', payload: { recipient: recipient.recipient_id } } });
      }
    }
  });
}

async function pushNotice(job) {
  if (!push || !pushSecret) throw new Error('PUSH_NOT_CONFIGURED');
  const url = new URL(push);
  if (url.protocol !== 'https:' || url.username || url.password || url.hash || url.search) throw new Error('PUSH_NOT_CONFIGURED');
  const result = await fetch(url, { method: 'POST', redirect: 'error', signal: AbortSignal.timeout(8000),
    headers: { Authorization: `Bearer ${pushSecret}`, 'Content-Type': 'application/json', 'Idempotency-Key': `wisma-notice-${job.id}` },
    body: JSON.stringify({ recipient: job.payload.recipient, action: 'INBOX_UPDATED' }) });
  await result.body?.cancel();
  if (!result.ok) throw new Error('PUSH_REJECTED');
  await finish(job);
}

async function renderReport(job) {
  const report = await prisma.reportExport.findUnique({
    where: { id: job.payload.exportId }, select: { id: true, status: true, format: true, filter: true },
  });
  if (report?.status !== 'QUEUED') return finish(job);
  const input = readReportFilter(report.filter);
  if (!input) throw new Error('INVALID_FILTER');
  const bytes = await reportFile(await getStageReport(input.filter), report.format);
  await finish(job, tx => tx.reportExport.updateMany({
    where: { id: report.id, status: 'QUEUED' },
    data: { status: 'READY', content: new Uint8Array(bytes), completed_at: new Date() },
  }));
}

async function retry(job) {
  const delay = Math.min(15 * 60_000, 2000 * 2 ** (job.attempts - 1));
  const terminal = job.attempts >= maxAttempts;
  await prisma.$transaction(async tx => {
    const changed = await tx.outboxJob.updateMany({ where: { id: job.id, lease: job.lease, done_at: null },
      data: { lease: null, lease_until: null, published_until: null, available_at: new Date(Date.now() + delay),
        ...(terminal ? { failed_at: new Date() } : {}) } });
    if (changed.count && terminal && job.kind === 'REPORT') {
      await tx.reportExport.updateMany({ where: { id: job.payload.exportId, status: 'QUEUED' }, data: { status: 'FAILED' } });
    }
  });
  console.warn('[stage2-worker]', job.kind, String(job.id), terminal ? 'FAILED' : 'RETRY');
}

async function processOne(id) {
  const job = await claim(id);
  if (!job) return false;
  try {
    if (job.kind === 'NOTICE') await deliverNotice(job);
    else if (job.kind === 'REPORT') await renderReport(job);
    else if (job.kind === 'PUSH') await pushNotice(job);
    else throw new Error('UNKNOWN_JOB');
  } catch {
    await retry(job);
  }
  return true;
}

async function brokerLoop() {
  const connection = await amqp.connect(broker, { timeout: 5000 });
  try {
    let connected = true;
    connection.on('error', () => { connected = false; });
    connection.on('close', () => { connected = false; });
    const channel = await connection.createConfirmChannel();
    channel.on('error', () => { connected = false; });
    channel.on('close', () => { connected = false; });
    await channel.assertQueue(queue, { durable: true, autoDelete: process.env.STAGE2_TEST_QUEUE === '1' });
    await channel.prefetch(1);
    await channel.consume(queue, async message => {
      if (!message) { connected = false; return; }
      const id = message.content.toString('ascii');
      try {
        if (/^\d{1,18}$/.test(id)) await processOne(BigInt(id));
      } catch {
        await pause(1000);
        if (connected) channel.nack(message, false, true);
        return;
      }
      if (connected) channel.ack(message);
    });
    reportTransport('rabbitmq');
    while (running && connected) {
      await releaseExpiredHolds();
      const dispatched = await prisma.$queryRaw`
        UPDATE outbox_jobs SET published_until = now() + interval '1 minute'
        WHERE id IN (
          SELECT id FROM outbox_jobs WHERE done_at IS NULL AND failed_at IS NULL AND available_at <= now()
            AND (lease_until IS NULL OR lease_until <= now()) AND (published_until IS NULL OR published_until <= now())
          ORDER BY id LIMIT 20 FOR UPDATE SKIP LOCKED
        ) RETURNING id`;
      for (const row of dispatched) channel.sendToQueue(queue, Buffer.from(String(row.id)), { contentType: 'text/plain',
        persistent: true, messageId: String(row.id) });
      if (dispatched.length) await channel.waitForConfirms();
      await pause(1500);
    }
  } finally {
    await connection.close().catch(() => undefined);
  }
}

try {
  if (once) {
    if (broker) throw new Error('Gunakan mode lokal untuk --once.');
    await releaseExpiredHolds();
    for (let i = 0; i < 50; i++) {
      if (!await processOne()) break;
    }
  } else {
    let retryBrokerAt = 0;
    while (running) {
      try {
        if (broker && Date.now() >= retryBrokerAt) {
          try { await brokerLoop(); } catch { /* Lease outbox tetap berlaku saat broker gagal. */ }
          retryBrokerAt = Date.now() + 5000;
        }
        if (running) {
          reportTransport('postgresql');
          await releaseExpiredHolds();
          if (!await processOne()) await pause(1500);
        }
      } catch {
        console.warn('[stage2-worker] koneksi atau database belum tersedia');
        await pause(2500);
      }
    }
  }
} catch {
  console.error('[stage2-worker] proses belum dapat diselesaikan');
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
