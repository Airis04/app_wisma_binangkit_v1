import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, writeFile, unlink, readFile } from 'node:fs/promises';
import { createEnvironment, reservationInput } from './support.mjs';
import { registerAdminLoginTests } from './admin-login-cases.mjs';

let app, token, other, admin;
registerAdminLoginTests(() => app);
const fixture = `pp-test-${randomUUID()}.png`;
before(async () => {
  await mkdir('public/uploads/payments', { recursive: true });
  await writeFile(`public/uploads/payments/${fixture}`, 'private-test');
  app = await createEnvironment({ production: true });
  token = await app.login('tamu1@example.test'); other = await app.login('tamu2@example.test');
  admin = await app.adminLogin();
});
after(async () => { await app?.close(); await unlink(`public/uploads/payments/${fixture}`).catch(() => {}); });

test('Build produksi mempertahankan otorisasi bukti dan pembayaran manual', async () => {
  const created = await app.reserve(token, reservationInput(), randomUUID());
  assert.equal(created.status, 201);
  const id = created.data.data.id_reservasi;
  const upload = await app.upload(id, token); assert.equal(upload.status, 200);
  const url = upload.data.data.bukti_bayar;
  assert.equal((await app.request(url)).status, 401);
  assert.equal((await app.request(url, { token: other })).status, 404);
  const image = await app.request(url, { token });
  assert.equal(image.status, 200); assert.match(image.response.headers.get('cache-control'), /no-store/);
  assert.equal((await app.request(url, { cookie: admin })).status, 200);
  const legacyName = `${id}-legacy.webp`;
  await writeFile(`${app.root}/private/payments/${legacyName}`, Buffer.from(await image.response.arrayBuffer()));
  await app.pool.query('UPDATE reservations SET bukti_bayar=$1 WHERE id_reservasi=$2', [`/uploads/payments/${legacyName}`, id]);
  assert.equal((await app.request(url, { token })).status, 200);
  assert.equal((await app.request(url, { token: other })).status, 404);
  assert.equal((await app.request(`/uploads/payments/${legacyName}`)).status, 404);
  assert.equal((await app.request(url, { method: 'HEAD' })).status, 401);
  assert.equal((await app.adminAction('setujuiReservasi', id, admin)).success, true);
});
test('Static PNG dan image optimizer produksi tidak melewati perlindungan', async () => {
  assert.equal((await app.request(`/uploads/payments/${fixture}`)).status, 404);
  assert.equal((await app.request(`/private/payments/${fixture}`)).status, 404);
  const optimizer = await app.request(`/_next/image?url=${encodeURIComponent(`/uploads/payments/${fixture}`)}&w=640&q=75`);
  assert.equal(optimizer.status, 400);
});
test('Produksi menolak sink kode development tanpa pengirim nyata', async () => {
  const result = await app.request('/api/mobile/auth/forgot-password', { method: 'POST', body: { email: 'tamu1@example.test' } });
  assert.equal(result.status, 503);
});
test('Trace deployment tidak membawa environment, outbox, atau bukti privat', async () => {
  const trace = JSON.parse(await readFile('.next-pp-test/server/app/api/mobile/reservations/[id_reservasi]/bukti-bayar/route.js.nft.json', 'utf8'));
  const sensitive = trace.files.filter((file) => /(?:^|\/)\.env(?:\.|$)|(?:^|\/)private\/|public\/uploads\/payments\//.test(file.replaceAll('\\', '/')));
  assert.equal(sensitive.length, 0);
});

test('Tarif periode dan persetujuan ulang harga bekerja pada build produksi', async () => {
  const input = reservationInput('UNT-900002');
  const old = (await app.quote(token, input)).data.data;
  const page = '/unit/UNT-900002/tarif';
  const saved = await app.adminCall('saveRate', [{ id_unit: input.id_unit, nama_tarif: 'Tarif Produksi Uji', tgl_mulai: '2030-06-10', tgl_selesai: '2030-06-11', harga_per_malam: 350000, prioritas: 100, aktif: true }], admin, page);
  assert.equal(saved.success, true);
  const key = randomUUID();
  const send = (quote) => app.request('/api/mobile/reservations', { method: 'POST', token, body: { ...input, quote_token: quote }, headers: { 'Idempotency-Key': key } });
  const changed = await send(old.quote_token);
  assert.equal(changed.status, 409); assert.equal(changed.data.code, 'PRICE_CHANGED');
  const accepted = await send(changed.data.data.quote_token);
  assert.equal(accepted.status, 201); assert.equal(accepted.data.data.total_tagihan, 700000);
  assert.equal(accepted.data.data.rincian_harga.rincian_malam.length, 2);
});
