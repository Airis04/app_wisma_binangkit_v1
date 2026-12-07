import { writeFile, unlink } from 'node:fs/promises';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as pause } from 'node:timers/promises';
import { createEnvironment, MigrationStartupError, reservationInput } from '../tests/support.mjs';
import { createMidtransFixture, wibTime } from '../tests/midtrans-fixture.mjs';

// Interaktif hanya memakai DB sementara yang dibuat helper, bukan data aplikasi.
const mock = process.argv.includes('--mock');
const rabbit = process.argv.includes('--rabbitmq');
if (rabbit && !process.env.RABBITMQ_URL?.trim()) {
  console.error('Isi RABBITMQ_URL untuk menjalankan worker Sandbox dengan RabbitMQ.');
  process.exit(1);
}
if (!mock && (process.env.MIDTRANS_ENABLED !== 'true' || process.env.MIDTRANS_ENVIRONMENT !== 'sandbox' ||
    !process.env.MIDTRANS_SERVER_KEY || !process.env.MIDTRANS_SIGNATURE_SECRET_KEY)) {
  console.error('Lengkapi konfigurasi sandbox pada .env.sandbox.local. Nilai credential tidak ditampilkan.');
  process.exit(1);
}
let app, provider, worker, credentialsFile, closing = false;
async function close() {
  if (closing) return;
  closing = true;
  if (worker?.pid && worker.exitCode === null) {
    const exited = once(worker, 'exit');
    worker.kill();
    await Promise.race([exited, pause(3000)]);
    if (worker.exitCode === null && process.platform === 'win32') {
      spawnSync('taskkill.exe', ['/PID', String(worker.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
    }
  }
  if (credentialsFile) await unlink(credentialsFile).catch(() => {});
  await app?.close(); await provider?.close();
}
for (const signal of ['SIGINT','SIGTERM']) process.on(signal, () => close().then(() => process.exit(0)));
try {
  if (mock) provider = await createMidtransFixture();
  app = await createEnvironment({ portOverride: 3109, envOverrides: provider?.env ?? {
    MIDTRANS_ENABLED: 'true', MIDTRANS_ENVIRONMENT: 'sandbox', MIDTRANS_SERVER_KEY: process.env.MIDTRANS_SERVER_KEY,
    MIDTRANS_SIGNATURE_SECRET_KEY: process.env.MIDTRANS_SIGNATURE_SECRET_KEY,
    MIDTRANS_MERCHANT_ID: process.env.MIDTRANS_MERCHANT_ID ?? '',
    MIDTRANS_FINISH_URL: process.env.MIDTRANS_FINISH_URL ?? 'http://127.0.0.1:3109/api/payments/midtrans/return',
  } });
  credentialsFile = path.join(app.root, 'sandbox-session.json');
  if (rabbit || process.argv.includes('--worker')) {
    worker = spawn(process.execPath, ['--import', 'tsx', 'scripts/stage2-worker.mjs'], {
      windowsHide: true, stdio: ['ignore', 'inherit', 'inherit'],
      env: { ...app.env, RABBITMQ_URL: rabbit ? app.env.RABBITMQ_URL : '',
        RABBITMQ_STAGE2_QUEUE: `wisma.stage2.${path.basename(app.root)}`,
        STAGE2_TEST_QUEUE: rabbit ? '1' : '', NOTIFICATION_PUSH_WEBHOOK_URL: '', NOTIFICATION_PUSH_WEBHOOK_TOKEN: '' },
    });
    worker.on('error', () => console.error('Worker sesi belum dapat dijalankan.'));
  }
  await writeFile(credentialsFile, JSON.stringify({ mode: mock ? 'provider-tiruan' : 'midtrans-sandbox',
    base_url: app.base, admin_email: 'admin@example.test', guest_email: 'tamu1@example.test', password: app.password,
  }, null, 2), { mode: 0o600 });
  if (mock) {
    const token = await app.login('tamu1@example.test');
    const create = async unit => {
      const result = await app.reserve(token, reservationInput(unit, '2031-06-10','2031-06-12'));
      if (result.status !== 201) throw new Error('Fixture reservasi gagal');
      return result.data.data.id_reservasi;
    };
    const automatic = async id => {
      const result = await app.request(`/api/mobile/reservations/${id}/payments`, { token, method: 'POST', body: { channel: 'MIDTRANS' } });
      if (result.status !== 200) throw new Error('Fixture pembayaran gagal');
      return result.data.data.pembayaran.order_id;
    };
    const notify = body => app.request('/api/payments/midtrans/notification', { method: 'POST', body });
    const paid = await create('UNT-900001');
    await notify(provider.status(await automatic(paid), { transaction_status: 'settlement', settlement_time: wibTime() }));
    const manual = await create('UNT-900002'); await app.upload(manual, token);
    const review = await create('UNT-900003'), order = await automatic(review);
    await app.pool.query("UPDATE reservations SET status_pesanan='Batal', batas_pembayaran=now()-interval '1 minute' WHERE id_reservasi=$1", [review]);
    await app.pool.query("UPDATE payment_attempts SET expires_at=now()-interval '1 minute' WHERE id_reservasi=$1", [review]);
    await notify(provider.status(order, { transaction_status: 'settlement', settlement_time: wibTime() }));
  }
  console.log(`${mock ? 'Provider tiruan (bukan transaksi Midtrans nyata)' : 'Midtrans sandbox'} siap: ${app.base}`);
  if (!mock) console.log('Server sesi siap; otorisasi key dan pembukaan checkout belum dibuktikan. Gunakan npm run sandbox:check untuk probe konfigurasi.');
  console.log(`Akun uji disimpan di berkas lokal privat: ${credentialsFile}`);
  console.log('Jangan menjalankan suite/build .next-pp-test bersamaan. Ctrl+C menutup server dan menghapus DB sesi ini.');
  if (!process.argv.includes('--smoke')) await new Promise(resolve => app.server.once('exit', resolve));
} catch (error) {
  if (error instanceof MigrationStartupError) console.error(error.message);
  console.error('Sesi sandbox belum siap; periksa konfigurasi dan log uji lokal. Tidak ada reset data aplikasi.');
  process.exitCode = 1;
} finally { await close(); }
