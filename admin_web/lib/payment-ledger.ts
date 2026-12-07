import { Prisma, type Reservation, type PaymentAttempt } from "@prisma/client";
import prisma from "@/lib/prisma";
import { PaymentError } from "./midtrans";
import { toDateOnly } from "./reservation-dates";

export async function claimManualPayment(tx: Prisma.TransactionClient, reservation: Reservation, status: "PENDING" | "MANUAL_REVIEW" = "PENDING") {
  const previous = await tx.paymentAttempt.findUnique({ where: { id_reservasi: reservation.id_reservasi } });
  if (previous && previous.channel !== "MANUAL") throw new PaymentError("Pesanan ini menggunakan Midtrans. Periksa pembayaran yang sama; transfer manual tidak tersedia.");
  if (previous?.status === "PAID") throw new PaymentError("Pesanan sudah lunas");
  if (previous && previous.expected_amount !== reservation.total_tagihan) throw new PaymentError("Tagihan perlu diperiksa admin");
  return tx.paymentAttempt.upsert({ where: { id_reservasi: reservation.id_reservasi },
    create: { id_reservasi: reservation.id_reservasi, channel: "MANUAL", status,
      expected_amount: reservation.total_tagihan, expires_at: reservation.batas_pembayaran, payment_method: "transfer_manual" },
    update: status === "MANUAL_REVIEW" ? { status } : {},
  });
}

export async function recordManualDecision(tx: Prisma.TransactionClient, reservation: Reservation, approve: boolean) {
  const payment = await claimManualPayment(tx, reservation, "MANUAL_REVIEW");
  const now = new Date();
  await tx.paymentAttempt.update({ where: { id_payment: payment.id_payment }, data: approve
    ? { status: "PAID", paid_at: now, received_at: now, confirmed_at: now }
    : { status: "FAILED" } });
}

// Satu snapshot SQL: bukan dua sum terpisah yang dapat melewati commit bersamaan.
// Basis periode laporan tetap tanggal checkout, menjaga laporan historis.
export async function getPaymentTotals(start: Date, end: Date, unit?: string, db: Prisma.TransactionClient = prisma) {
  const checkoutStart = toDateOnly(start);
  const checkoutEnd = toDateOnly(end);
  // Batas tanggal kalender (UTC midnight) diubah ke instant awal hari WIB untuk arus refund.
  const refundStart = new Date(+start - 7 * 3600000);
  const refundEnd = new Date(+end - 7 * 3600000);
  const filter = unit ? Prisma.sql`AND r.id_unit = ${unit}` : Prisma.empty;
  const result = await db.$queryRaw<{ kind: string; amount: bigint }[]>`
    SELECT kind, SUM(amount)::bigint AS amount FROM (
      SELECT p.channel AS kind, p.expected_amount AS amount FROM payment_attempts p
        JOIN reservations r ON r.id_reservasi = p.id_reservasi
        WHERE p.status = 'PAID' AND r.tgl_checkout >= ${checkoutStart}::date AND r.tgl_checkout < ${checkoutEnd}::date
          ${filter}
      UNION ALL
      SELECT 'TOPUP', s.new_total - s.old_total FROM schedule_changes s
        JOIN reservations r ON r.id_reservasi = s.id_reservasi
        WHERE s.received_at IS NOT NULL AND r.tgl_checkout >= ${checkoutStart}::date AND r.tgl_checkout < ${checkoutEnd}::date
          ${filter}
      UNION ALL
      SELECT 'LEGACY', r.total_tagihan FROM reservations r
        WHERE r.source = 'APP' AND r.status_pesanan = 'Selesai' AND r.tgl_checkout >= ${checkoutStart}::date AND r.tgl_checkout < ${checkoutEnd}::date
          AND NOT EXISTS (SELECT 1 FROM payment_attempts p WHERE p.id_reservasi = r.id_reservasi)
          ${filter}
      UNION ALL
      SELECT 'CANCELLATION_REFUND', f.amount FROM reservation_refunds f
        JOIN cancellation_requests c ON c.id_request = f.id_request
        JOIN reservations r ON r.id_reservasi = c.id_reservasi
        WHERE f.status = 'COMPLETED' AND f.completed_at >= ${refundStart} AND f.completed_at < ${refundEnd}
          ${filter}
      UNION ALL
      SELECT 'SCHEDULE_CREDIT', s.credit_amount FROM schedule_changes s
        JOIN reservations r ON r.id_reservasi = s.id_reservasi
        WHERE s.credit_completed_at >= ${refundStart} AND s.credit_completed_at < ${refundEnd}
          ${filter}
      UNION ALL
      SELECT 'PENDING_CANCELLATION', f.amount FROM reservation_refunds f
        JOIN cancellation_requests c ON c.id_request = f.id_request
        JOIN reservations r ON r.id_reservasi = c.id_reservasi
        WHERE f.status = 'PROCESSING' AND f.created_at >= ${refundStart} AND f.created_at < ${refundEnd}
          ${filter}
      UNION ALL
      SELECT 'PENDING_SCHEDULE', s.credit_amount FROM schedule_changes s
        JOIN reservations r ON r.id_reservasi = s.id_reservasi
        WHERE s.credit_amount IS NOT NULL AND s.credit_completed_at IS NULL
          AND s.applied_at >= ${refundStart} AND s.applied_at < ${refundEnd}
          ${filter}
    ) ledger GROUP BY kind`;
  const amounts = new Map(result.map(row => [row.kind, Number(row.amount)]));
  const manual = amounts.get("MANUAL") ?? 0;
  const midtrans = amounts.get("MIDTRANS") ?? 0;
  const legacy = amounts.get("LEGACY") ?? 0;
  const topups = amounts.get("TOPUP") ?? 0;
  const cancellationRefunds = amounts.get("CANCELLATION_REFUND") ?? 0;
  const scheduleCredits = amounts.get("SCHEDULE_CREDIT") ?? 0;
  const initial = manual + midtrans + legacy;
  const income = initial + topups;
  const refunds = cancellationRefunds + scheduleCredits;
  return { income, refunds, initial, net: income - refunds, manual, midtrans, legacy, topups,
    cancellationRefunds, scheduleCredits, pendingCancellationRefunds: amounts.get("PENDING_CANCELLATION") ?? 0,
    pendingScheduleCredits: amounts.get("PENDING_SCHEDULE") ?? 0 };
}

export function paymentLabel(payment: Pick<PaymentAttempt, "status" | "needs_review">) {
  if (payment.needs_review) return "Pembayaran perlu diperiksa";
  return ({ PAID: "Pembayaran berhasil", EXPIRED: "Pembayaran kedaluwarsa", FAILED: "Pembayaran gagal",
    MANUAL_REVIEW: "Bukti sedang diperiksa", PREPARING: "Pembayaran sedang disiapkan", UNKNOWN: "Status pembayaran belum diketahui",
    READY: "Menunggu pembayaran", PENDING: "Menunggu pembayaran" } as Record<string, string>)[payment.status] ?? "Periksa status pembayaran";
}
