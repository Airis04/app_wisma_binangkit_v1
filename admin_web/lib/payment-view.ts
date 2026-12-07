import type { PaymentAttempt, Reservation } from "@prisma/client";
import { midtransConfig, isCreateRejected } from "./midtrans";
import { paymentLabel } from "./payment-ledger";

export function paymentView(reservation: Reservation, payment?: PaymentAttempt | null, includeCheckout = false) {
  const paid = payment?.status === "PAID";
  const unverifiedHistory = paid && payment.legacy && (!payment.received_at || !payment.confirmed_at);
  const expired = payment?.channel === "MIDTRANS" && !!payment.expires_at && +payment.expires_at <= Date.now();
  const unresolved = expired && !!payment && ["PREPARING", "READY", "PENDING", "UNKNOWN"].includes(payment.status);
  const needsReview = payment?.needs_review || unresolved;
  const createRejected = payment?.status === "PREPARING" && isCreateRejected(payment.last_error_code);
  return {
    pembayaran_otomatis_tersedia: midtransConfig().enabled,
    status_reservasi: reservation.status_pesanan === "Selesai" ? "Terkonfirmasi" : reservation.status_pesanan,
    status_menginap: reservation.checkout_actual ? "Selesai menginap" : reservation.checkin_actual ? "Sedang menginap" : null,
    status_pembayaran: unverifiedHistory ? "Pembayaran historis perlu diverifikasi" : paid ? "Lunas" : reservation.source === "EXTERNAL" ? "Pembayaran luar aplikasi belum tercatat" :
      reservation.status_pesanan === "Menunggu Konfirmasi" ? "Menunggu pemeriksaan" : "Belum lunas",
    pembayaran: payment ? {
      id_pembayaran: payment.id_payment, jalur: payment.channel, status: payment.status,
      label: needsReview ? "Pembayaran perlu diperiksa" : unverifiedHistory ? "Pembayaran historis perlu diverifikasi" :
        expired && !paid ? "Pembayaran kedaluwarsa" : createRejected ? "Pembuatan pembayaran ditolak" : paymentLabel(payment),
      status_checkout: paid ? "PAID" : needsReview ? "REVIEW" : expired ? "EXPIRED" : createRejected ? "CREATE_REJECTED" : payment.checkout_url ? "READY" : payment.status === "UNKNOWN" ? "CREATE_UNKNOWN" : "NOT_READY",
      kode_gangguan: payment.last_error_code,
      nominal: payment.expected_amount, mata_uang: payment.currency,
      metode: payment.payment_method, order_id: payment.provider_order_id, transaction_id: payment.provider_transaction_id,
      batas_pembayaran: payment.expires_at?.toISOString() ?? null,
      dibayar_pada: payment.paid_at?.toISOString() ?? null,
      diterima_pada: payment.received_at?.toISOString() ?? null,
      dikonfirmasi_pada: payment.confirmed_at?.toISOString() ?? null,
      perlu_pemeriksaan: !!needsReview, alasan_pemeriksaan: payment.review_reason ?? (unresolved ? "UNRESOLVED_AT_EXPIRY" : null),
      data_lama: payment.legacy,
      checkout_url: includeCheckout && payment.channel === "MIDTRANS" && !paid && !expired && !payment.needs_review &&
        !["FAILED", "EXPIRED"].includes(payment.status) && reservation.status_pesanan === "Menunggu Pembayaran" ? payment.checkout_url : null,
      pemeriksaan_berikutnya: payment.next_check_at?.toISOString() ?? null,
      gangguan_provider: !!payment.last_error_code,
    } : null,
  };
}
