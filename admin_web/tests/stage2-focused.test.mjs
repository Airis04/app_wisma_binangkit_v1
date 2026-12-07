import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { before, after, test } from 'node:test';
import { strFromU8, unzipSync } from 'fflate';
import { createEnvironment, reservationInput } from './support.mjs';
import { wibTime } from './midtrans-fixture.mjs';

const exec = promisify(execFile);
const clock = Date.now() + 2 * 3600000;
const day = offset => wibTime(new Date(clock + offset * 86400000)).slice(0, 10);
const adminId = 'USR-900003';
let app, owner, other, admin;
before(async () => {
  app = await createEnvironment({ portOverride: 3116, envOverrides: {
    RESERVATION_CANCELLATION_TEST_ENABLED: 'false', RESERVATION_SCHEDULE_ENABLED: 'false',
  } });
  owner = await app.login('tamu1@example.test');
  other = await app.login('tamu2@example.test');
  admin = await app.adminLogin();
});
after(async () => { await app?.close(); });

const detail = async id => (await app.request(`/api/mobile/reservations/${id}`, { token: owner })).data.data;
const schedule = (id, body) => app.request(`/api/mobile/reservations/${id}/schedule`, {
  method: 'POST', token: owner, body, headers: { 'Idempotency-Key': randomUUID() },
});
const cancel = (id, key, token = owner) => app.request(`/api/mobile/reservations/${id}/cancellation`, {
  method: 'POST', token, body: { reason: 'Pengajuan sintetis uji',
    refund_destination: { bank_name: 'Bank Uji', account_holder: 'Tamu Uji', account_number: '001234567890' },
  }, headers: { 'Idempotency-Key': key },
});
async function reserve(unit) {
  const order = await app.reserve(owner, reservationInput(unit, day(0), day(1)));
  assert.equal(order.status, 201);
  return order.data.data.id_reservasi;
}
async function confirm(id) {
  assert.equal((await app.upload(id, owner)).status, 200);
  assert.equal((await app.adminAction('setujuiReservasi', id, admin)).success, true);
}
async function policy(kind, settings) {
  await app.pool.query("INSERT INTO policy_revisions(kind, settings, admin_id, reason) VALUES ($1,$2,$3,'Kebijakan uji saja')",
    [kind, settings, adminId]);
}

test('Detail pesanan menjelaskan syarat dan membuka dua pengajuan setelah aturan aktif', async () => {
  const first = await reserve('UNT-900001');
  const unpaid = await detail(first);
  assert.match(unpaid.cancellation.reason, /belum terverifikasi/);
  assert.match(unpaid.schedule.reason, /belum terverifikasi/);
  await confirm(first);
  const withoutPolicy = await detail(first);
  assert.equal(withoutPolicy.status_pembayaran, 'Lunas');
  assert.equal(withoutPolicy.cancellation.eligible, false);
  assert.equal(withoutPolicy.schedule.eligible, false);
  assert.match(withoutPolicy.cancellation.reason, /belum aktif/);
  assert.match(withoutPolicy.schedule.reason, /belum aktif/);
  assert.equal((await cancel(first, randomUUID())).status, 409);
  assert.equal((await cancel(first, randomUUID(), other)).status, 404);
  const policyPage = await app.request('/kebijakan', { cookie: admin });
  assert.match(await policyPage.response.text(), /Belum ada kebijakan tersimpan/);

  const checkInWib = wibTime(new Date(clock)).slice(11, 16);
  await policy('CANCELLATION', { enabled: true, checkInWib, windowHours: 24, shortPercent: 0, earlyPercent: null });
  await policy('SCHEDULE', { enabled: true, checkInWib, minHours: 0, maxChanges: 1, lowerPrice: 'REVIEW' });
  await app.pool.query('UPDATE payment_attempts SET legacy=true WHERE id_reservasi=$1', [first]);
  await app.pool.query('UPDATE reservations SET rincian_harga=NULL WHERE id_reservasi=$1', [first]);
  const eligible = await detail(first);
  assert.equal(eligible.cancellation.eligible, true);
  assert.equal(eligible.cancellation.estimate, 0);
  assert.equal(eligible.schedule.eligible, true);

  const key = randomUUID();
  const [a, b] = await Promise.all([cancel(first, key), cancel(first, key)]);
  const request = a.data.data.request;
  assert.equal(request.id, b.data.data.request.id);
  assert.equal(request.estimate, 0);
  const pending = await detail(first);
  assert.match(pending.schedule.reason, /pengajuan pembatalan/);
  assert.equal(pending.status_pesanan, 'Selesai');
  assert.match(await (await app.request('/pembayaran/pembatalan', { cookie: admin })).response.text(), new RegExp(first));
  assert.equal((await app.adminCall('updateCancellation', [{ id: request.id, action: 'approve', reason: 'Keputusan uji' }],
    admin, '/pembayaran/pembatalan')).success, true);
  assert.equal((await detail(first)).cancellation.request.refund, null);

  const second = await reserve('UNT-900002');
  await confirm(second);
  const dates = { tgl_checkin: day(3), tgl_checkout: day(4) };
  const quote = (await schedule(second, { action: 'quote', ...dates })).data.data.quote;
  assert.equal(quote.old_total, 200000);
  assert.equal(quote.difference, 0);
  const form = { action: 'submit', token: quote.quote_token, ...dates };
  const submitted = await schedule(second, form);
  assert.equal(submitted.status, 200);
  assert.equal((await schedule(second, form)).status, 409);
  assert.equal((await detail(second)).tgl_checkin, day(0));
  assert.match((await detail(second)).cancellation.reason, /perubahan jadwal/);
  assert.match(await (await app.request('/pemesanan/perubahan-jadwal', { cookie: admin })).response.text(), new RegExp(second));
  const history = (await app.request('/api/mobile/reservations/me', { token: owner })).data.data;
  assert.equal(history.find(o => o.id_reservasi === first).cancellation_label, 'Pembatalan disetujui');
  assert.equal(history.find(o => o.id_reservasi === second).schedule_label, 'Perubahan jadwal diajukan');

  const third = await reserve('UNT-900003');
  await confirm(third);
  await app.pool.query("UPDATE reservations SET checkin_actual=now(), checkin_by=$2 WHERE id_reservasi=$1", [third, adminId]);
  const checkedIn = await detail(third);
  assert.match(checkedIn.cancellation.reason, /Check-in sudah dicatat/);
  assert.match(checkedIn.schedule.reason, /Check-in sudah dicatat/);

  await app.pool.query("UPDATE payment_attempts SET legacy=true, confirmed_at=NULL, received_at=NULL WHERE id_reservasi=$1", [third]);
  await app.pool.query("UPDATE reservations SET checkin_actual=NULL, checkin_by=NULL WHERE id_reservasi=$1", [third]);
  const legacy = await detail(third);
  assert.equal(legacy.schedule.eligible, false);
  assert.equal(legacy.cancellation.eligible, false);
  assert.match(legacy.status_pembayaran, /historis/);
});

async function reportOrder(id, amount, start, checkout, state = 'Selesai', paid = 250000) {
  await app.pool.query("INSERT INTO reservations(id_reservasi,id_user,id_unit,tgl_checkin,tgl_checkout,total_tagihan,status_pesanan) VALUES ($1,'USR-900001','UNT-900004',$2,$3,$4,$5)",
    [id, day(start), day(checkout), amount, state]);
  const payment = randomUUID();
  await app.pool.query("INSERT INTO payment_attempts(id_payment,id_reservasi,channel,status,expected_amount) VALUES ($1,$2,'MANUAL','PAID',$3)", [payment, id, paid]);
  return payment;
}

async function reportRefund(id, status, amount) {
  const payment = await reportOrder(id, 250000, 13, 14, 'Batal');
  const request = randomUUID();
  await app.pool.query(`INSERT INTO cancellation_requests(id_request,id_reservasi,request_key,guest_reason,status,policy,checkin_at,window_hours,paid_amount,lodging_amount,refund_bps,estimated_refund,decided_at,decided_by,decision_reason)
    VALUES ($1,$2,$3,'Fixture','APPROVED','TEST',$4,24,250000,250000,2000,$5,$4,$6,'Fixture')`,
    [request, id, randomUUID(), `${day(11)}T00:01:00+07:00`, amount, adminId]);
  const complete = status === 'COMPLETED';
  await app.pool.query(`INSERT INTO reservation_refunds(id_refund,id_request,id_payment,amount,status,created_at,completed_at,completed_by,external_reference)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`, [randomUUID(), request, payment, amount, status, `${day(11)}T00:01:00+07:00`,
    complete ? `${day(11)}T00:01:00+07:00` : null, complete ? adminId : null, complete ? 'REF-LAPORAN-UJI' : null]);
}

async function reportChange(id, oldTotal, newTotal, topup = false, credited = false) {
  const now = `${day(11)}T00:02:00+07:00`;
  await app.pool.query(`INSERT INTO schedule_changes(id,id_reservasi,request_key,status,old_checkin,old_checkout,new_checkin,new_checkout,old_total,new_total,new_price,applied_at,credit_amount,credit_completed_at,credit_reference,credit_by,provider_order_id,provider_transaction_id,received_at,deadline)
    VALUES ($1,$2,$3,'APPLIED',$4,$5,$4,$5,$6,$7,'{}',$8,$9,$10,$11,$12,$13,$14,$15,$16)`, [
    randomUUID(), id, randomUUID(), day(10), day(12), oldTotal, newTotal, now, topup ? null : oldTotal - newTotal,
    credited ? now : null, credited ? 'KREDIT-LAPORAN-UJI' : null, credited ? adminId : null,
    topup ? 'WS-LAPORAN-UJI' : null, topup ? 'TX-LAPORAN-UJI' : null, topup ? now : null, topup ? now : null,
  ]);
}

test('Laporan, antrean worker, PDF dan Excel mengikuti periode WIB serta unit yang sama', async () => {
  await reportOrder('RES-901001', 350000, 10, 12);
  await reportChange('RES-901001', 250000, 350000, true);
  await reportRefund('RES-901002', 'COMPLETED', 50000);
  await reportRefund('RES-901003', 'PROCESSING', 50000);
  await reportOrder('RES-901004', 230000, 13, 14);
  await reportChange('RES-901004', 250000, 230000, false, true);
  await reportOrder('RES-901005', 240000, 14, 15);
  await reportChange('RES-901005', 250000, 240000);
  await app.pool.query("INSERT INTO unit_blocks(id,id_unit,starts_on,ends_on,reason,created_by) VALUES ($1,'UNT-900006',$2,$3,'Uji kapasitas',$4)",
    [randomUUID(), day(10), day(13), adminId]);

  const filter = { dari: day(10), sampai: day(12), unit: 'UNT-900004' };
  const query = new URLSearchParams(filter);
  const report = (await app.request(`/api/admin/reports?${query}`, { cookie: admin })).data.data;
  assert.equal(report.reservations, 1);
  assert.equal(report.occupied, 2);
  assert.equal(report.capacity, 3);
  assert.equal(report.occupancy.toFixed(2), '66.67');
  assert.deepEqual(report.finance.recognized.map(row => row.amount), [250000, 100000, 50000, 20000, 280000]);
  assert.deepEqual(report.finance.pending.map(row => row.amount), [50000, 10000]);
  const all = (await app.request(`/api/admin/reports?dari=${filter.dari}&sampai=${filter.sampai}`, { cookie: admin })).data.data;
  assert.equal(all.units.find(unit => unit.id === 'UNT-900005').occupancy, 0);
  assert.equal(all.units.find(unit => unit.id === 'UNT-900006').occupancy, null);

  const ids = [];
  for (const format of ['PDF', 'XLSX']) {
    const id = randomUUID();
    ids.push(id);
    await app.pool.query('INSERT INTO report_exports(id,admin_id,format,filter) VALUES($1,$2,$3,$4)', [id, adminId, format, filter]);
    await app.pool.query("INSERT INTO outbox_jobs(kind,payload) VALUES ('REPORT',$1)", [{ exportId: id }]);
  }
  await app.pool.query("UPDATE outbox_jobs SET lease_until=now()+interval '3 minutes' WHERE payload->>'exportId'=$1", [ids[0]]);
  await app.pool.query("INSERT INTO report_exports(id,admin_id,format,filter,status) VALUES($1,$2,'PDF',$3,'FAILED')", [randomUUID(), adminId, filter]);
  const listing = await (await app.request(`/laporan?${query}`, { cookie: admin })).response.text();
  for (const label of ['Sedang diproses', 'Dalam antrean', 'Gagal dibuat', 'Rincian per unit', 'Pengembalian masih diproses']) {
    assert.match(listing, new RegExp(label));
  }
  const dashboard = await (await app.request(`/dasbor?${query}`, { cookie: admin })).response.text();
  assert.match(dashboard, /Rincian per unit/);
  await app.pool.query("UPDATE outbox_jobs SET lease_until=NULL WHERE payload->>'exportId'=$1", [ids[0]]);
  await exec(process.execPath, ['--import', 'tsx', 'scripts/stage2-worker.mjs', '--once'], {
    timeout: 60000, env: { ...app.env, RABBITMQ_URL: '', NOTIFICATION_PUSH_WEBHOOK_URL: '', NOTIFICATION_PUSH_WEBHOOK_TOKEN: '' },
  });
  for (const [i, id] of ids.entries()) {
    const route = `/api/admin/reports/${id}`;
    assert.equal((await app.request(route, { token: other })).status, 401);
    const file = await app.request(route, { cookie: admin });
    assert.equal(file.status, 200);
    const bytes = Buffer.from(await file.response.arrayBuffer());
    if (i === 0) assert.equal(bytes.subarray(0, 4).toString(), '%PDF');
    else {
      const book = unzipSync(bytes);
      const workbook = strFromU8(book['xl/workbook.xml']);
      for (const sheet of ['Ringkasan', 'Per Unit', 'Tren Harian', 'Keuangan']) assert.match(workbook, new RegExp(`name="${sheet}"`));
      assert.match(strFromU8(book['xl/worksheets/sheet2.xml']), /r="F2" s="1"><v>0\.666/);
      assert.match(strFromU8(book['xl/worksheets/sheet4.xml']), /r="B6" s="2"><v>280000<\/v>/);
    }
    await writeFile(path.join(app.root, i === 0 ? 'contoh-laporan.pdf' : 'contoh-laporan.xlsx'), bytes);
  }
});
