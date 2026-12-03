import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { createEnvironment, reservationInput } from './support.mjs';
import { createMidtransFixture, wibTime } from './midtrans-fixture.mjs';

let app, provider, one, two, admin, serial = 0;
before(async () => {
  provider = await createMidtransFixture();
  app = await createEnvironment({ envOverrides: provider.env });
  one = await app.login('tamu1@example.test'); two = await app.login('tamu2@example.test'); admin = await app.adminLogin();
});
after(async () => { await app?.close(); await provider?.close(); });
const route = id => `/api/mobile/reservations/${id}/payments`;
async function reserve() {
  const start = new Date(Date.UTC(2031, 0, 1 + serial++ * 3));
  const input = reservationInput('UNT-900001', start.toISOString().slice(0,10), new Date(+start + 2*86400000).toISOString().slice(0,10));
  const result = await app.reserve(one, input);
  assert.equal(result.status, 201);
  return result.data.data;
}
const pay = (id, token = one, channel = 'MIDTRANS', extra = {}) => app.request(route(id), { token, method: 'POST', body: { channel, ...extra } });
const check = id => app.request(`${route(id)}/status`, { token: one, method: 'POST' });
const notify = body => app.request('/api/payments/midtrans/notification', { method: 'POST', body });
async function row(id) { return (await app.pool.query('SELECT * FROM payment_attempts WHERE id_reservasi=$1', [id])).rows[0]; }
async function resetCheck(id) { await app.pool.query("UPDATE payment_attempts SET next_check_at=now()-interval '1 second' WHERE id_reservasi=$1", [id]); }
async function setup() {
  const reservation = await reserve();
  assert.equal((await pay(reservation.id_reservasi)).status, 200);
  return { reservation, payment: await row(reservation.id_reservasi), id: reservation.id_reservasi };
}
async function income() {
  const result = await app.request('/api/admin/payments?from=2030-01-01&to=2034-01-01', { cookie: admin });
  assert.equal(result.status, 200);
  return result.data.data.income;
}

test('Nominal snapshot, expiry asli, kepemilikan dan URL privat', async () => {
  const reservation = await reserve(), id = reservation.id_reservasi;
  const calls = provider.state.snapCalls;
  assert.equal((await pay(id, two)).status, 404);
  const result = await pay(id, one, 'MIDTRANS', { gross_amount: 1, total_tagihan: 1 });
  assert.equal(result.status, 200);
  const payment = await row(id), remote = provider.orders.get(payment.provider_order_id);
  assert.equal(remote.amount, reservation.total_tagihan);
  assert.equal(provider.state.snapCalls, calls + 1);
  assert.equal(payment.expected_amount, 400000);
  assert.equal(new Date(payment.expires_at).toISOString(), reservation.batas_pembayaran);
  const anchored = new Date(remote.input.expiry.start_time.replace(' ', 'T').replace(' +0700', '+07:00'));
  assert.ok(Math.abs(+anchored + 15*60000 - +new Date(reservation.batas_pembayaran)) < 1000);
  assert.equal(remote.input.page_expiry, undefined);
  assert.deepEqual(remote.input.enabled_payments, ['bca_va','bni_va','permata_va']);
  assert.equal(remote.input.callbacks.finish, app.base + '/api/payments/midtrans/return');
  assert.match(result.data.data.pembayaran.checkout_url, /^https:\/\/app.sandbox.midtrans.com\//);
  assert.equal((await app.request(route(id), { method: 'POST', body: { channel: 'MIDTRANS' } })).status, 401);
  assert.equal((await app.request(`/api/mobile/reservations/${id}`, { token: two })).status, 404);
  const list = await app.request('/api/mobile/reservations/me', { token: one });
  assert.equal(list.data.data.find(r => r.id_reservasi === id).pembayaran.checkout_url, null);
  assert.ok(!JSON.stringify(result.data).includes('snap_token'));
  assert.match(result.response.headers.get('cache-control'), /no-store/);
});

test('Sepuluh permintaan bersamaan dan respons retry memulihkan satu intent', async () => {
  const reservation = await reserve(), id = reservation.id_reservasi;
  const before = provider.state.snapCalls;
  provider.state.delayCreate = 500;
  try {
    const responses = await Promise.all(Array.from({ length: 10 }, () => pay(id)));
    assert.ok(responses.every(r => [200,202].includes(r.status)));
    assert.equal(provider.state.snapCalls, before + 1);
    assert.equal(new Set(responses.map(r => r.data.data.pembayaran.id_pembayaran)).size, 1);
    const retry = await pay(id);
    assert.equal(retry.data.data.pembayaran.checkout_url, (await row(id)).checkout_url);
    assert.equal(retry.data.data.id_reservasi, id);
    assert.equal(retry.data.data.batas_pembayaran, reservation.batas_pembayaran);
  } finally { provider.state.delayCreate = 0; }
});

test('Panggilan provider tidak menahan row lock unit', async () => {
  const reservation = await reserve(), id = reservation.id_reservasi;
  const before = provider.state.snapCalls;
  provider.state.delayCreate = 1200;
  const running = pay(id);
  try {
    const until = Date.now() + 10000;
    while (provider.state.snapCalls === before && Date.now() < until) await new Promise(resolve => setTimeout(resolve, 15));
    assert.ok(provider.state.snapCalls > before);
    await app.pool.query("SELECT id_unit FROM units WHERE id_unit='UNT-900001' FOR UPDATE NOWAIT");
    assert.equal((await running).status, 200);
  } finally { provider.state.delayCreate = 0; }
});

test('Respons Snap terputus: 404 belum gagal; regenerasi memakai order sama dan token lama invalid', async () => {
  const reservation = await reserve(), id = reservation.id_reservasi;
  provider.state.dropNext = true;
  assert.equal((await pay(id)).status, 503);
  const original = await row(id), remote = provider.orders.get(original.provider_order_id), oldToken = remote.token;
  assert.equal(original.status, 'UNKNOWN');
  await resetCheck(id);
  assert.equal((await check(id)).status, 202);
  assert.equal((await row(id)).status, 'UNKNOWN');
  await resetCheck(id);
  assert.equal((await pay(id)).status, 200);
  const recovered = await row(id);
  assert.equal(recovered.id_payment, original.id_payment);
  assert.equal(recovered.provider_order_id, original.provider_order_id);
  assert.notEqual(provider.orders.get(original.provider_order_id).token, oldToken);
  assert.equal(provider.orders.get(original.provider_order_id).generations, 2);
  assert.equal(recovered.expires_at.getTime(), original.expires_at.getTime());
});

test('Provider sukses tetapi persist URL gagal: intent tetap ada dan dapat dipulihkan', async () => {
  const reservation = await reserve(), id = reservation.id_reservasi;
  await app.pool.query("CREATE FUNCTION reject_test_checkout() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.id_reservasi='" + id + "' AND NEW.checkout_url IS NOT NULL THEN RAISE EXCEPTION 'fixture'; END IF; RETURN NEW; END $$");
  await app.pool.query('CREATE TRIGGER reject_test_checkout BEFORE UPDATE ON payment_attempts FOR EACH ROW EXECUTE FUNCTION reject_test_checkout()');
  try { assert.equal((await pay(id)).status, 503); }
  finally { await app.pool.query('DROP TRIGGER reject_test_checkout ON payment_attempts; DROP FUNCTION reject_test_checkout()'); }
  const original = await row(id);
  assert.equal(original.status, 'UNKNOWN');
  await resetCheck(id);
  assert.equal((await pay(id)).status, 200);
  assert.equal((await row(id)).provider_order_id, original.provider_order_id);
});

test('Minimum expiry menolak Snap tanpa memperpanjang hold atau mengunci jalur manual', async () => {
  const reservation = await reserve(), id = reservation.id_reservasi;
  await app.pool.query("UPDATE reservations SET batas_pembayaran=now()+interval '4 minutes' WHERE id_reservasi=$1", [id]);
  const before = provider.state.snapCalls;
  const result = await pay(id);
  assert.equal(result.status, 409); assert.equal(result.data.code, 'INSUFFICIENT_HOLD');
  assert.equal(provider.state.snapCalls, before); assert.equal(await row(id), undefined);
  assert.equal((await pay(id, one, 'MANUAL')).status, 200);
});

test('Jalur manual dan otomatis bersamaan hanya memilih satu jalur; bukti review tidak dilewati', async () => {
  const reservation = await reserve(), id = reservation.id_reservasi;
  const responses = await Promise.all([pay(id, one, 'MANUAL'), pay(id)]);
  assert.equal(responses.filter(r => r.status === 200).length, 1);
  assert.equal(responses.filter(r => r.status === 409).length, 1);
  const payment = await row(id);
  if (payment.channel === 'MIDTRANS') assert.equal((await app.upload(id, one)).status, 409);
  else { assert.equal((await app.upload(id, one)).status, 200); assert.equal((await pay(id)).status, 409); }
  const manual = await reserve();
  assert.equal((await app.upload(manual.id_reservasi, one)).status, 200);
  assert.equal((await pay(manual.id_reservasi)).status, 409);
});

test('Signature baru wajib; Server Key lama, invalid signature, currency/nominal/order tidak cocok ditolak', async () => {
  const { payment, id } = await setup();
  const pending = provider.status(payment.provider_order_id);
  assert.equal((await notify({ ...pending, signature_key: '0'.repeat(128) })).status, 401);
  assert.equal((await notify(provider.sign(pending, provider.serverKey))).status, 401);
  assert.equal((await notify(provider.sign({ ...pending, currency: 'USD' }))).status, 422);
  assert.equal((await notify(provider.sign({ ...pending, gross_amount: '1.00' }))).status, 422);
  assert.equal((await notify(provider.sign({ ...pending, order_id: 'WB-unknown' }))).status, 404);
  assert.equal((await row(id)).status, 'READY');
  assert.equal((await notify(pending)).status, 200);
  assert.equal((await row(id)).status, 'PENDING');
  assert.equal((await notify(provider.sign({ ...pending, transaction_id: randomUUID() }))).status, 422);
});

test('Webhook tidak percaya status yang tidak terikat signature: kanonik GET Status menentukan hasil', async () => {
  const { payment, id } = await setup();
  const pending = provider.status(payment.provider_order_id);
  assert.equal((await notify({ ...pending, transaction_status: 'settlement', settlement_time: wibTime() })).status, 200);
  assert.equal((await row(id)).status, 'PENDING');
});

test('Settlement, duplikat dan notifikasi lama tidak menggandakan pemasukan atau menurunkan status', async () => {
  const before = await income();
  const { payment, id, reservation } = await setup();
  const settled = provider.status(payment.provider_order_id, { transaction_status: 'settlement', settlement_time: wibTime() });
  assert.equal((await notify(settled)).status, 200);
  assert.equal((await notify(settled)).status, 200);
  assert.equal((await notify({ ...settled, transaction_status: 'pending' })).status, 200);
  const saved = await row(id);
  assert.equal(saved.status, 'PAID'); assert.equal(saved.needs_review, false); assert.ok(saved.confirmed_at);
  assert.equal((await app.request(`/api/mobile/reservations/${id}`, { token: one })).data.data.status_reservasi, 'Terkonfirmasi');
  assert.equal((await pay(id)).status, 409);
  assert.equal(await income(), before + reservation.total_tagihan);
});

test('Notifikasi bersamaan diproses sekali; busy dapat dicoba ulang', async () => {
  const before = await income();
  const { payment, id } = await setup();
  const settled = provider.status(payment.provider_order_id, { transaction_status: 'settlement', settlement_time: wibTime() });
  provider.state.delayStatus = 300;
  let responses;
  try { responses = await Promise.all(Array.from({ length: 8 }, () => notify(settled))); }
  finally { provider.state.delayStatus = 0; }
  assert.ok(responses.every(r => [200,503].includes(r.status)));
  assert.equal((await notify(settled)).status, 200);
  assert.equal((await row(id)).status, 'PAID');
  assert.equal(await income(), before + 400000);
});

test('Rekonsiliasi owner memakai status yang sama, dibatasi frekuensi dan tidak mengandalkan webhook', async () => {
  const { payment, id, reservation } = await setup();
  provider.status(payment.provider_order_id);
  await resetCheck(id);
  const before = provider.state.statusCalls;
  await Promise.all(Array.from({ length: 8 }, () => check(id)));
  assert.equal(provider.state.statusCalls, before + 1);
  provider.status(payment.provider_order_id, { transaction_status: 'settlement', settlement_time: wibTime() });
  await resetCheck(id);
  const result = await check(id);
  assert.equal(result.data.data.pembayaran.status, 'PAID');
  assert.equal(result.data.data.id_reservasi, id);
  assert.equal(result.data.data.batas_pembayaran, reservation.batas_pembayaran);
});

test('Kegagalan sementara webhook 503 dapat dipulihkan tanpa kehilangan pembayaran', async () => {
  const { payment, id } = await setup();
  const settled = provider.status(payment.provider_order_id, { transaction_status: 'settlement', settlement_time: wibTime() });
  provider.state.unavailable = true;
  try { assert.equal((await notify(settled)).status, 503); }
  finally { provider.state.unavailable = false; }
  assert.notEqual((await row(id)).status, 'PAID');
  assert.equal((await notify(settled)).status, 200);
  assert.equal((await row(id)).status, 'PAID');
});

test('Pending, gagal, expired dan fraud challenge tidak menjadi lunas; pending lama tidak menghidupkan transaksi terminal', async () => {
  const { payment, id } = await setup();
  let body = provider.status(payment.provider_order_id, { payment_type: 'credit_card', transaction_status: 'capture', fraud_status: 'challenge' });
  assert.equal((await notify(body)).status, 200);
  assert.notEqual((await row(id)).status, 'PAID'); assert.equal((await row(id)).needs_review, true);
  body = provider.status(payment.provider_order_id, { transaction_status: 'deny' });
  assert.equal((await notify(body)).status, 200); assert.equal((await row(id)).status, 'FAILED');
  body = provider.status(payment.provider_order_id, { transaction_status: 'expire' });
  assert.equal((await notify(body)).status, 200); assert.equal((await row(id)).status, 'EXPIRED');
  body = provider.status(payment.provider_order_id, { transaction_status: 'pending' });
  assert.equal((await notify(body)).status, 200); assert.equal((await row(id)).status, 'EXPIRED');
  assert.equal((await pay(id)).status, 409);
  body = provider.status(payment.provider_order_id, { transaction_status: 'settlement', settlement_time: wibTime() });
  assert.equal((await notify(body)).status, 200);
  assert.equal((await row(id)).status, 'PAID');
});

async function expire(id) {
  const deadline = new Date(Date.now() - 60000);
  await app.pool.query("UPDATE reservations SET status_pesanan='Batal', batas_pembayaran=$2 WHERE id_reservasi=$1", [id, deadline]);
  await app.pool.query('UPDATE payment_attempts SET expires_at=$2, created_at=$3, next_check_at=NULL WHERE id_reservasi=$1', [id, deadline, new Date(+deadline - 15*60000)]);
  return deadline;
}
test('Dibayar sebelum tenggat dengan webhook terlambat: konfirmasi jika slot masih bebas', async () => {
  const { payment, id } = await setup();
  const deadline = await expire(id);
  const body = provider.status(payment.provider_order_id, { transaction_status: 'settlement', settlement_time: wibTime(new Date(+deadline - 30000)) });
  assert.equal((await notify(body)).status, 200);
  const saved = await row(id);
  assert.equal(saved.status, 'PAID'); assert.equal(saved.needs_review, false); assert.ok(saved.confirmed_at);
});

test('Dana terlambat saat slot sudah dipegang tamu lain: catat sekali, perlu pemeriksaan, jangan ganggu tamu lain', async () => {
  const before = await income();
  const { payment, id, reservation } = await setup();
  const deadline = await expire(id);
  const other = await app.reserve(two, reservationInput('UNT-900001', reservation.tgl_checkin, reservation.tgl_checkout));
  assert.equal(other.status, 201);
  const body = provider.status(payment.provider_order_id, { transaction_status: 'settlement', settlement_time: wibTime(new Date(+deadline - 30000)) });
  assert.equal((await notify(body)).status, 200);
  const saved = await row(id);
  assert.equal(saved.status, 'PAID'); assert.equal(saved.needs_review, true); assert.equal(saved.review_reason, 'SLOT_REALLOCATED');
  assert.equal((await app.pool.query('SELECT status_pesanan FROM reservations WHERE id_reservasi=$1', [id])).rows[0].status_pesanan, 'Batal');
  assert.equal((await app.request(`/api/mobile/reservations/${other.data.data.id_reservasi}`, { token: two })).data.data.status_pesanan, 'Menunggu Pembayaran');
  assert.equal(await income(), before + 400000);
});

test('Dibayar setelah hold meskipun slot bebas tetap perlu pemeriksaan; unknown saat expiry tidak dianggap gagal', async () => {
  const { payment, id } = await setup();
  await expire(id);
  provider.status(payment.provider_order_id);
  await check(id);
  assert.equal((await row(id)).needs_review, true);
  const settled = provider.status(payment.provider_order_id, { transaction_status: 'settlement', settlement_time: wibTime() });
  assert.equal((await notify(settled)).status, 200);
  const saved = await row(id);
  assert.equal(saved.status, 'PAID'); assert.equal(saved.needs_review, true);
  assert.equal(saved.review_reason, 'PAID_AFTER_HOLD_OR_TIME_UNKNOWN');
});

test('Keuangan manual juga tepat sekali, laporan dan monitor admin tidak membocorkan checkout privat', async () => {
  const before = await income();
  const reservation = await reserve(), id = reservation.id_reservasi;
  assert.equal((await app.upload(id, one)).status, 200);
  assert.equal((await app.adminAction('setujuiReservasi', id, admin)).success, true);
  assert.equal((await app.adminAction('setujuiReservasi', id, admin)).success, false);
  assert.equal(await income(), before + 400000);
  assert.equal((await app.request('/api/admin/payments')).status, 401);
  const monitor = await app.request('/api/admin/payments?review=1', { cookie: admin });
  assert.equal(monitor.status, 200);
  assert.ok(monitor.data.data.payments.every(p => p.needs_review));
  assert.ok(!JSON.stringify(monitor.data).includes('checkout_url'));
  assert.ok(!JSON.stringify(monitor.data).includes('snap_token'));
  const page = await fetch(app.base + '/pembayaran/transaksi', { headers: { Cookie: admin } });
  assert.equal(page.status, 200);
  assert.match(await page.text(), /Transaksi pembayaran/);
});

test('Redirect sukses palsu tidak mengubah pembayaran dan API lain tetap membutuhkan autentikasi', async () => {
  const { id } = await setup();
  const before = await row(id), money = await income();
  const normal = await fetch(app.base+'/api/payments/midtrans/return');
  const html = await normal.text();
  assert.match(html,/Aplikasi terbaru/); assert.match(html,/Periksa status pembayaran/);
  const intent = html.match(/href="(intent:\/\/payment\/return#Intent;scheme=wismabinangkit;package=com\.example\.tamu_mobile;[^"\s]+)"/);
  assert.ok(intent, 'Android return link should target the Wisma Binangkit package');
  const fallback = intent[1].match(/;S\.browser_fallback_url=([^;]+);end$/);
  assert.ok(fallback, 'The browser needs a fallback when the installed APK cannot open the link');
  assert.equal(decodeURIComponent(fallback[1]), `${app.base}/api/payments/midtrans/return#cara-kembali`);
  assert.match(normal.headers.get('content-security-policy'),/default-src 'none'/);
  assert.equal(normal.headers.get('referrer-policy'),'no-referrer');
  for(let i=0;i<3;i++) {
    const response=await fetch(app.base+'/api/payments/midtrans/return?transaction_status=settlement&status_code=200&order_id='+id+'&redirect=https://example.com');
    assert.equal(response.status,200); assert.equal(await response.text(),html);
  }
  assert.ok(!html.includes(id));
  assert.deepEqual(await row(id),before); assert.equal(await income(),money);
  assert.notEqual((await row(id)).status, 'PAID');
  assert.equal((await app.request(`${route(id)}/status`, { method: 'POST' })).status, 401);
});

test('Migration additive menjaga total/snapshot/status lama dan tidak merekayasa waktu bayar/menginap', async () => {
  const client = await app.pool.connect();
  try {
    await client.query('BEGIN'); await client.query('CREATE SCHEMA payment_migration_fixture');
    await client.query('SET LOCAL search_path TO payment_migration_fixture');
    for (const name of ['20261028000000_baseline','20261028010000_foundation','20261103000000_period_pricing']) {
      await client.query(await readFile(`prisma/migrations/${name}/migration.sql`, 'utf8'));
    }
    await client.query("INSERT INTO users(id_user,nama_lengkap,email,password,no_telepon,role) VALUES('USR-000001','Uji','legacy@example.test','fixture','08000','tamu')");
    await client.query("INSERT INTO units(id_unit,nama_unit,kategori,harga_per_malam,kapasitas,fasilitas) VALUES('UNT-000001','Legacy','Kamar Luar',999000,2,'WiFi')");
    for (const [id, status] of [['RES-000001','Selesai'],['RES-000002','Menunggu Konfirmasi'],['RES-000003','Menunggu Pembayaran']]) {
      await client.query("INSERT INTO reservations(id_reservasi,id_user,id_unit,tgl_checkin,tgl_checkout,total_tagihan,status_pesanan) VALUES($1,'USR-000001','UNT-000001','2031-01-01','2031-01-02',123456,$2)", [id,status]);
    }
    const before = (await client.query('SELECT * FROM reservations ORDER BY id_reservasi')).rows;
    await client.query(await readFile('prisma/migrations/20261126000000_midtrans_sandbox/migration.sql','utf8'));
    assert.deepEqual((await client.query('SELECT * FROM reservations ORDER BY id_reservasi')).rows, before);
    const payments = (await client.query('SELECT * FROM payment_attempts ORDER BY id_reservasi')).rows;
    assert.equal(payments.length, 2); assert.equal(payments[0].status, 'PAID'); assert.equal(payments[1].status, 'MANUAL_REVIEW');
    assert.ok(payments.every(p => p.expected_amount === 123456 && p.legacy && p.paid_at === null && p.confirmed_at === null));
  } finally { await client.query('ROLLBACK'); client.release(); }
});

test('Skema database hasil migration sesuai Prisma tanpa drift', () => {
  const result = spawnSync(process.execPath, ['node_modules/prisma/build/index.js','migrate','diff','--from-config-datasource','--to-schema','prisma/schema.prisma','--exit-code'], {
    env: app.env, encoding: 'utf8', windowsHide: true,
  });
  assert.equal(result.status, 0, result.stdout.replace(/postgres(?:ql)?:\/\/[^\s]+/g, '[database disembunyikan]'));
});

test('Admin menemukan intent lewat tenggat yang belum pasti tanpa menunggu tamu membuka aplikasi', async () => {
  const { id } = await setup();
  await expire(id);
  const result = await app.request('/api/admin/payments?review=1', { cookie: admin });
  assert.equal(result.status, 200);
  assert.ok(result.data.data.payments.some(p => p.id_reservasi === id && p.needs_review));
  assert.equal((await row(id)).review_reason, 'UNRESOLVED_AT_EXPIRY');
});

test('GET Status 404 mempertahankan sesi Snap valid; lanjut membuka URL sama tanpa create ulang', async () => {
  const { payment, id } = await setup();
  await resetCheck(id); await check(id);
  assert.equal((await row(id)).status, 'READY');
  await resetCheck(id);
  assert.equal((await pay(id)).status, 200);
  const saved = await row(id);
  assert.equal(saved.id_payment, payment.id_payment); assert.equal(saved.provider_order_id, payment.provider_order_id);
  assert.equal(saved.expires_at.getTime(), payment.expires_at.getTime());
  assert.equal(saved.checkout_url, payment.checkout_url);
  assert.equal(provider.orders.get(saved.provider_order_id).generations, 1);
});

test('Penolakan create 401/403/validasi dibedakan, tidak ada URL, dan retry tetap satu intent', async () => {
  for (const [http, code] of [[401,'SNAP_AUTH_REJECTED'],[403,'SNAP_PERMISSION_REJECTED'],[400,'SNAP_VALIDATION_REJECTED']]) {
    const reservation = await reserve(), id = reservation.id_reservasi;
    provider.state.createHttp = http;
    try {
      const rejected = await pay(id);
      assert.equal(rejected.status, 503); // Bukan 401 sesi login tamu.
      assert.equal(rejected.data.code, code);
      assert.equal(rejected.data.stage, 'snap_create');
      assert.equal(rejected.data.provider_http_status, http);
      assert.match(rejected.data.trace_id, /^[a-f0-9-]{36}$/);
      assert.ok(!JSON.stringify(rejected.data).includes(provider.serverKey));
      const saved = await row(id);
      assert.equal(saved.status, 'PREPARING'); assert.equal(saved.checkout_url, null);
      assert.equal(saved.last_error_code, code);
      const detail = await app.request(`/api/mobile/reservations/${id}`, { token: one });
      assert.equal(detail.data.data.pembayaran.status_checkout, 'CREATE_REJECTED');
      await resetCheck(id);
      provider.state.statusHttp = 403;
      try {
        const polled = await check(id);
        assert.equal(polled.data.code, 'STATUS_PERMISSION_REJECTED');
        assert.equal((await row(id)).last_error_code, code);
        assert.equal((await row(id)).status, 'PREPARING');
      } finally { provider.state.statusHttp = null; }
      provider.state.createHttp = null;
      await resetCheck(id);
      const recovered = await pay(id);
      assert.equal(recovered.status, 200);
      const final = await row(id);
      assert.equal(final.id_payment, saved.id_payment); assert.equal(final.provider_order_id, saved.provider_order_id);
      assert.equal(final.expires_at.getTime(), saved.expires_at.getTime());
    } finally { provider.state.createHttp = null; }
  }
});

test('Duplicate order dan HTTP 5xx tidak dianggap penolakan create pasti; hasil tetap ambigu', async () => {
  for (const http of [400,500]) {
    const reservation = await reserve(), id = reservation.id_reservasi;
    provider.state.createHttp = http; provider.state.createBody = { error_messages: ['order_id has already been taken'] };
    try {
      const result = await pay(id);
      assert.equal(result.status, 503); assert.equal(result.data.code, 'SNAP_RESPONSE_UNKNOWN');
      assert.equal((await row(id)).status, 'UNKNOWN');
    } finally { provider.state.createHttp = null; provider.state.createBody = null; }
  }
});

test('Penolakan GET Status 401/403 tidak menghapus checkout valid dan tidak menjadi transaksi gagal', async () => {
  for (const [http,code] of [[401,'STATUS_AUTH_REJECTED'],[403,'STATUS_PERMISSION_REJECTED']]) {
    const {id,payment} = await setup(); await resetCheck(id);
    provider.state.statusHttp = http;
    try {
      const result = await check(id);
      assert.equal(result.status,503); assert.equal(result.data.code,code);
      assert.equal(result.data.provider_http_status,http);
      const saved = await row(id);
      assert.equal(saved.checkout_url,payment.checkout_url); assert.equal(saved.status,'READY');
      const before = provider.state.snapCalls;
      assert.equal((await pay(id)).status,200);
      assert.equal(provider.state.snapCalls,before);
    } finally { provider.state.statusHttp = null; }
  }
});

test('HTTP 201 dengan token/URL tidak sah tetap ambigu dan tidak dikirim sebagai checkout valid', async () => {
  const reservation = await reserve(), id = reservation.id_reservasi;
  provider.state.createHttp = 201;
  provider.state.createBody = { token: 'private-test-token', redirect_url: 'https://evil.example/checkout' };
  try {
    const result = await pay(id);
    assert.equal(result.status,503); assert.equal(result.data.code,'SNAP_RESPONSE_INVALID');
    assert.equal(result.data.provider_http_status,201);
    assert.ok(!JSON.stringify(result.data).includes('private-test-token'));
    const saved = await row(id); assert.equal(saved.status,'UNKNOWN'); assert.equal(saved.checkout_url,null);
  } finally { provider.state.createHttp = null; provider.state.createBody = null; }
});

test('Transaksi provider sudah pending tetapi checkout hilang tidak dibuat ulang dan ditandai untuk pemeriksaan', async () => {
  const reservation = await reserve(), id = reservation.id_reservasi;
  provider.state.dropNext = true;
  assert.equal((await pay(id)).status, 503);
  const original = await row(id), calls = provider.state.snapCalls;
  provider.status(original.provider_order_id);
  await resetCheck(id);
  assert.equal((await pay(id)).status, 200);
  const saved = await row(id);
  assert.equal(saved.status, 'PENDING'); assert.equal(saved.needs_review, true);
  assert.equal(saved.review_reason, 'CHECKOUT_REFERENCE_MISSING'); assert.equal(saved.id_payment, original.id_payment);
  assert.equal(provider.state.snapCalls, calls);
  assert.equal((await pay(id, one, 'MANUAL')).status, 409);
});
