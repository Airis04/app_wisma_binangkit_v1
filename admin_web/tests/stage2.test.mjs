import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { before, after, test } from 'node:test';
import sharp from 'sharp';
import { createEnvironment, reservationInput } from './support.mjs';
import { wibTime } from './midtrans-fixture.mjs';

const exec = promisify(execFile);
const day = offset => wibTime(new Date(Date.now() + offset * 86400000)).slice(0, 10);
const owner = 'USR-900001', adminId = 'USR-900003';
let app, ops, db, guest, other, admin, primary, coupon, ticketMessage, complaintId;
before(async () => {
  app = await createEnvironment({ portOverride: 3115 });
  const originalDb = process.env.DATABASE_URL;
  try {
    process.env.DATABASE_URL = app.env.DATABASE_URL;
    const prismaExport = (await import('../lib/prisma.ts')).default;
    db = prismaExport.default ?? prismaExport;
    ops = await import('../lib/stay-operations.ts');
  } finally { process.env.DATABASE_URL = originalDb; }
  guest = await app.login('tamu1@example.test');
  other = await app.login('tamu2@example.test');
  admin = await app.adminLogin();
});
after(async () => {
  await db?.$disconnect();
  await app?.close();
});

const calendar = (unit, key, guestId) => ({
  idUnit: unit, admin: adminId, start: new Date(day(0)), end: new Date(day(1)),
  note: 'Catatan operasional uji', guest: guestId, key,
});

test('Blok, pemesanan luar aplikasi, status aktual dan satu hitungan loyalitas', async () => {
  await db.policyRevision.create({ data: { kind: 'LOYALTY', admin_id: adminId, reason: 'Konfigurasi sintetis',
    settings: { enabled: true, stays: 1, percent: 20, validDays: 7 } } });
  const unit = 'UNT-900001';
  const input = reservationInput(unit, day(0), day(1));
  const block = randomUUID();
  await ops.createCalendarEntry(calendar(unit, block));
  assert.equal((await app.quote(guest, input)).data.data.available, false);
  await ops.releaseUnitBlock(block, adminId);
  const key = randomUUID();
  await Promise.all([ops.createCalendarEntry(calendar(unit, key, owner)), ops.createCalendarEntry(calendar(unit, key, owner))]);
  const order = await db.reservation.findFirstOrThrow({ where: { source: 'EXTERNAL', id_unit: unit } });
  primary = order.id_reservasi;
  assert.equal((await app.request(`/api/mobile/reservations/${primary}`, { token: guest })).data.data.status_pembayaran, 'Pembayaran luar aplikasi belum tercatat');
  await assert.rejects(ops.recordStay(primary, adminId, 'out'));
  await ops.recordStay(primary, adminId, 'in');
  await Promise.all([ops.recordStay(primary, adminId, 'out'), ops.recordStay(primary, adminId, 'out')]);
  const view = await app.request('/api/mobile/loyalty', { token: guest });
  assert.equal(view.data.data.completed, 1);
  assert.equal(view.data.data.available.length, 1);
  assert.equal((await app.request(`/api/mobile/reservations/${primary}`, { token: guest })).data.data.status_menginap, 'Selesai menginap');
  coupon = view.data.data.available[0].id;
});

test('Kepemilikan kupon, nominal backend, dan perebutan satu kupon', async () => {
  const first = { ...reservationInput('UNT-900002', day(3), day(4)), coupon_id: coupon };
  const second = { ...first, id_unit: 'UNT-900003' };
  const quote = (token, input) => app.request('/api/mobile/reservations/check-availability', { method: 'POST', token, body: input });
  assert.equal((await quote(other, first)).status, 400);
  const quotes = await Promise.all([quote(guest, first), quote(guest, second)]);
  const values = quotes.map(row => row.data.data);
  assert.equal(values[0].rincian_harga.discount_percent, 20);
  assert.equal(values[0].total_tagihan, values[0].rincian_harga.subtotal - values[0].rincian_harga.diskon);
  const reserve = (input, pricing) => app.request('/api/mobile/reservations', { method: 'POST', token: guest,
    headers: { 'Idempotency-Key': randomUUID() }, body: { ...input, quote_token: pricing.quote_token } });
  const results = await Promise.all([reserve(first, values[0]), reserve(second, values[1])]);
  assert.equal(results.filter(r => r.status === 201).length, 1);
  assert.equal(results.filter(r => r.status === 400).length, 1);
});

test('Aduan, lampiran privat, serta pengiriman ulang', async () => {
  const key = randomUUID();
  const image = await sharp({ create: { width: 8, height: 8, channels: 3, background: 'white' } }).png().toBuffer();
  const route = `/api/mobile/reservations/${primary}/ticket`;
  function send() {
    const form = new FormData();
    form.set('subject', 'Kondisi unit');
    form.set('body', 'Mohon periksa fasilitas.');
    form.set('attachment', new Blob([image], { type: 'image/png' }), 'aduan.png');
    return app.request(route, { method: 'POST', token: guest, body: form, headers: { 'Idempotency-Key': key } });
  }
  const results = await Promise.all([send(), send()]);
  assert.ok(results.every(result => result.status === 200 && result.data.data.ticket.messages.length === 1));
  complaintId = results[0].data.data.ticket.id;
  assert.equal(results[0].data.data.ticket.messages[0].sender.kind, 'GUEST');
  ticketMessage = results[0].data.data.ticket.messages[0].id;
  const url = `/api/tickets/attachments/${ticketMessage}`;
  assert.equal((await app.request(route, { token: other })).status, 404);
  assert.equal((await app.request(url, { token: other })).status, 404);
  assert.equal((await app.request(url)).status, 401);
  assert.equal((await app.request(url, { token: guest })).status, 200);
  assert.equal((await app.request(url, { cookie: admin })).status, 200);
  await db.user.update({ where: { id_user: adminId }, data: { foto_profil: '/uploads/profiles/admin-uji.webp' } });
  await db.complaintMessage.create({ data: { ticket_id: complaintId, sender_id: adminId, request_key: randomUUID(),
    from_admin: true, body: 'Pesan balasan uji.' } });
  const conversation = await app.request(route, { token: guest });
  const sender = conversation.data.data.ticket.messages.at(-1).sender;
  assert.equal(sender.kind, 'ADMIN');
  assert.equal(sender.avatar, '/uploads/profiles/admin-uji.webp');
  assert.equal('id_user' in sender, false);
});

test('Outbox dan ekspor PDF/XLSX memakai filter serta hak admin', async () => {
  const ids = [];
  for (const format of ['PDF', 'XLSX']) {
    const item = await db.reportExport.create({ data: { admin_id: adminId, format,
      filter: { dari: day(0), sampai: day(2), unit: 'UNT-900001' } } });
    ids.push(item.id);
    await db.outboxJob.create({ data: { kind: 'REPORT', payload: { exportId: item.id } } });
  }
  const work = () => exec(process.execPath, ['--import', 'tsx', 'scripts/stage2-worker.mjs', '--once'], {
    timeout: 60000, env: { ...app.env, RABBITMQ_URL: '', NOTIFICATION_PUSH_WEBHOOK_URL: '', NOTIFICATION_PUSH_WEBHOOK_TOKEN: '' },
  });
  await Promise.all([work(), work()]);
  const guestInbox = await app.request('/api/mobile/notices', { token: guest });
  assert.equal(guestInbox.data.data.filter(row => row.title === 'Kupon loyalitas tersedia').length, 1);
  assert.equal(guestInbox.data.data.find(row => row.title === 'Kupon loyalitas tersedia').sender.kind, 'SYSTEM');
  assert.equal(guestInbox.data.data.find(row => row.title === 'Anda membuat reservasi').sender.kind, 'SELF');
  assert.equal(guestInbox.data.data.find(row => row.title === 'Pengelola membalas aduan Anda').sender.avatar, '/uploads/profiles/admin-uji.webp');
  assert.equal(Number(guestInbox.response.headers.get('x-notice-unread')), guestInbox.data.data.length);
  const read = guestInbox.data.data.find(row => row.title === 'Pesan aduan Anda terkirim');
  assert.equal(read.sender.kind, 'SELF');
  await app.request('/api/mobile/notices', { method: 'POST', token: other, body: { id: read.id } });
  const unchanged = await app.request('/api/mobile/notices', { token: guest });
  assert.equal(unchanged.data.data.find(row => row.id === read.id).read_at, null);
  await app.request('/api/mobile/notices', { method: 'POST', token: guest, body: { id: read.id } });
  const seen = await app.request('/api/mobile/notices', { token: guest });
  assert.ok(seen.data.data.find(row => row.id === read.id).read_at);
  const adminInbox = await app.request('/notifikasi', { cookie: admin });
  const inboxPage = await adminInbox.response.text();
  assert.match(inboxPage, /Pesan aduan dari tamu/);
  assert.match(inboxPage, /Buka percakapan/);
  const otherInbox = await app.request('/api/mobile/notices', { token: other });
  assert.equal(otherInbox.data.data.some(row => row.title === 'Kupon loyalitas tersedia'), false);
  for (const [i, id] of ids.entries()) {
    const url = `/api/admin/reports/${id}`;
    assert.equal((await app.request(url, { token: guest })).status, 401);
    const exported = await app.request(url, { cookie: admin });
    assert.equal(exported.status, 200);
    const file = Buffer.from(await exported.response.arrayBuffer());
    assert.ok(file.toString('ascii', 0, 4).startsWith(i === 0 ? '%PDF' : 'PK'));
  }
});

test('Beberapa aturan kupon berjalan bersamaan dan terbit otomatis saat tanggal check-out lewat', async () => {
  const loyalty = await import('../lib/loyalty.ts');
  await db.policyRevision.create({ data: { kind: 'LOYALTY', admin_id: adminId, reason: 'Dua aturan sintetis',
    settings: { enabled: true, rules: [{ stays: 1, percent: 5, validDays: 30 }, { stays: 2, percent: 10, validDays: 30 }] } } });
  const user = await db.user.findUniqueOrThrow({ where: { email: 'tamu2@example.test' } });
  for (const [from, to] of [[-5, -4], [-3, -2]]) {
    await ops.createCalendarEntry({ idUnit: 'UNT-900002', admin: adminId, start: new Date(day(from)), end: new Date(day(to)),
      note: 'Menginap lampau', guest: user.id_user, key: randomUUID() });
  }
  for (let i = 0; i < 2; i++) await db.$transaction(tx => loyalty.issueCoupons(tx, user.id_user)); // idempoten
  const view = await loyalty.loyaltyView(db, user.id_user);
  assert.equal(view.completed, 2);
  assert.deepEqual(view.available.map(coupon => coupon.percent).sort((a, b) => a - b), [5, 5, 10]);
  assert.equal(view.rules.length, 2);
  // Koneksi pool yang menganggur ditutup pg setelah 10 detik; tanpa jeda, penghapusan database uji memutusnya dan memicu uncaughtException.
  await new Promise(resolve => setTimeout(resolve, 11_000));
});
