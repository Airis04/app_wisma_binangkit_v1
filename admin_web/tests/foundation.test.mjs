import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile, writeFile, mkdir, unlink } from 'node:fs/promises';
import path from 'node:path';
import { createEnvironment, reservationInput } from './support.mjs';

let app, one, two, admin;
const fixture = `pp-test-${randomUUID()}.webp`;
before(async () => {
  await mkdir('public/uploads/payments', { recursive: true });
  // Dibuat sebelum startup untuk membuktikan static files juga tidak membocorkan bukti.
  await writeFile(`public/uploads/payments/${fixture}`, 'private test fixture');
  app = await createEnvironment();
  one = await app.login('tamu1@example.test'); two = await app.login('tamu2@example.test');
  admin = await app.adminLogin();
});
after(async () => { await app?.close(); await unlink(`public/uploads/payments/${fixture}`).catch(() => {}); });
const create = (token, input, key = randomUUID()) => app.reserve(token, input, key);

test('Alur nyata: reservasi → upload gagal → lanjut pesanan yang sama → verifikasi admin', async () => {
  const created = await create(one, reservationInput());
  assert.equal(created.status, 201);
  const id = created.data.data.id_reservasi;
  assert.equal(created.data.data.total_tagihan, 400000);
  assert.ok(created.data.data.batas_pembayaran);
  assert.equal((await app.upload(id, one, false)).status, 400);
  const stillWaiting = await app.request(`/api/mobile/reservations/${id}`, { token: one });
  assert.equal(stillWaiting.data.data.status_pesanan, 'Menunggu Pembayaran');
  const uploaded = await app.upload(id, one);
  assert.equal(uploaded.status, 200);
  assert.equal(uploaded.data.data.id_reservasi, id);
  assert.equal(uploaded.data.data.status_pesanan, 'Menunggu Konfirmasi');
  assert.equal((await app.upload(id, one)).status, 200);
  const proof = uploaded.data.data.bukti_bayar;
  assert.equal((await app.request(proof)).status, 401);
  assert.equal((await app.request(proof, { token: two })).status, 404);
  const authorized = await app.request(proof, { token: one });
  assert.equal(authorized.status, 200);
  assert.match(authorized.response.headers.get('cache-control'), /no-store/);
  assert.equal((await app.request(proof, { cookie: admin })).status, 200);
  const approved = await app.adminAction('setujuiReservasi', id, admin);
  assert.equal(approved.status, 200); assert.equal(approved.success, true);
  assert.equal((await app.request(`/api/mobile/reservations/${id}`, { token: one })).data.data.status_pesanan, 'Selesai');
  assert.equal((await app.adminAction('tolakReservasi', id, admin)).success, false);
});

test('URL static lama, path privat, dan image optimizer tidak membuka bukti', async () => {
  for (const url of [`/uploads/payments/${fixture}`, `/private/payments/${fixture}`]) {
    assert.equal((await app.request(url)).status, 404);
    assert.equal((await app.request(url, { cookie: admin })).status, 404);
  }
  const optimizer = await app.request(`/_next/image?url=${encodeURIComponent(`/uploads/payments/${fixture}`)}&w=640&q=75`);
  assert.equal(optimizer.status, 400);
  const nginx = await readFile('../infra/nginx/wisma-binangkit.conf', 'utf8');
  assert.match(nginx, /location \^~ \/uploads\/payments\/ \{ return 404; \}/);
});

test('20 permintaan bersamaan hanya menghasilkan satu alokasi pada slot sama', async () => {
  const input = reservationInput('UNT-900002');
  const results = await Promise.all(Array.from({ length: 20 }, (_, i) => create(i % 2 ? one : two, input)));
  assert.ok(results.every((r) => [201, 409].includes(r.status)));
  const ids = new Set(results.filter((r) => r.status === 201).map((r) => r.data.data.id_reservasi));
  assert.equal(ids.size, 1);
  const rows = await app.pool.query("SELECT count(*)::int AS count FROM reservations WHERE id_unit='UNT-900002' AND status_pesanan <> 'Batal'");
  assert.equal(rows.rows[0].count, 1);
});

test('Idempotency-Key menjaga ID yang sama saat retry bersamaan dan menolak perubahan payload', async () => {
  const key = randomUUID(); const input = reservationInput('UNT-900003');
  const responses = await Promise.all(Array.from({ length: 8 }, () => create(one, input, key)));
  assert.ok(responses.every((r) => r.status === 201));
  assert.equal(new Set(responses.map((r) => r.data.data.id_reservasi)).size, 1);
  assert.equal((await create(one, reservationInput('UNT-900003', '2030-06-15', '2030-06-17'), key)).status, 409);
});

test('Key sama pada unit berbeda secara bersamaan tidak membuat alokasi ganda', async () => {
  const key = randomUUID();
  const results = await Promise.all([
    create(one, reservationInput('UNT-900007'), key),
    create(one, reservationInput('UNT-900008'), key),
  ]);
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
  const rows = await app.pool.query('SELECT count(*)::int AS count FROM reservations WHERE id_user=$1 AND kunci_idempotensi=$2', ['USR-900001', key]);
  assert.equal(rows.rows[0].count, 1);
});

test('Checkout eksklusif: check-in hari checkout diizinkan, irisan malam dan tanggal invalid ditolak', async () => {
  assert.equal((await create(one, reservationInput('UNT-900004'))).status, 201);
  assert.equal((await create(two, reservationInput('UNT-900004', '2030-06-12', '2030-06-14'))).status, 201);
  assert.equal((await create(two, reservationInput('UNT-900004', '2030-06-11', '2030-06-13'))).status, 409);
  assert.equal((await create(two, reservationInput('UNT-900004', '2030-02-30', '2030-03-04'))).status, 400);
});

test('Hold kedaluwarsa melepas slot dan upload terlambat tidak mengambil alokasi baru', async () => {
  const initial = await create(one, reservationInput('UNT-900005'));
  const id = initial.data.data.id_reservasi;
  await app.pool.query("UPDATE reservations SET batas_pembayaran=now()-interval '1 minute' WHERE id_reservasi=$1", [id]);
  assert.equal((await create(two, reservationInput('UNT-900005'))).status, 201);
  assert.equal((await app.upload(id, one)).status, 409);
  assert.equal((await app.request(`/api/mobile/reservations/${id}`, { token: one })).data.data.status_pesanan, 'Batal');
});

test('Penolakan admin melepas slot; persetujuan/penolakan bersamaan tidak menimpa keputusan', async () => {
  const initial = await create(one, reservationInput('UNT-900006'));
  const id = initial.data.data.id_reservasi; await app.upload(id, one);
  const results = await Promise.all([app.adminAction('tolakReservasi', id, admin), app.adminAction('tolakReservasi', id, admin)]);
  assert.equal(results.filter((r) => r.success).length, 1);
  assert.equal((await create(two, reservationInput('UNT-900006'))).status, 201);
});

test('Migration additive menjaga data lama dan memberi masa tenggang', async () => {
  const client = await app.pool.connect();
  try {
    await client.query('BEGIN'); await client.query('CREATE SCHEMA migration_fixture');
    await client.query('SET LOCAL search_path TO migration_fixture');
    await client.query(await readFile('prisma/migrations/20261028000000_baseline/migration.sql', 'utf8'));
    await client.query("INSERT INTO users VALUES('USR-000001','Nama lama','lama@example.test','hash-lama','0811',NULL,'tamu',now())");
    await client.query("INSERT INTO units VALUES('UNT-000001','Unit lama','Kamar Luar',100000,2,'WiFi',NULL,'Tersedia')");
    await client.query("INSERT INTO reservations VALUES('RES-000001','USR-000001','UNT-000001','2030-06-10','2030-06-12',200000,'/uploads/payments/lama.webp','Menunggu Pembayaran',now())");
    await client.query(await readFile('prisma/migrations/20261028010000_foundation/migration.sql', 'utf8'));
    const user = (await client.query('SELECT nama_lengkap,password,versi_token FROM users')).rows[0];
    assert.equal(user.nama_lengkap, 'Nama lama'); assert.equal(user.password === 'hash-lama', true); assert.equal(user.versi_token, 0);
    const reservation = (await client.query('SELECT total_tagihan,bukti_bayar,batas_pembayaran FROM reservations')).rows[0];
    assert.equal(reservation.total_tagihan, 200000); assert.equal(reservation.bukti_bayar, '/uploads/payments/lama.webp'); assert.ok(reservation.batas_pembayaran);
  } finally { await client.query('ROLLBACK'); client.release(); }
});

test('Reset menolak alur lama, kode kedaluwarsa, brute force, replay; mencabut sesi lama', async () => {
  const legacy = await app.request('/api/mobile/auth/forgot-password', { method: 'POST', body: { email: 'tamu2@example.test', no_telepon: '081234567890', password_baru: app.password } });
  assert.equal(legacy.status, 400);
  const requestCode = async () => {
    const result = await app.request('/api/mobile/auth/forgot-password', { method: 'POST', body: { email: 'tamu2@example.test' } });
    assert.equal(result.status, 200); assert.equal('code' in result.data.data, false);
    const id = result.data.data.challenge_id;
    const mail = JSON.parse(await readFile(path.join(app.root, 'private/dev-mail', `${id}.json`), 'utf8'));
    return { challenge_id: id, code: mail.code, password_baru: `${app.password}new` };
  };
  const reset = (body) => app.request('/api/mobile/auth/reset-password', { method: 'POST', body });
  const expired = await requestCode();
  await app.pool.query("UPDATE password_resets SET kedaluwarsa_at=now()-interval '1 minute' WHERE id_reset=$1", [expired.challenge_id]);
  assert.equal((await reset(expired)).status, 400);
  const limited = await requestCode();
  const wrong = limited.code === '000000' ? '111111' : '000000';
  const failures = await Promise.all(Array.from({ length: 6 }, () => reset({ ...limited, code: wrong })));
  assert.ok(failures.every((r) => r.status === 400));
  assert.equal((await reset(limited)).status, 400);
  const valid = await requestCode();
  assert.equal((await reset({ challenge_id: valid.challenge_id, password_baru: valid.password_baru })).status, 400);
  const simultaneous = await Promise.all([reset(valid), reset(valid)]);
  assert.deepEqual(simultaneous.map((r) => r.status).sort(), [200, 400]);
  assert.equal((await reset(valid)).status, 400);
  assert.equal((await app.request('/api/mobile/auth/me', { token: two })).status, 401);
  const login = await app.request('/api/mobile/auth/login', { method: 'POST', body: { email: 'tamu2@example.test', password: valid.password_baru } });
  assert.equal(login.status, 200);
  const throttled = await app.request('/api/mobile/auth/forgot-password', { method: 'POST', body: { email: 'tamu2@example.test' } });
  assert.equal(throttled.status, 429);
});
