import type { Prisma, Reservation, PaymentAttempt } from "@prisma/client";
import prisma from "@/lib/prisma";
import { PaymentError } from "./midtrans";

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
export async function getPaymentIncome(start: Date, end: Date) {
  const result = await prisma.$queryRaw<{ total: bigint }[]>`
    SELECT COALESCE(SUM(amount),0)::bigint AS total FROM (
      SELECT p.expected_amount AS amount FROM payment_attempts p
        JOIN reservations r ON r.id_reservasi = p.id_reservasi
        WHERE p.status = 'PAID' AND r.tgl_checkout >= ${start} AND r.tgl_checkout < ${end}
      UNION ALL
      SELECT r.total_tagihan FROM reservations r
        WHERE r.status_pesanan = 'Selesai' AND r.tgl_checkout >= ${start} AND r.tgl_checkout < ${end}
          AND NOT EXISTS (SELECT 1 FROM payment_attempts p WHERE p.id_reservasi = r.id_reservasi)
    ) income`;
  return Number(result[0]?.total ?? 0);
}

export function paymentLabel(payment: Pick<PaymentAttempt, "status" | "needs_review">) {
  if (payment.needs_review) return "Pembayaran perlu diperiksa";
  return ({ PAID: "Pembayaran berhasil", EXPIRED: "Pembayaran kedaluwarsa", FAILED: "Pembayaran gagal",
    MANUAL_REVIEW: "Bukti sedang diperiksa", PREPARING: "Pembayaran sedang disiapkan", UNKNOWN: "Status pembayaran belum diketahui",
    READY: "Menunggu pembayaran", PENDING: "Menunggu pembayaran" } as Record<string, string>)[payment.status] ?? "Periksa status pembayaran";
}
