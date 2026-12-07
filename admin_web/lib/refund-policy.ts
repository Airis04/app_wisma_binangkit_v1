import type { PaymentAttempt, Prisma, Reservation } from "@prisma/client";
import { readStoredPrice } from "./price-breakdown";
import { toDateOnly } from "./reservation-dates";
import { cancellationSettings, lastPolicy } from "./stage2-policies";

type RefundOrder = Pick<Reservation, "tgl_checkin" | "status_pesanan" | "total_tagihan" | "rincian_harga"> &
  { payment: (Pick<PaymentAttempt, "id_payment" | "status" | "expected_amount" | "currency" | "needs_review" | "received_at" | "confirmed_at"> &
      Partial<Pick<PaymentAttempt, "channel" | "legacy">>) | null;
    checkin_actual?: Date | null;
    schedule_changes?: { old_total: number; new_total: number; received_at: Date | null; review_reason: string | null; credit_completed_at?: Date | null }[] };

export const appliedScheduleFunding = {
  where: { status: "APPLIED" }, orderBy: [{ applied_at: "asc" as const }, { id: "asc" as const }],
  select: { old_total: true, new_total: true, received_at: true, review_reason: true, credit_completed_at: true },
};

export const LOCAL_REFUND_POLICY = "LOCAL_SHORT_NOTICE_V1";
export const SHORT_NOTICE_HOURS = 24;
export const LOCAL_REFUND_BPS = 5000;
type RefundRule = { checkInWib: string; code?: string; windowHours?: number; shortPercent?: number; earlyPercent?: number | null };
type CancellationPolicy = { state: "active"; rule: RefundRule } | { state: "inactive" | "invalid" };

export async function cancellationPolicy(db: Prisma.TransactionClient): Promise<CancellationPolicy> {
  const revision = await lastPolicy(db, "CANCELLATION");
  if (!revision) {
    const rule = localRefundRule();
    return rule ? { state: "active", rule } : { state: "inactive" };
  }
  const result = cancellationSettings.safeParse(revision.settings);
  if (!result.success) return { state: "invalid" };
  return result.data.enabled
    ? { state: "active", rule: { ...result.data, code: `POLICY_${revision.id}` } }
    : { state: "inactive" };
}

export function localRefundRule(env = process.env) {
  const checkInWib = env.RESERVATION_CANCELLATION_TEST_CHECKIN_WIB;
  return env.NODE_ENV === "development" &&
    env.RESERVATION_CANCELLATION_TEST_ENABLED === "true" &&
    checkInWib && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(checkInWib)
    ? { checkInWib }
    : null;
}

export function verifiedPayment(order: RefundOrder) {
  const payment = order.payment;
  // PAID legacy bisa berasal dari backfill. Waktu penerimaan dan konfirmasi harus tercatat oleh backend.
  if (!payment || payment.status !== "PAID" || payment.needs_review ||
      !payment.received_at || !payment.confirmed_at ||
      payment.currency !== "IDR" || payment.expected_amount <= 0) return null;
  let paidAmount = payment.expected_amount;
  for (const applied of order.schedule_changes ?? []) {
    if (applied.old_total !== paidAmount || applied.review_reason ||
        (applied.new_total < paidAmount && !applied.credit_completed_at) ||
        (applied.new_total > paidAmount && !applied.received_at)) return null;
    paidAmount = applied.new_total;
  }
  return paidAmount === order.total_tagihan ? { ...payment, paidAmount } : null;
}

export function requestFundingIssue(order: RefundOrder, payment = verifiedPayment(order)) {
  if (order.checkin_actual) return "Check-in sudah dicatat. Hubungi pengelola jika Anda memerlukan bantuan.";
  if (order.status_pesanan === "Batal") return "Pesanan ini sudah batal.";
  if (order.status_pesanan !== "Selesai" || !payment) {
    return order.payment?.status === "PAID"
      ? "Pembayaran atau pengembalian dana masih perlu diverifikasi pengelola."
      : "Pembayaran pesanan belum terverifikasi.";
  }
  return null;
}

export function cancellationQuote(order: RefundOrder, policy: CancellationPolicy, now: Date) {
  const payment = verifiedPayment(order);
  const fundingIssue = requestFundingIssue(order, payment);
  if (fundingIssue || !payment) {
    return { eligible: false as const, reason: fundingIssue ?? "Pembayaran pesanan belum terverifikasi.",
      reasonCode: "ORDER_NOT_ELIGIBLE", paid: payment?.paidAmount ?? null };
  }
  const paid = payment.paidAmount;
  if (policy.state === "inactive") return { eligible: false as const, reasonCode: "POLICY_INACTIVE",
    reason: "Kebijakan pembatalan belum aktif. Silakan hubungi pengelola.", paid };
  if (policy.state !== "active") return { eligible: false as const, reasonCode: "POLICY_INVALID",
    reason: "Pengaturan pembatalan perlu diperiksa pengelola.", paid };
  const { rule } = policy;
  const date = toDateOnly(order.tgl_checkin);
  const checkIn = new Date(`${date}T${rule.checkInWib}:00+07:00`);
  const windowHours = rule.windowHours ?? SHORT_NOTICE_HOURS;
  const opens = new Date(+checkIn - windowHours * 3600000);
  const times = { checkIn, opens };
  if (now >= checkIn) return { eligible: false as const, reasonCode: "DEADLINE_PASSED",
    reason: "Batas pengajuan pembatalan sudah lewat.", paid, ...times };
  const rate = now <= opens ? rule.earlyPercent : rule.shortPercent ?? LOCAL_REFUND_BPS / 100;
  if (rate == null) return { eligible: false as const, reasonCode: "EARLY_RULE_MISSING",
    reason: "Aturan pembatalan lebih awal belum ditetapkan.", paid, ...times };
  const price = readStoredPrice(order.rincian_harga);
  // Approved manual bookings from before price snapshots used the stored lodging total.
  const verifiedOldManual = order.rincian_harga == null && payment.channel === "MANUAL" &&
    payment.legacy === true && !order.schedule_changes?.length;
  if (!verifiedOldManual && (!price || price.total_tagihan !== paid || price.subtotal - (price.diskon ?? 0) !== paid ||
      price.rincian_malam.reduce((sum, night) => sum + night.subtotal, 0) !== price.subtotal)) {
    return { eligible: false as const, reasonCode: "PRICE_UNVERIFIED",
      reason: "Dasar biaya menginap perlu diperiksa pengelola.", paid, ...times };
  }
  const refund = Math.floor(paid * rate / 100);
  return { eligible: true as const, paid: payment.paidAmount, paymentId: payment.id_payment, lodging: paid, refund,
    code: rule.code ?? LOCAL_REFUND_POLICY, windowHours, bps: rate * 100, ...times };
}
