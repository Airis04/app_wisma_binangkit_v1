import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { before, after, test } from "node:test";
import { createEnvironment, reservationInput } from "./support.mjs";
import { createMidtransFixture, wibTime } from "./midtrans-fixture.mjs";

let app, provider, owner, other, admin;
const day = 86400000;
const wibDate = instant => new Date(instant + 7 * 3600000).toISOString().slice(0, 10);
const checkin = Date.now() + 2 * 3600000;
const start = wibDate(checkin), end = wibDate(checkin + day);
const actionPage = "/pembayaran/pembatalan";
const route = id => `/api/mobile/reservations/${id}/cancellation`;
const bankRoute = id => `/api/admin/cancellations/${id}/refund-destination`;
const destination = { bank_name: "Bank Uji", account_holder: "Tamu Uji", account_number: "001234567890" };

before(async () => {
  provider = await createMidtransFixture();
  app = await createEnvironment({ portOverride: 3113, envOverrides: {
    ...provider.env,
    RESERVATION_CANCELLATION_TEST_ENABLED: "true",
    RESERVATION_CANCELLATION_TEST_CHECKIN_WIB: wibTime(new Date(checkin)).slice(11, 16),
  } });
  owner = await app.login("tamu1@example.test");
  other = await app.login("tamu2@example.test");
  admin = await app.adminLogin();
  await app.pool.query("UPDATE units SET harga_per_malam=250000");
});
after(async () => { await app?.close(); await provider?.close(); });

async function reserve(index, from = start, until = end) {
  const input = reservationInput(`UNT-90000${index}`, from, until);
  const result = await app.reserve(owner, input);
  assert.equal(result.status, 201);
  return { id: result.data.data.id_reservasi, input };
}

function submit(id, { token = owner, key = randomUUID(), reason = "Perjalanan saya dibatalkan", refundDestination = destination, extra = {} } = {}) {
  return app.request(route(id), {
    method: "POST", token, headers: { "Idempotency-Key": key }, body: {
      reason, ...(refundDestination && { refund_destination: refundDestination }), ...extra,
    },
  });
}

function operation(id, action, data, cookie = admin) {
  return app.adminCall("updateCancellation", [{ id, action, ...data }], cookie, actionPage);
}

async function confirmManual(id) {
  assert.equal((await app.upload(id, owner)).status, 200);
  assert.equal((await app.adminAction("setujuiReservasi", id, admin)).success, true);
}

async function available(input) {
  return (await app.quote(other, input)).data.data.available;
}

async function totals(dayFrom = wibDate(Date.now() - day), dayTo = wibDate(checkin + 10 * day)) {
  const result = await app.request(`/api/admin/payments?from=${dayFrom}&to=${dayTo}`, { cookie: admin });
  assert.equal(result.status, 200);
  return result.data.data;
}

test("Owner, pembayaran review, nominal klien dan duplikasi pengajuan", async () => {
  const { id, input } = await reserve(1);
  assert.equal((await app.request(route(id))).status, 401);
  assert.equal((await app.request(route(id), { token: other })).status, 404);
  assert.equal((await submit(id, { token: other })).status, 404);
  assert.equal((await submit(id)).status, 409);
  assert.equal((await app.upload(id, owner)).status, 200);
  assert.equal((await submit(id)).status, 409);
  assert.equal((await app.adminAction("setujuiReservasi", id, admin)).success, true);
  await app.pool.query("UPDATE units SET harga_per_malam=900000 WHERE id_unit=$1", [input.id_unit]);
  assert.equal((await submit(id, { extra: { amount: 1 } })).status, 400);
  assert.equal((await submit(id, { refundDestination: null })).status, 400);
  assert.equal((await submit(id, { refundDestination: { ...destination, account_number: "12ABC" } })).status, 400);
  const changedEstimate = await submit(id, { extra: { expected_refund: 1 } });
  assert.equal(changedEstimate.status, 409);
  assert.equal(changedEstimate.data.code, "CANCELLATION_ESTIMATE_CHANGED");
  assert.equal(changedEstimate.data.data.estimate, 125000);
  const key = randomUUID();
  const formatted = { ...destination, account_number: "0012 3456-7890" };
  const batch = await Promise.all([submit(id, { key }), submit(id, { key, refundDestination: formatted })]);
  batch.push(await submit(id));
  assert.equal(batch.filter(result => result.status === 201).length, 1);
  assert.ok(batch.every(result => [200, 201].includes(result.status)));
  const pending = batch.find(result => result.status === 201).data.data.request;
  assert.ok(batch.every(result => result.data.data.request.id === pending.id));
  assert.equal(pending.amount_paid, 250000);
  assert.equal(pending.estimate, 125000);
  assert.equal(pending.refund_account_last4, "7890");
  assert.equal((await submit(id, { key, refundDestination: { ...destination, account_number: "111111111111" } })).status, 409);
  const sameRequest = await submit(id, { refundDestination: { ...destination, account_number: "111111111111" } });
  assert.equal(sameRequest.data.data.request.id, pending.id);
  assert.equal(sameRequest.data.data.request.refund_account_last4, "7890");
  const { rows: [saved] } = await app.pool.query(
    "SELECT encrypted_destination, account_last4 FROM cancellation_refund_destinations WHERE id_request=$1", [pending.id],
  );
  assert.equal(saved.account_last4, "7890");
  assert.match(saved.encrypted_destination, /^v1\./);
  assert.ok(!saved.encrypted_destination.includes(destination.account_number));
  assert.ok(!JSON.stringify(batch.map(result => result.data)).includes(destination.account_number));
  assert.equal((await app.request(bankRoute(pending.id), { cookie: admin })).status, 404);
  assert.equal(await available(input), false);
  assert.equal((await app.request(actionPage)).status, 307);
  assert.equal((await operation(pending.id, "reject", { reason: "Tidak sah" }, "")).success, false);
  assert.equal((await operation(pending.id, "reject", { reason: "Pengajuan perlu dilengkapi" })).success, true);
  assert.equal(await available(input), false);
  const denied = (await app.request(`/api/mobile/reservations/${id}`, { token: owner })).data.data;
  assert.equal(denied.status_pesanan, "Selesai");
  assert.equal(denied.cancellation.request.decision_reason, "Pengajuan perlu dilengkapi");
  assert.equal((await submit(id, { key })).data.data.request.status, "REJECTED");
  const reopened = await submit(id, { reason: "Rincian alasan sudah dilengkapi" });
  assert.equal(reopened.status, 201);
  assert.notEqual(reopened.data.data.request.id, pending.id);
});

test("Pembayaran Midtrans terverifikasi, persetujuan atomik, refund gagal lalu selesai tepat sekali", async () => {
  const { id, input } = await reserve(2);
  const paymentRoute = `/api/mobile/reservations/${id}/payments`;
  assert.equal((await app.request(paymentRoute, { token: owner, method: "POST", body: { channel: "MIDTRANS" } })).status, 200);
  assert.equal((await submit(id)).status, 409);
  const payment = (await app.pool.query("SELECT provider_order_id FROM payment_attempts WHERE id_reservasi=$1", [id])).rows[0];
  const notification = provider.status(payment.provider_order_id, { transaction_status: "settlement", settlement_time: wibTime() });
  assert.equal((await app.request("/api/payments/midtrans/notification", { method: "POST", body: notification })).status, 200);
  const submitted = await submit(id);
  assert.equal(submitted.status, 201);
  const requestId = submitted.data.data.request.id;
  const before = await totals();
  assert.equal(before.refunds, 0);
  assert.equal(await available(input), false);
  const decisions = await Promise.all([
    operation(requestId, "approve", { reason: "Disetujui admin pertama" }),
    operation(requestId, "approve", { reason: "Keputusan dari tab kedua" }),
  ]);
  assert.equal(decisions.filter(result => result.success).length, 1);
  assert.equal(await available(input), true);
  const detail = async () => (await app.request(`/api/mobile/reservations/${id}`, { token: owner })).data.data;
  let order = await detail();
  assert.equal(order.status_pesanan, "Batal");
  assert.equal(order.cancellation.request.label, "Refund diproses");
  assert.equal(order.cancellation.request.decision_reason, null);
  assert.equal(order.cancellation.request.refund.amount, 125000);
  assert.equal(order.cancellation.request.refund_account_last4, "7890");
  assert.ok(!JSON.stringify(order).includes(destination.account_number));
  assert.equal((await app.request(bankRoute(requestId), { token: owner })).status, 401);
  assert.equal((await app.request(bankRoute(requestId), { token: other })).status, 401);
  const revealed = await app.request(bankRoute(requestId), { cookie: admin });
  assert.equal(revealed.status, 200);
  assert.deepEqual(revealed.data.data, destination);
  assert.match(revealed.response.headers.get("cache-control"), /no-store/);
  const adminList = await (await app.request(actionPage, { cookie: admin })).response.text();
  assert.match(adminList, /Rekening berakhiran/);
  assert.ok(!adminList.includes(destination.account_number));
  assert.match(adminList, /Lihat rekening tujuan/);
  assert.equal((await app.reserve(other, input)).status, 201);
  assert.equal((await app.request("/api/payments/midtrans/notification", { method: "POST", body: notification })).status, 200);
  assert.equal((await detail()).status_pesanan, "Batal");
  assert.equal((await submit(id)).status, 409);
  assert.ok(!(await operation(requestId, "complete", { reference: "REF-TEST-19", transferred: false })).success);
  assert.equal((await operation(requestId, "failed", { reason: "Bank belum memproses pengembalian" })).success, true);
  assert.equal((await detail()).cancellation.request.label, "Refund gagal");
  assert.equal((await totals()).refunds, 0);
  const completion = { reference: "REF-TEST-19", transferred: true };
  const outcomes = await Promise.all([
    operation(requestId, "complete", completion),
    operation(requestId, "complete", completion),
  ]);
  assert.ok(outcomes.every(result => result.success));
  assert.ok(!(await operation(requestId, "complete", { ...completion, reference: "REF-TEST-20" })).success);
  assert.ok(!(await operation(requestId, "failed", { reason: "Percobaan menimpa refund selesai" })).success);
  order = await detail();
  assert.equal(order.cancellation.request.label, "Refund selesai");
  assert.equal((await app.request(bankRoute(requestId), { cookie: admin })).status, 404);
  assert.ok(order.cancellation.request.refund.completed_at);
  const history = await app.request("/api/mobile/reservations/me", { token: owner });
  assert.equal(history.data.data.find(row => row.id_reservasi === id).cancellation_label, "Refund selesai");
  const after = await totals();
  assert.equal(after.income, before.income);
  assert.equal(after.refunds, 125000);
  assert.equal((await totals(wibDate(Date.now() + day))).refunds, 0);
  const { rows } = await app.pool.query("SELECT * FROM reservation_refunds WHERE id_request=$1", [requestId]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].completed_by, "USR-900003");
  assert.equal(rows[0].external_reference, completion.reference);
  assert.equal(rows[0].failure_reason, "Bank belum memproses pengembalian");
});

test("Kelayakan diperiksa ulang saat admin memutuskan dan pembatalan lebih awal belum berlaku", async () => {
  const { id, input } = await reserve(3);
  await confirmManual(id);
  const request = await submit(id);
  const requestId = request.data.data.request.id;
  await app.pool.query("UPDATE payment_attempts SET needs_review=true WHERE id_reservasi=$1", [id]);
  assert.equal((await operation(requestId, "approve", { reason: "Pembayaran sedang ditinjau" })).success, false);
  assert.equal(await available(input), false);
  await app.pool.query("UPDATE payment_attempts SET needs_review=false WHERE id_reservasi=$1", [id]);
  await app.pool.query("UPDATE reservations SET tgl_checkin = tgl_checkin - 3 WHERE id_reservasi=$1", [id]);
  assert.equal((await operation(requestId, "approve", { reason: "Waktu check-in sudah lewat" })).success, false);
  await app.pool.query("UPDATE reservations SET tgl_checkin = tgl_checkin + 3 WHERE id_reservasi=$1", [id]);
  await app.pool.query("UPDATE cancellation_requests SET checkin_at = checkin_at - interval '30 minutes' WHERE id_request=$1", [requestId]);
  assert.equal((await operation(requestId, "approve", { reason: "Dasar jadwal berbeda" })).success, false);
  assert.equal((await app.pool.query("SELECT COUNT(*) FROM reservation_refunds WHERE id_request=$1", [requestId])).rows[0].count, "0");
  const early = await reserve(4, wibDate(checkin + 3 * day), wibDate(checkin + 4 * day));
  await confirmManual(early.id);
  assert.equal((await submit(early.id)).status, 409);
});

test("Kebijakan yang disimpan dari web admin membuka pengajuan tamu pada pesanan Midtrans yang sama", async () => {
  const { id, input } = await reserve(5, wibDate(checkin + 3 * day), wibDate(checkin + 4 * day));
  const paymentRoute = `/api/mobile/reservations/${id}/payments`;
  const created = await app.request(paymentRoute, { token: owner, method: "POST", body: { channel: "MIDTRANS" } });
  assert.equal(created.status, 200);
  const notification = provider.status(created.data.data.pembayaran.order_id, {
    transaction_status: "settlement", settlement_time: wibTime(),
  });
  assert.equal((await app.request("/api/payments/midtrans/notification", { method: "POST", body: notification })).status, 200);

  async function detail() {
    const response = await app.request(`/api/mobile/reservations/${id}`, { token: owner });
    assert.equal(response.status, 200);
    return response.data.data;
  }

  async function saveFromAdmin({ enabled, earlyPercent }) {
    const page = await app.request("/kebijakan", { cookie: admin });
    assert.equal(page.status, 200);
    const forms = (await page.response.text()).match(/<form\b[^>]*>[\s\S]*?<\/form>/g);
    const form = forms?.find(html => html.includes('name="earlyPercent"'));
    assert.ok(form, "Formulir pembatalan tersedia bagi admin");
    const body = new FormData();
    for (const input of form.matchAll(/<input\b[^>]*>/g)) {
      const name = input[0].match(/\bname="(\$ACTION_[^"]*)"/)?.[1];
      if (name) {
        const value = input[0].match(/\bvalue="([^"]*)"/)?.[1] ?? "";
        body.append(name, value.replaceAll("&quot;", '"').replaceAll("&amp;", "&"));
      }
    }
    assert.ok([...body.keys()].some(name => name.startsWith("$ACTION_REF_")));
    body.set("checkInWib", "14:00");
    body.set("windowHours", "24");
    body.set("shortPercent", "50");
    body.set("earlyPercent", earlyPercent);
    body.set("reason", "Pengaturan uji dari web admin");
    if (enabled) body.set("enabled", "on");
    const saved = await app.request("/kebijakan", { method: "POST", cookie: admin, headers: { Origin: app.base }, body });
    assert.equal(saved.status, 200);
    const { rows: [row] } = await app.pool.query("select settings from policy_revisions where kind='CANCELLATION' order by id desc limit 1");
    assert.equal(row?.settings.enabled, enabled);
    assert.equal(row.settings.earlyPercent, earlyPercent === "" ? null : Number(earlyPercent));
  }

  await saveFromAdmin({ enabled: false, earlyPercent: "50" });
  const inactive = await detail();
  assert.equal(inactive.status_pesanan, "Selesai");
  assert.equal(inactive.cancellation.reason_code, "POLICY_INACTIVE");
  assert.equal((await submit(id)).status, 409);

  await saveFromAdmin({ enabled: true, earlyPercent: "" });
  const tooEarly = await detail();
  assert.equal(tooEarly.cancellation.enabled, true);
  assert.equal(tooEarly.cancellation.reason_code, "EARLY_RULE_MISSING");
  assert.ok(tooEarly.cancellation.opens_at);

  await saveFromAdmin({ enabled: true, earlyPercent: "0" });
  await app.pool.query("ALTER TABLE cancellation_requests RENAME COLUMN guest_reason TO guest_reason_unavailable_in_test");
  try {
    const unavailable = await detail();
    assert.equal(unavailable.status_pesanan, "Selesai");
    assert.equal(unavailable.cancellation.reason_code, "LOAD_FAILED");
  } finally {
    await app.pool.query("ALTER TABLE cancellation_requests RENAME COLUMN guest_reason_unavailable_in_test TO guest_reason");
  }

  const eligible = await detail();
  assert.equal(eligible.cancellation.eligible, true);
  assert.equal(eligible.cancellation.estimate, 0);
  const reason = "Perjalanan keluarga berubah";
  const sent = await submit(id, { reason, refundDestination: null, extra: { expected_refund: 0 } });
  assert.equal(sent.status, 201);
  assert.equal(sent.data.data.request.label, "Menunggu persetujuan admin");
  assert.equal(sent.data.data.request.refund_account_last4, null);
  assert.equal((await app.pool.query("SELECT COUNT(*) FROM cancellation_refund_destinations WHERE id_request=$1", [sent.data.data.request.id])).rows[0].count, "0");
  assert.equal(await available(input), false);
  const pending = await detail();
  assert.equal(pending.id_reservasi, id);
  assert.equal(pending.status_pesanan, "Selesai");
  assert.equal(pending.cancellation.request.status, "PENDING");
  const history = (await app.request("/api/mobile/reservations/me", { token: owner })).data.data;
  assert.equal(history.find(row => row.id_reservasi === id).cancellation_label, "Menunggu persetujuan admin");
  const page = await app.request(actionPage, { cookie: admin });
  const adminList = await page.response.text();
  assert.equal(page.status, 200);
  assert.ok(adminList.includes(id) && adminList.includes(reason) && adminList.includes("Menunggu persetujuan admin"));

  assert.equal((await operation(sent.data.data.request.id, "approve", { reason: "Pembatalan uji disetujui" })).success, true);
  assert.equal(await available(input), true);
  const cancelled = await detail();
  assert.equal(cancelled.status_pesanan, "Batal");
  assert.equal(cancelled.cancellation.request.refund, null);
});
