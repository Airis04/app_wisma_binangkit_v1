import { randomUUID } from "node:crypto";
import type { PaymentAttempt, Prisma, Reservation } from "@prisma/client";
import prisma from "@/lib/prisma";
import { lockUnit, expireHolds, activeReservationWhere } from "./reservation-service";
import { scheduleHoldOverlap } from "./schedule-slots";
import { unitBlockOverlap } from "./unit-blocks";
import { couponClaimValid } from "./loyalty";
import { claimManualPayment } from "./payment-ledger";
import { createSnap, getProviderStatus, midtransConfig, MIN_SNAP_REMAINING_MS, PaymentError, providerPaidTime, isCreateRejected, paymentTrace, type ProviderStatus } from "./midtrans";

const LEASE_MS = 30_000;
const CHECK_INTERVAL_MS = 15_000;
const inTransaction = <T>(fn: (tx: Prisma.TransactionClient) => Promise<T>) => prisma.$transaction(fn, { isolationLevel: "ReadCommitted", maxWait: 15000, timeout: 15000 });

function eligible(reservation: Reservation) {
  return reservation.status_pesanan === "Menunggu Pembayaran" && !!reservation.batas_pembayaran && +reservation.batas_pembayaran > Date.now() && !reservation.bukti_bayar;
}
function assertEligible(reservation: Reservation) {
  if (!eligible(reservation)) throw new PaymentError("Pesanan tidak lagi dapat dibayar. Periksa status pesanan yang sama.", 409, "NOT_PAYABLE");
}
async function initialReservation(id: string, userId?: string) {
  const result = await prisma.reservation.findUnique({ where: { id_reservasi: id } });
  if (!result || (userId && result.id_user !== userId)) throw new PaymentError("Reservasi tidak ditemukan", 404, "NOT_FOUND");
  return result;
}

export async function chooseManualPayment(id: string, userId: string) {
  const initial = await initialReservation(id, userId);
  return inTransaction(async (tx) => {
    await lockUnit(tx, initial.id_unit);
    await expireHolds(tx, initial.id_unit);
    const current = await tx.reservation.findUniqueOrThrow({ where: { id_reservasi: id } });
    assertEligible(current);
    return claimManualPayment(tx, current);
  });
}

async function claimLease(tx: Prisma.TransactionClient, payment: PaymentAttempt) {
  const owner = randomUUID();
  return tx.paymentAttempt.update({ where: { id_payment: payment.id_payment }, data: {
    lease_owner: owner, lease_until: new Date(Date.now() + LEASE_MS), next_check_at: new Date(Date.now() + CHECK_INTERVAL_MS),
  } });
}
async function releaseLease(payment: PaymentAttempt, errorCode?: string) {
  await prisma.paymentAttempt.updateMany({ where: { id_payment: payment.id_payment, lease_owner: payment.lease_owner }, data: {
    lease_owner: null, lease_until: null, last_checked_at: new Date(), last_error_code: errorCode ?? null,
  } });
}
async function unknown(payment: PaymentAttempt, code: string) {
  await prisma.paymentAttempt.updateMany({ where: { id_payment: payment.id_payment, lease_owner: payment.lease_owner, status: { not: "PAID" } }, data: {
    status: "UNKNOWN", last_error_code: code,
    ...(+payment.expires_at! <= Date.now() ? { needs_review: true, review_reason: "UNRESOLVED_AT_EXPIRY" } : {}),
  } });
}

export async function startMidtransPayment(id: string, userId: string, traceId = randomUUID()) {
  const initial = await initialReservation(id, userId);
  const prepared = await inTransaction(async (tx) => {
    await lockUnit(tx, initial.id_unit);
    await expireHolds(tx, initial.id_unit);
    const reservation = await tx.reservation.findUniqueOrThrow({ where: { id_reservasi: id } });
    const existing = await tx.paymentAttempt.findUnique({ where: { id_reservasi: id } });
    if (existing?.channel === "MANUAL") throw new PaymentError("Jalur transfer manual sudah dipilih. Lanjutkan pesanan yang sama.");
    if (existing?.status === "PAID") throw new PaymentError("Pesanan sudah lunas", 409, "ALREADY_PAID");
    assertEligible(reservation);
    if (existing?.needs_review || (existing && ["FAILED", "EXPIRED"].includes(existing.status))) throw new PaymentError("Pembayaran ini perlu diperiksa. Tidak dibuat tagihan baru.");
    // 404 sebelum metode dipilih tidak membatalkan sesi Snap yang sudah tersimpan.
    if (existing?.checkout_url) return { payment: existing, work: false, recover: false };
    if (existing?.lease_until && +existing.lease_until > Date.now()) return { payment: existing, work: false, recover: false };
    if (existing?.next_check_at && +existing.next_check_at > Date.now()) return { payment: existing, work: false, recover: false };
    if (!midtransConfig().enabled) throw new PaymentError("Midtrans sandbox belum tersedia. Transfer manual tetap tersedia sebelum jalur dipilih.", 503, "NOT_CONFIGURED");
    if (+reservation.batas_pembayaran! - Date.now() < MIN_SNAP_REMAINING_MS) throw new PaymentError("Sisa waktu kurang dari batas minimum Midtrans. Tenggat tidak diperpanjang; gunakan jalur yang masih tersedia.", 409, "INSUFFICIENT_HOLD");
    const uuid = randomUUID();
    const payment = existing ?? await tx.paymentAttempt.create({ data: {
      id_payment: uuid, id_reservasi: id, channel: "MIDTRANS", status: "PREPARING",
      expected_amount: reservation.total_tagihan, expires_at: reservation.batas_pembayaran,
      provider_order_id: `WB-${uuid.replaceAll("-", "")}`,
    } });
    return { payment: await claimLease(tx, payment), work: true,
      recover: !!existing && !(existing.status === "PREPARING" && isCreateRejected(existing.last_error_code)) };
  });
  paymentTrace(traceId, "intent_prepared", { checkout_available: !!prepared.payment.checkout_url });
  if (!prepared.work) return;
  const payment = prepared.payment;
  let errorCode: string | undefined;
  try {
    if (prepared.recover) {
      const status = await getProviderStatus(payment.provider_order_id!, traceId);
      if (status) { await applyProviderStatus(payment.id_payment, status); return; }
      // 404 sebelum memilih metode bukan gagal. Regenerasi order_id SAMA
      // membatalkan token lama menurut Snap Advanced Feature, bukan tagihan kedua.
    }
    const snap = await createSnap({ orderId: payment.provider_order_id!, amount: payment.expected_amount, deadline: payment.expires_at! }, traceId);
    const persisted = await inTransaction(async (tx) => {
      await lockUnit(tx, initial.id_unit);
      const current = await tx.paymentAttempt.findUniqueOrThrow({ where: { id_payment: payment.id_payment } });
      if (current.lease_owner !== payment.lease_owner || current.status === "PAID") return false;
      await tx.paymentAttempt.update({ where: { id_payment: current.id_payment }, data: {
        snap_token: snap.token, checkout_url: snap.url,
        status: ["PREPARING", "UNKNOWN"].includes(current.status) ? "READY" : current.status,
      } });
      return true;
    });
    paymentTrace(traceId, persisted ? "checkout_persisted" : "checkout_persist_skipped");
  } catch (error) {
    errorCode = error instanceof PaymentError ? error.code : "LOCAL_PERSIST_FAILED";
    if (!prepared.recover && isCreateRejected(errorCode)) {
      await prisma.paymentAttempt.updateMany({ where: { id_payment: payment.id_payment, lease_owner: payment.lease_owner, status: { not: "PAID" } }, data: {
        status: "PREPARING", last_error_code: errorCode,
      } });
    } else await unknown(payment, errorCode);
    paymentTrace(traceId, "checkout_failed", { code: errorCode });
    throw error instanceof PaymentError ? error : new PaymentError("Pembayaran belum tersimpan. Periksa pesanan yang sama.", 503, errorCode, { trace_id: traceId, stage: "checkout_persist" });
  } finally { await releaseLease(payment, errorCode); }
}

function validateIdentity(payment: PaymentAttempt, status: ProviderStatus) {
  if (payment.channel !== "MIDTRANS" || status.order_id !== payment.provider_order_id ||
      Number(status.gross_amount) !== payment.expected_amount || status.currency !== payment.currency ||
      (payment.provider_transaction_id && status.transaction_id !== payment.provider_transaction_id)) {
    throw new PaymentError("Identitas atau nominal transaksi tidak cocok", 422, "PAYMENT_MISMATCH");
  }
}

// Digunakan rekonsiliasi DAN webhook; tidak menerima status dari redirect Android.
export async function applyProviderStatus(idPayment: string, status: ProviderStatus) {
  const initial = await prisma.paymentAttempt.findUniqueOrThrow({ where: { id_payment: idPayment }, include: { reservation: true } });
  validateIdentity(initial, status);
  return inTransaction(async (tx) => {
    await lockUnit(tx, initial.reservation.id_unit);
    await expireHolds(tx, initial.reservation.id_unit);
    const payment = await tx.paymentAttempt.findUniqueOrThrow({ where: { id_payment: idPayment } });
    const reservation = await tx.reservation.findUniqueOrThrow({ where: { id_reservasi: payment.id_reservasi } });
    validateIdentity(payment, status);
    if (payment.status === "PAID") {
      // Status lama tidak dapat menurunkan pemasukan/konfirmasi yang sudah tercatat.
      if (["refund", "partial_refund", "chargeback", "partial_chargeback"].includes(status.transaction_status)) {
        await tx.paymentAttempt.update({ where: { id_payment: idPayment }, data: { needs_review: true, review_reason: "PROVIDER_REVERSAL_REQUIRES_REVIEW" } });
      }
      return;
    }
    if (payment.expected_amount !== reservation.total_tagihan) throw new PaymentError("Snapshot nominal tidak cocok", 422, "PAYMENT_MISMATCH");
    const fraud = status.fraud_status;
    const paid = status.status_code === "200" && (status.transaction_status === "settlement" || status.transaction_status === "capture") &&
      (fraud === undefined || fraud === "accept") && (status.payment_type !== "credit_card" || fraud === "accept");
    const common = { provider_transaction_id: status.transaction_id, payment_method: status.payment_type,
      provider_status: status.transaction_status, last_checked_at: new Date(), last_error_code: null };
    if (paid) {
      const paidAt = providerPaidTime(status.settlement_time);
      const timeInvalid = (!!status.settlement_time && !paidAt) || (!!paidAt && +paidAt < +payment.created_at - 60_000);
      const deadline = payment.expires_at!;
      const onTime = paidAt ? +paidAt <= +deadline : Date.now() <= +deadline;
      const conflict = await tx.reservation.findFirst({ where: {
        id_unit: reservation.id_unit, id_reservasi: { not: reservation.id_reservasi }, ...activeReservationWhere(),
        tgl_checkin: { lt: reservation.tgl_checkout }, tgl_checkout: { gt: reservation.tgl_checkin },
      } });
      const unit = await tx.unit.findUniqueOrThrow({ where: { id_unit: reservation.id_unit } });
      const held = await scheduleHoldOverlap(tx, reservation.id_unit, reservation.tgl_checkin, reservation.tgl_checkout, reservation.id_reservasi);
      const blocked = await unitBlockOverlap(tx, reservation.id_unit, reservation.tgl_checkin, reservation.tgl_checkout);
      const couponValid = await couponClaimValid(tx, reservation);
      const reason = timeInvalid ? "PAID_TIME_INVALID" : !onTime ? "PAID_AFTER_HOLD_OR_TIME_UNKNOWN" : conflict || held ? "SLOT_REALLOCATED" :
        unit.status_unit === "Perawatan" || blocked ? "UNIT_UNAVAILABLE" : !couponValid ? "COUPON_REALLOCATED" :
        reservation.status_pesanan === "Menunggu Konfirmasi" ? "RESERVATION_REQUIRES_REVIEW" : null;
      await tx.paymentAttempt.update({ where: { id_payment: idPayment }, data: { ...common, status: "PAID",
        paid_at: paidAt, received_at: new Date(), confirmed_at: reason ? null : new Date(), needs_review: !!reason, review_reason: reason,
      } });
      if (!reason) await tx.reservation.update({ where: { id_reservasi: reservation.id_reservasi }, data: { status_pesanan: "Selesai" } });
      return;
    }
    const failed = ["deny", "cancel", "failure"].includes(status.transaction_status) || fraud === "deny";
    const expired = status.transaction_status === "expire";
    const pending = status.transaction_status === "pending" && (!fraud || fraud === "accept");
    const missingCheckout = pending && !payment.checkout_url;
    const needsReview = !failed && !expired && (!pending || missingCheckout || +payment.expires_at! <= Date.now());
    // Terminal tidak diturunkan menjadi pending; settlement kemudian tetap diterima.
    const next = failed ? "FAILED" : expired ? "EXPIRED" : ["FAILED", "EXPIRED"].includes(payment.status) ? payment.status : pending ? "PENDING" : "UNKNOWN";
    await tx.paymentAttempt.update({ where: { id_payment: idPayment }, data: { ...common, status: next,
      needs_review: needsReview, review_reason: needsReview ? (missingCheckout ? "CHECKOUT_REFERENCE_MISSING" : "PROVIDER_STATE_REQUIRES_REVIEW") : null,
    } });
    // Jangan melepas slot lebih awal hanya karena satu metode gagal. Hold asli tetap.
  });
}

export async function reconcilePayment(id: string, notification?: ProviderStatus) {
  const initial = await initialReservation(id);
  const payment = await inTransaction(async (tx) => {
    await lockUnit(tx, initial.id_unit);
    const current = await tx.paymentAttempt.findUnique({ where: { id_reservasi: id } });
    if (!current || current.channel !== "MIDTRANS") return null;
    if (notification) validateIdentity(current, notification);
    if (current.status === "PAID" && !["refund", "partial_refund", "chargeback", "partial_chargeback"].includes(notification?.transaction_status ?? "")) return null;
    if (current.lease_until && +current.lease_until > Date.now()) {
      if (notification) throw new PaymentError("Transaksi sedang diproses; kirim ulang notifikasi", 503, "PAYMENT_BUSY");
      return null;
    }
    if (!notification && current.next_check_at && +current.next_check_at > Date.now()) return null;
    if (!midtransConfig().ready) throw new PaymentError("Provider belum dikonfigurasi", 503, "NOT_CONFIGURED");
    return claimLease(tx, current);
  });
  if (!payment) return;
  let errorCode: string | undefined;
  try {
    const status = await getProviderStatus(payment.provider_order_id!);
    if (!status) {
      if (notification) throw new PaymentError("Status provider belum tersedia", 503, "PROVIDER_NOT_FOUND");
      if (payment.checkout_url || (payment.status === "PREPARING" && isCreateRejected(payment.last_error_code))) {
        // Sesi valid belum memiliki transaksi Core sebelum metode dipilih.
        // Pertahankan URL/status atau penolakan create yang sudah diketahui.
        errorCode = payment.checkout_url ? undefined : payment.last_error_code ?? undefined;
        return;
      }
      errorCode = "PROVIDER_NOT_FOUND";
      await unknown(payment, "PROVIDER_NOT_FOUND");
      return;
    }
    if (notification && notification.transaction_id !== status.transaction_id) throw new PaymentError("Identitas transaksi notifikasi tidak cocok", 422, "PAYMENT_MISMATCH");
    await applyProviderStatus(payment.id_payment, status);
  } catch (error) {
    const observedCode = error instanceof PaymentError ? error.code : "RECONCILIATION_FAILED";
    // Polling tidak menghapus pengetahuan bahwa create sebelumnya ditolak pasti.
    // Error respons API tetap memakai error pemeriksaan yang baru diterima.
    errorCode = payment.status === "PREPARING" && isCreateRejected(payment.last_error_code)
      ? payment.last_error_code! : observedCode;
    // Error transport tidak menghilangkan data/status yang sudah diketahui.
    await prisma.paymentAttempt.updateMany({ where: { id_payment: payment.id_payment, lease_owner: payment.lease_owner }, data: {
      last_error_code: errorCode,
      ...(+payment.expires_at! <= Date.now() && payment.status !== "PAID" ? { needs_review: true, review_reason: "UNRESOLVED_AT_EXPIRY" } : {}),
    } });
    throw error;
  } finally { await releaseLease(payment, errorCode); }
}
