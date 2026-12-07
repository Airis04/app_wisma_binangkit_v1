import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { before, after, test } from "node:test";
import { createEnvironment, reservationInput } from "./support.mjs";
import { createMidtransFixture, wibTime } from "./midtrans-fixture.mjs";

let app, provider, owner, other, admin;
const clock = Date.now() + 2 * 3600000;
const date = (offset = 0) => wibTime(new Date(clock + offset * 86400000)).slice(0, 10);
const original = (unit) => reservationInput(unit, date(), date(1));
const next = (unit, offset = 3, nights = 1) => reservationInput(unit, date(offset), date(offset + nights));
const page = "/pemesanan/perubahan-jadwal";
const route = id => `/api/mobile/reservations/${id}/schedule`;

before(async () => {
  provider = await createMidtransFixture();
  const checkin = wibTime(new Date(clock)).slice(11, 16);
  app = await createEnvironment({ portOverride: 3114, envOverrides: {
    ...provider.env, RESERVATION_SCHEDULE_ENABLED: "true", RESERVATION_SCHEDULE_CHECKIN_WIB: checkin,
    RESERVATION_CANCELLATION_TEST_ENABLED: "true", RESERVATION_CANCELLATION_TEST_CHECKIN_WIB: checkin,
  } });
  owner = await app.login("tamu1@example.test");
  other = await app.login("tamu2@example.test");
  admin = await app.adminLogin();
  await app.pool.query("UPDATE units SET harga_per_malam=250000");
});
after(async () => { await app?.close(); await provider?.close(); });

async function reserve(input, { paid = true, token = owner, key = randomUUID() } = {}) {
  const result = await app.reserve(token, input, key);
  assert.equal(result.status, 201, result.data?.message);
  const id = result.data.data.id_reservasi;
  if (paid) {
    assert.equal((await app.upload(id, token)).status, 200);
    assert.equal((await app.adminAction("setujuiReservasi", id, admin)).success, true);
  }
  return id;
}
function action(id, body, token = owner, key = randomUUID()) {
  return app.request(route(id), { method: "POST", token, body, headers: { "Idempotency-Key": key } });
}
function dates(input) { return { tgl_checkin: input.tgl_checkin, tgl_checkout: input.tgl_checkout }; }

async function offer(id, input) {
  const result = await action(id, { action: "quote", ...dates(input) });
  assert.equal(result.status, 200, result.data?.message);
  return result.data.data.quote;
}
async function submit(id, input) {
  const quote = await offer(id, input);
  const result = await action(id, { action: "submit", ...dates(input), token: quote.quote_token });
  assert.equal(result.status, 200, result.data?.message);
  return result.data.data.request;
}
function adminAction(change, verb, reason = "Keputusan admin uji", cookie = admin) {
  return app.adminCall("reviewScheduleChange", [{ id: change, action: verb, reason }], cookie, page);
}
async function detail(id) {
  const result = await app.request(`/api/mobile/reservations/${id}`, { token: owner });
  assert.equal(result.status, 200, result.data?.message);
  return result.data.data;
}
async function historyFor(id) {
  const response = await app.request("/api/mobile/reservations/me", { token: owner });
  assert.equal(response.status, 200);
  return response.data.data.find(item => item.id_reservasi === id);
}
async function available(input) { return (await app.quote(other, input)).data.data.available; }
async function setRate(unit, start, amount) {
  await app.pool.query(
    "INSERT INTO unit_rates(id_tarif,id_unit,nama_tarif,tgl_mulai,tgl_selesai,harga_per_malam,prioritas,aktif,updated_at) VALUES($1,$2,'Tarif uji',$3,$3,$4,100,true,now())",
    [randomUUID(), unit, start, amount],
  );
}
async function getProviderId(id) {
  return (await app.pool.query("SELECT provider_order_id FROM schedule_changes WHERE id=$1", [id])).rows[0].provider_order_id;
}
const notify = body => app.request("/api/payments/midtrans/notification", { method: "POST", body });
const cancel = id => app.request(`/api/mobile/reservations/${id}/cancellation`, {
  method: "POST", token: owner, body: { reason: "Pembatalan uji",
    refund_destination: { bank_name: "Bank Uji", account_holder: "Tamu Uji", account_number: "001234567890" },
  }, headers: { "Idempotency-Key": randomUUID() },
});

test("Pemilik, pengajuan ulang, pergeseran sebagian malam dan persetujuan harga sama", async () => {
  const unit = "UNT-900001";
  const initial = reservationInput(unit, date(), date(2));
  const target = next(unit, 1, 2);
  const bookingKey = randomUUID();
  const id = await reserve(initial, { key: bookingKey });
  assert.equal((await action(id, { action: "quote", ...dates(target) }, other)).status, 404);
  assert.equal((await action(id, { action: "quote", tgl_checkin: date(2), tgl_checkout: date(2) })).status, 400);
  const quote = await offer(id, target);
  assert.equal(quote.difference, 0);
  const key = randomUUID();
  const body = { action: "submit", ...dates(target), token: quote.quote_token };
  const replies = await Promise.all([action(id, body, owner, key), action(id, body, owner, key)]);
  const change = replies[0].data.data.request.id;
  assert.equal(replies[1].data.data.request.id, change);
  assert.equal((await action(id, { ...body, amount: 1 })).status, 400);
  assert.equal((await cancel(id)).status, 409);
  assert.equal(await available(reservationInput(unit, date(), date(1))), false);
  assert.equal(await available(reservationInput(unit, date(2), date(3))), true);
  assert.equal((await adminAction(change, "approve", "Keputusan tanpa sesi", "")).success, false);
  const decisions = await Promise.all([
    adminAction(change, "approve", "Keputusan A"),
    adminAction(change, "approve", "Keputusan B"),
  ]);
  assert.equal(decisions.filter(result => result.success).length, 1);
  const moved = await detail(id);
  assert.equal(moved.id_reservasi, id);
  assert.equal(moved.tgl_checkin, date(1));
  assert.equal(moved.schedule.request.status, "APPLIED");
  assert.equal(await available(reservationInput(unit, date(), date(1))), true);
  assert.equal(await available(reservationInput(unit, date(1), date(2))), false);
  assert.equal((await app.reserve(owner, initial, bookingKey)).data.data.id_reservasi, id);
  assert.equal((await historyFor(id)).schedule_label, "Jadwal diperbarui");
});

test("Harga berubah sebelum pengajuan dan persetujuan; persetujuan harga eksplisit tanpa penerbitan dini", async () => {
  const unit = "UNT-900002", target = next(unit);
  const id = await reserve(original(unit));
  const first = await offer(id, target);
  await setRate(unit, date(3), 350000);
  const payload = { action: "submit", ...dates(target) };
  const changed = await action(id, { ...payload, token: first.quote_token });
  assert.equal(changed.data.data.price_changed, true);
  assert.equal(changed.data.data.quote.difference, 100000);
  const submitted = await action(id, { ...payload, token: changed.data.data.quote.quote_token });
  const change = submitted.data.data.request.id;
  await app.pool.query("UPDATE unit_rates SET harga_per_malam=360000 WHERE id_unit=$1", [unit]);
  assert.equal((await adminAction(change, "approve")).success, true);
  const waiting = (await detail(id)).schedule.request;
  assert.equal(waiting.status, "REQUOTE");
  assert.equal(waiting.difference, 110000);
  const waitingHistory = await historyFor(id);
  assert.equal(waitingHistory.schedule_status, "REQUOTE");
  assert.equal(waitingHistory.schedule_deadline, null);
  assert.equal(await getProviderId(change), null);
  assert.equal(await available(target), true);
  assert.equal((await action(id, { action: "confirm", id: change, ...dates(target), token: waiting.quote.quote_token })).data.data.request.status, "PENDING");
  assert.equal((await adminAction(change, "approve")).success, true);
  const pending = (await detail(id)).schedule.request;
  assert.equal(pending.status, "AWAITING_PAYMENT");
  const pendingHistory = await historyFor(id);
  assert.equal(pendingHistory.schedule_status, "AWAITING_PAYMENT");
  assert.equal(pendingHistory.schedule_deadline, pending.deadline);
  assert.equal(await available(target), false);
  assert.equal(await available(original(unit)), false);
  const calendar = await app.request(`/pemesanan?dari=${date()}&sampai=${date(5)}`, { cookie: admin });
  assert.equal(calendar.status, 200);
  assert.match(await calendar.response.text(), /Ditahan untuk perubahan/);
});

test("Pembayaran selisih saja, retry checkout dan webhook terverifikasi memindahkan ID sama sekali", async () => {
  const unit = "UNT-900003", target = next(unit);
  const id = await reserve(original(unit));
  await setRate(unit, date(3), 350000);
  const change = await submit(id, target);
  assert.equal((await adminAction(change.id, "approve")).success, true);
  const deadline = (await detail(id)).schedule.request.deadline;
  const idProvider = await getProviderId(change.id);
  const body = { action: "open", id: change.id };
  const snapCalls = provider.state.snapCalls;
  const opened = await Promise.all([action(id, body), action(id, body)]);
  assert.ok(opened.some(result => result.data.data.request.checkout_url));
  assert.equal(provider.state.snapCalls, snapCalls + 1);
  assert.equal(provider.orders.get(idProvider).amount, 100000);
  const retry = await action(id, body);
  assert.equal(retry.data.data.request.deadline, deadline);
  assert.equal(provider.state.snapCalls, snapCalls + 1);
  const notification = provider.status(idProvider, { transaction_status: "settlement", settlement_time: wibTime() });
  assert.equal((await notify(provider.sign({ ...notification, gross_amount: "350000.00" }))).status, 422);
  assert.equal((await notify(notification)).status, 200);
  assert.equal((await notify(notification)).status, 200);
  const moved = await detail(id);
  assert.equal(moved.tgl_checkin, date(3));
  assert.equal(moved.total_tagihan, 350000);
  assert.equal(moved.pembayaran.nominal, 250000);
  assert.equal(moved.schedule.request.status, "APPLIED");
  assert.ok(await available(original(unit)));
  const ledger = await app.request(`/api/admin/payments?from=${date(4)}&to=${date(5)}`, { cookie: admin });
  assert.equal(ledger.data.data.income, 350000);
  const { rows } = await app.pool.query("SELECT count(*) FROM schedule_changes WHERE id_reservasi=$1 AND received_at IS NOT NULL", [id]);
  assert.equal(rows[0].count, "1");
});

test("Gagal dan kedaluwarsa melepas hold baru; notifikasi terlambat tersimpan untuk pemeriksaan", async () => {
  const unit = "UNT-900004", target = next(unit);
  const id = await reserve(original(unit));
  await setRate(unit, date(3), 350000);
  const first = await submit(id, target);
  await adminAction(first.id, "approve");
  assert.equal((await action(id, { action: "open", id: first.id })).status, 200);
  assert.equal((await notify(provider.status(await getProviderId(first.id), { transaction_status: "deny" }))).status, 200);
  assert.equal((await detail(id)).schedule.request.status, "FAILED");
  assert.equal(await available(target), true);
  assert.equal(await available(original(unit)), false);
  const second = await submit(id, target);
  assert.equal((await adminAction(second.id, "approve")).success, true);
  await action(id, { action: "open", id: second.id });
  await app.pool.query("UPDATE schedule_changes SET deadline=now()-interval '1 second' WHERE id=$1", [second.id]);
  assert.equal((await historyFor(id)).schedule_status, "EXPIRED");
  assert.equal(await available(target), true);
  const competitor = await reserve(target, { paid: false, token: other });
  assert.equal((await notify(provider.status(await getProviderId(second.id), { transaction_status: "settlement", settlement_time: wibTime() }))).status, 200);
  const order = await detail(id);
  assert.equal(order.tgl_checkin, date());
  assert.equal(order.schedule.request.label, "Pembayaran selisih perlu diperiksa");
  assert.equal((await historyFor(id)).schedule_needs_review, true);
  assert.equal((await app.request(`/api/mobile/reservations/${competitor}`, { token: other })).data.data.tgl_checkin, date(3));
});

test("Bentrok slot, harga lebih rendah dan pembatalan bersamaan", async () => {
  const unit = "UNT-900005", target = next(unit);
  const id = await reserve(original(unit));
  const change = await submit(id, target);
  await reserve(target, { paid: false, token: other });
  assert.equal((await adminAction(change.id, "approve")).success, false);
  const blocked = await action(id, { action: "quote", ...dates(target) });
  assert.equal(blocked.status, 409);
  assert.match(blocked.data.message, /Pesanan Anda tetap pada jadwal semula/);
  assert.equal((await adminAction(change.id, "reject")).success, true);
  assert.equal((await detail(id)).tgl_checkin, date());

  const lower = "UNT-900006";
  const lowerId = await reserve(original(lower));
  await setRate(lower, date(3), 200000);
  const cheap = await submit(lowerId, next(lower));
  assert.equal(cheap.difference, -50000);
  assert.equal((await adminAction(cheap.id, "approve")).success, false);
  assert.equal(await getProviderId(cheap.id), null);

  const race = "UNT-900007", raceTarget = next(race);
  const raceId = await reserve(original(race));
  const raceQuote = await offer(raceId, raceTarget);
  const raceResults = await Promise.all([cancel(raceId),
    action(raceId, { action: "submit", ...dates(raceTarget), token: raceQuote.quote_token })]);
  assert.equal(raceResults.filter(result => result.status === 409).length, 1);
  assert.equal(raceResults.filter(result => [200, 201].includes(result.status)).length, 1);
});

test("Persetujuan hold dan reservasi baru berebut slot secara atomik", async () => {
  const unit = "UNT-900008", target = next(unit);
  const id = await reserve(original(unit));
  await setRate(unit, date(3), 350000);
  const change = await submit(id, target);
  const [approval, competitor] = await Promise.all([
    adminAction(change.id, "approve"),
    app.reserve(other, target),
  ]);
  assert.notEqual(approval.success, competitor.status === 201);
  if (!approval.success) assert.equal(competitor.status, 201);
  else assert.equal(competitor.status, 409);
  const order = await detail(id);
  assert.equal(order.tgl_checkin, date());
  assert.equal(order.schedule.request.status, approval.success ? "AWAITING_PAYMENT" : "PENDING");
  assert.equal(await available(original(unit)), false);
  assert.equal(await available(target), false);
});
