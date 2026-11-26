import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createEnvironment, reservationInput } from './support.mjs';

let app, one, two, admin;
const page = '/unit/UNT-900001/tarif';
before(async () => {
  app = await createEnvironment();
  one = await app.login('tamu1@example.test'); two = await app.login('tamu2@example.test');
  admin = await app.adminLogin();
  await fetch(`${app.base}${page}`, { headers: { Cookie: admin } });
});
after(async () => { await app?.close(); });

const rule = (changes = {}) => ({ id_unit: 'UNT-900001', nama_tarif: 'Libur Uji', tgl_mulai: '2030-06-10', tgl_selesai: '2030-06-12', harga_per_malam: 350000, prioritas: 100, aktif: true, ...changes });
const save = (input, cookie = admin) => app.adminCall('saveRate', [input], cookie, page);
async function quote(input) {
  const result = await app.quote(one, input);
  assert.equal(result.status, 200); assert.equal(result.data.data.available, true);
  return result.data.data;
}
const submit = (input, token, key = randomUUID(), guest = one, extra = {}) => app.request('/api/mobile/reservations', {
  method: 'POST', token: guest, headers: { 'Idempotency-Key': key }, body: { ...input, quote_token: token, ...extra },
});

test('Semua malam normal termasuk weekend menggunakan tarif dasar; checkout eksklusif', async () => {
  const data = await quote(reservationInput('UNT-900001', '2030-06-01', '2030-06-08'));
  assert.equal(data.jumlah_malam, 7); assert.equal(data.total_tagihan, 1400000);
  assert.equal(data.rincian_harga.rincian_malam.length, 7);
  assert.ok(data.rincian_harga.rincian_malam.every((line) => line.tarif === 200000 && line.sumber === 'dasar'));
  assert.equal(data.rincian_harga.rincian_malam.at(-1).tanggal, '2030-06-07');
});

test('Pemilik menyimpan tarif periode dan seluruh malam khusus memakai tarif tersebut', async () => {
  assert.equal((await save(rule())).success, true);
  const data = await quote(reservationInput('UNT-900001', '2030-06-10', '2030-06-13'));
  assert.equal(data.total_tagihan, 1050000);
  assert.deepEqual(data.rincian_harga.rincian_malam.map((line) => line.tarif), [350000, 350000, 350000]);
  assert.ok(data.rincian_harga.rincian_malam.every((line) => line.nama_tarif === 'Libur Uji' && line.id_tarif));
});

test('Perjalanan melewati tarif normal dan periode khusus; simulasi web sama dengan API', async () => {
  const input = reservationInput('UNT-900001', '2030-06-08', '2030-06-14');
  const data = await quote(input);
  assert.deepEqual(data.rincian_harga.rincian_malam.map((line) => line.tarif), [200000, 200000, 350000, 350000, 350000, 200000]);
  assert.equal(data.rincian_harga.subtotal, 1650000); assert.equal(data.total_tagihan, 1650000);
  const preview = await app.adminCall('previewPrice', [input.id_unit, input.tgl_checkin, input.tgl_checkout], admin, page);
  assert.equal(preview.success, true); assert.ok(preview.text.includes('"total_tagihan":1650000'));
});

test('Prioritas lebih tinggi menang, aturan nonaktif diabaikan, unit lain tidak terpengaruh', async () => {
  assert.equal((await save(rule({ nama_tarif: 'Puncak Uji', tgl_mulai: '2030-06-11', tgl_selesai: '2030-06-11', harga_per_malam: 500000, prioritas: 200 }))).success, true);
  assert.equal((await save(rule({ nama_tarif: 'Draft Uji', harga_per_malam: 999999, prioritas: 999, aktif: false }))).success, true);
  const data = await quote(reservationInput('UNT-900001', '2030-06-10', '2030-06-13'));
  assert.deepEqual(data.rincian_harga.rincian_malam.map((line) => line.tarif), [350000, 500000, 350000]);
  assert.equal((await quote(reservationInput('UNT-900002'))).total_tagihan, 400000);
});

test('Benturan prioritas sama ditolak termasuk pada tanggal akhir; aktivasi draft juga divalidasi', async () => {
  const conflict = rule({ nama_tarif: 'Bentrok Uji', tgl_mulai: '2030-06-12', tgl_selesai: '2030-06-14' });
  assert.equal((await save(conflict)).success, false);
  assert.equal((await save({ ...conflict, aktif: false })).success, true);
  const draft = (await app.pool.query('SELECT id_tarif FROM unit_rates WHERE nama_tarif=$1', ['Bentrok Uji'])).rows[0];
  assert.equal((await save({ ...conflict, id_tarif: draft.id_tarif, aktif: true })).success, false);
  assert.equal((await app.pool.query('SELECT aktif FROM unit_rates WHERE id_tarif=$1', [draft.id_tarif])).rows[0].aktif, false);
  assert.equal((await save(rule({ nama_tarif: 'Periode Berikut', tgl_mulai: '2030-06-13', tgl_selesai: '2030-06-14' }))).success, true);
});

test('Tanggal kalender, urutan periode, nominal, prioritas, dan akses pemilik divalidasi', async () => {
  for (const input of [
    { tgl_mulai: '2030-02-30' }, { tgl_selesai: '2030-02-30' }, { tgl_selesai: '2030-06-09' },
    { harga_per_malam: 0 }, { harga_per_malam: -1 }, { harga_per_malam: 2147483648 },
    { prioritas: 0 }, { prioritas: 1001 },
  ]) assert.equal((await save(rule(input))).success, false);
  const before = (await app.pool.query('SELECT count(*)::int AS n FROM unit_rates')).rows[0].n;
  assert.equal((await save(rule({ nama_tarif: 'Anonim Uji' }), '')).success, false);
  assert.equal((await app.pool.query('SELECT count(*)::int AS n FROM unit_rates')).rows[0].n, before);
  assert.equal((await app.adminCall('deleteRate', ['UNT-900001'], admin, page)).success, false);
  assert.equal((await app.pool.query('SELECT count(*)::int AS n FROM unit_rates')).rows[0].n, before);
  assert.equal((await app.quote(one, reservationInput('UNT-900001', '2030-02-30', '2030-03-04'))).status, 400);
  assert.equal((await app.quote(one, reservationInput('UNT-900001', '2030-06-10', '2030-06-10'))).status, 400);
  assert.equal((await app.quote(one, reservationInput('UNT-900001', '2030-01-01', '2032-01-01'))).status, 400);
});

test('Penyimpanan aturan bersamaan tidak meloloskan benturan prioritas sama', async () => {
  const input = rule({ id_unit: 'UNT-900002', tgl_mulai: '2030-07-01', tgl_selesai: '2030-07-05' });
  const results = await Promise.all(Array.from({ length: 8 }, (_, i) => save({ ...input, nama_tarif: `Serentak ${i}` })));
  assert.equal(results.filter((result) => result.success).length, 1);
  assert.equal((await app.pool.query('SELECT count(*)::int AS n FROM unit_rates WHERE id_unit=$1', [input.id_unit])).rows[0].n, 1);
});

test('Tarif berubah setelah penawaran: tidak ada pesanan sebelum persetujuan ulang', async () => {
  const input = reservationInput('UNT-900003', '2030-08-10', '2030-08-12');
  const old = await quote(input); const key = randomUUID();
  assert.equal((await save(rule({ id_unit: input.id_unit, tgl_mulai: input.tgl_checkin, tgl_selesai: input.tgl_checkin }))).success, true);
  const changed = await submit(input, old.quote_token, key);
  assert.equal(changed.status, 409); assert.equal(changed.data.code, 'PRICE_CHANGED');
  assert.equal(changed.data.data.total_tagihan, 550000);
  assert.equal((await app.pool.query('SELECT count(*)::int AS n FROM reservations WHERE id_unit=$1', [input.id_unit])).rows[0].n, 0);
  const accepted = await submit(input, changed.data.data.quote_token, key);
  assert.equal(accepted.status, 201); assert.equal(accepted.data.data.total_tagihan, 550000);
  assert.deepEqual(accepted.data.data.rincian_harga.rincian_malam.map((line) => line.tarif), [350000, 200000]);
});

test('Perubahan tarif per malam tetap memerlukan persetujuan meskipun total tidak berubah', async () => {
  const input = reservationInput('UNT-900004', '2030-08-10', '2030-08-12');
  for (const [date, amount] of [['2030-08-10', 300000], ['2030-08-11', 100000]]) {
    assert.equal((await save(rule({ id_unit: input.id_unit, nama_tarif: date, tgl_mulai: date, tgl_selesai: date, harga_per_malam: amount }))).success, true);
  }
  const old = await quote(input);
  const rules = (await app.pool.query('SELECT id_tarif,tgl_mulai::text AS date FROM unit_rates WHERE id_unit=$1 ORDER BY tgl_mulai', [input.id_unit])).rows;
  for (const [i, existing] of rules.entries()) assert.equal((await save(rule({ id_unit: input.id_unit, id_tarif: existing.id_tarif, nama_tarif: existing.date, tgl_mulai: existing.date, tgl_selesai: existing.date, harga_per_malam: i ? 300000 : 100000 }))).success, true);
  const changed = await submit(input, old.quote_token);
  assert.equal(changed.status, 409); assert.equal(changed.data.data.total_tagihan, old.total_tagihan);
  assert.notEqual(changed.data.data.quote_token, old.quote_token);
});

test('Perubahan tarif dasar setelah penawaran juga meminta persetujuan ulang', async () => {
  const input = reservationInput('UNT-900004', '2031-01-01', '2031-01-03');
  const old = await quote(input);
  await app.pool.query('UPDATE units SET harga_per_malam=275000 WHERE id_unit=$1', [input.id_unit]);
  const changed = await submit(input, old.quote_token);
  assert.equal(changed.status, 409); assert.equal(changed.data.code, 'PRICE_CHANGED');
  assert.equal(changed.data.data.total_tagihan, 550000);
  assert.equal((await submit(input, changed.data.data.quote_token)).status, 201);
});

test('Tagihan tersimpan tidak berubah setelah tarif dasar/periode diubah atau dihapus; retry idempoten', async () => {
  const input = reservationInput('UNT-900005', '2030-09-01', '2030-09-03');
  const old = await quote(input); const key = randomUUID();
  const created = await submit(input, old.quote_token, key); assert.equal(created.status, 201);
  const id = created.data.data.id_reservasi;
  assert.equal((await save(rule({ id_unit: input.id_unit, tgl_mulai: input.tgl_checkin, tgl_selesai: '2030-09-02', harga_per_malam: 900000 }))).success, true);
  await app.pool.query('UPDATE units SET harga_per_malam=250000 WHERE id_unit=$1', [input.id_unit]);
  const retry = await submit(input, old.quote_token, key);
  assert.equal(retry.status, 201); assert.equal(retry.data.data.id_reservasi, id);
  assert.deepEqual(retry.data.data.rincian_harga, created.data.data.rincian_harga);
  const naturalRetry = await submit(input, undefined);
  assert.equal(naturalRetry.status, 201); assert.equal(naturalRetry.data.data.id_reservasi, id);
  const rate = (await app.pool.query('SELECT id_tarif FROM unit_rates WHERE id_unit=$1', [input.id_unit])).rows[0];
  assert.equal((await app.adminCall('deleteRate', [input.id_unit, rate.id_tarif], admin, page)).success, true);
  const stored = await app.request(`/api/mobile/reservations/${id}`, { token: one });
  assert.equal(stored.data.data.total_tagihan, 400000); assert.deepEqual(stored.data.data.rincian_harga, created.data.data.rincian_harga);
  assert.equal((await app.upload(id, one, false)).status, 400);
  assert.equal((await app.upload(id, one)).status, 200);
  const dashboard = await app.request('/dasbor', { cookie: admin });
  assert.equal(dashboard.status, 200); assert.ok((await dashboard.response.text()).includes('Rincian tagihan'));
  const history = await app.request('/api/mobile/reservations/me', { token: one });
  assert.deepEqual(history.data.data.find((row) => row.id_reservasi === id).rincian_harga, created.data.data.rincian_harga);
});

test('Nominal mobile dimanipulasi diabaikan; token palsu atau tanpa penawaran tidak mengalokasikan slot', async () => {
  const input = reservationInput('UNT-900006', '2030-10-01', '2030-10-03');
  const pricing = await quote(input);
  const missing = await submit(input, undefined); assert.equal(missing.status, 409); assert.equal(missing.data.code, 'PRICE_CONFIRMATION_REQUIRED');
  assert.equal((await submit(input, '0'.repeat(64))).status, 409);
  const created = await submit(input, pricing.quote_token, randomUUID(), one, { total_tagihan: 1, subtotal: 1, rincian_harga: { total_tagihan: 1 } });
  assert.equal(created.status, 201); assert.equal(created.data.data.total_tagihan, 400000); assert.equal(created.data.data.rincian_harga.subtotal, 400000);
  assert.equal((await app.request(`/api/mobile/reservations/${created.data.data.id_reservasi}`, { token: two })).status, 404);
});

test('Reservasi lama mempertahankan total asli dan tidak mengarang rincian dari tarif sekarang', async () => {
  await app.pool.query("INSERT INTO reservations(id_reservasi,id_user,id_unit,tgl_checkin,tgl_checkout,total_tagihan,status_pesanan) VALUES('RES-800001','USR-900001','UNT-900007','2030-11-10','2030-11-12',123456,'Menunggu Konfirmasi')");
  assert.equal((await save(rule({ id_unit: 'UNT-900007', tgl_mulai: '2030-11-10', tgl_selesai: '2030-11-12', harga_per_malam: 850000 }))).success, true);
  const data = (await app.request('/api/mobile/reservations/RES-800001', { token: one })).data.data;
  assert.equal(data.total_tagihan, 123456); assert.equal(data.rincian_harga, null);
  const dashboard = await app.request('/dasbor', { cookie: admin });
  assert.ok((await dashboard.response.text()).includes('Rincian tarif per malam tidak tersedia untuk pesanan lama'));
});

test('Perubahan tarif dan alokasi bersamaan mengikuti lock unit yang sama', async () => {
  const input = reservationInput('UNT-900008', '2030-12-10', '2030-12-12');
  const old = await quote(input);
  const [created, edited] = await Promise.all([
    submit(input, old.quote_token),
    save(rule({ id_unit: input.id_unit, tgl_mulai: input.tgl_checkin, tgl_selesai: '2030-12-11', harga_per_malam: 800000 })),
  ]);
  assert.equal(edited.success, true); assert.ok([201, 409].includes(created.status));
  if (created.status === 201) {
    assert.equal(created.data.data.total_tagihan, 400000);
    const stored = (await app.request(`/api/mobile/reservations/${created.data.data.id_reservasi}`, { token: one })).data.data;
    assert.equal(stored.total_tagihan, 400000);
  } else {
    assert.equal(created.data.code, 'PRICE_CHANGED'); assert.equal(created.data.data.total_tagihan, 1600000);
    assert.equal((await submit(input, created.data.data.quote_token)).status, 201);
  }
});

test('Migration harga additive mempertahankan reservasi lama tanpa mengisi rincian fiktif', async () => {
  const client = await app.pool.connect();
  try {
    await client.query('BEGIN'); await client.query('CREATE SCHEMA pricing_migration_fixture'); await client.query('SET LOCAL search_path TO pricing_migration_fixture');
    await client.query(await readFile('prisma/migrations/20261028000000_baseline/migration.sql', 'utf8'));
    await client.query(await readFile('prisma/migrations/20261028010000_foundation/migration.sql', 'utf8'));
    await client.query("INSERT INTO users(id_user,nama_lengkap,email,password,no_telepon,role) VALUES('USR-000001','Lama','lama@example.test','fixture','0811','tamu')");
    await client.query("INSERT INTO units(id_unit,nama_unit,kategori,harga_per_malam,kapasitas,fasilitas) VALUES('UNT-000001','Lama','Kamar Luar',999000,2,'WiFi')");
    await client.query("INSERT INTO reservations(id_reservasi,id_user,id_unit,tgl_checkin,tgl_checkout,total_tagihan,status_pesanan) VALUES('RES-000001','USR-000001','UNT-000001','2030-06-10','2030-06-12',123456,'Selesai')");
    await client.query(await readFile('prisma/migrations/20261103000000_period_pricing/migration.sql', 'utf8'));
    const stored = (await client.query('SELECT total_tagihan,rincian_harga FROM reservations')).rows[0];
    assert.equal(stored.total_tagihan, 123456); assert.equal(stored.rincian_harga, null);
  } finally { await client.query('ROLLBACK'); client.release(); }
});
