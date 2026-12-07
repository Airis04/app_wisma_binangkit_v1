import assert from "node:assert/strict";
import { test } from "node:test";
import { cancellationQuote, localRefundRule } from "../lib/refund-policy";

const rule = { checkInWib: "14:00" };
const policy = { state: "active", rule } as const;
const paidAt = new Date("2031-01-01T00:00:00Z");
const order = {
  tgl_checkin: new Date("2031-01-10T00:00:00Z"),
  status_pesanan: "Selesai",
  total_tagihan: 250000,
  rincian_harga: {
    versi: 1, jumlah_malam: 1, subtotal: 250000, total_tagihan: 250000,
    rincian_malam: [{ tanggal: "2031-01-10", tarif: 250000, subtotal: 250000, sumber: "dasar", nama_tarif: "Dasar", id_tarif: null }],
  },
  payment: { id_payment: "payment", status: "PAID", expected_amount: 250000, currency: "IDR", legacy: false,
    needs_review: false, paid_at: paidAt, received_at: paidAt, confirmed_at: paidAt },
};
const start = +new Date("2031-01-09T07:00:00Z");
const end = +new Date("2031-01-10T07:00:00Z");

test("Aturan uji hanya aktif di development dengan jam check-in WIB eksplisit", () => {
  const env = { NODE_ENV: "development", RESERVATION_CANCELLATION_TEST_ENABLED: "true", RESERVATION_CANCELLATION_TEST_CHECKIN_WIB: "14:00" } as const;
  assert.deepEqual(localRefundRule(env), rule);
  assert.equal(localRefundRule({ ...env, NODE_ENV: "production" }), null);
  assert.equal(localRefundRule({ ...env, RESERVATION_CANCELLATION_TEST_CHECKIN_WIB: "24:00" }), null);
  assert.equal(localRefundRule({ ...env, RESERVATION_CANCELLATION_TEST_ENABLED: "false" }), null);
});

test("WIB, tepat 24 jam masih lebih awal dan tepat check-in sudah tertutup", () => {
  for (const instant of [start - 1, start]) {
    const tooEarly = cancellationQuote(order, policy, new Date(instant));
    assert.equal(tooEarly.eligible, false);
    assert.equal(tooEarly.reasonCode, "EARLY_RULE_MISSING");
  }
  const estimate = cancellationQuote(order, policy, new Date(start + 1));
  assert.equal(estimate.eligible, true);
  assert.equal(+estimate.checkIn!, end);
  assert.equal(estimate.eligible && estimate.refund, 125000);
  assert.equal(cancellationQuote(order, policy, new Date(end - 1)).eligible, true);
  for (const instant of [end, end + 1]) {
    const tooLate = cancellationQuote(order, policy, new Date(instant));
    assert.equal(tooLate.eligible, false);
    assert.equal(tooLate.reasonCode, "DEADLINE_PASSED");
  }
});

test("Pembayaran tertunda, legacy, reversal, status batal dan tagihan tanpa dasar ditolak", () => {
  const now = new Date(start + 1);
  for (const status of ["PENDING", "MANUAL_REVIEW", "EXPIRED"]) {
    assert.equal(cancellationQuote({ ...order, payment: { ...order.payment, status } }, policy, now).eligible, false);
  }
  for (const patch of [{ legacy: true, received_at: null, confirmed_at: null }, { confirmed_at: null }, { needs_review: true }, { expected_amount: 1 }]) {
    assert.equal(cancellationQuote({ ...order, payment: { ...order.payment, ...patch } }, policy, now).eligible, false);
  }
  assert.equal(cancellationQuote({ ...order, status_pesanan: "Batal" }, policy, now).eligible, false);
  assert.equal(cancellationQuote({ ...order, rincian_harga: null }, policy, now).eligible, false);
  assert.equal(cancellationQuote(order, { state: "inactive" }, now).eligible, false);
});

test("Pembayaran hasil verifikasi backend tetap sah jika provider tidak mengirim settlement_time", () => {
  const payment = { ...order.payment, paid_at: null };
  assert.equal(cancellationQuote({ ...order, payment }, policy, new Date(start + 1)).eligible, true);
});
