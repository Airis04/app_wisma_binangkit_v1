import { randomUUID } from "node:crypto";
import type { ScheduleChange } from "@prisma/client";
import prisma from "@/lib/prisma";
import { createSnap, getProviderStatus, midtransConfig, MIN_SNAP_REMAINING_MS, PaymentError, providerPaidTime, type ProviderStatus } from "./midtrans";
import { applySchedule, scheduleStatus, scheduleTransaction } from "./schedule-service";
import { ReservationError } from "./reservation-service";

function assertPayment(change: ScheduleChange, status: ProviderStatus) {
  if (change.provider_order_id !== status.order_id || change.new_total - change.old_total !== Number(status.gross_amount) ||
      status.currency !== "IDR" || (change.provider_transaction_id && change.provider_transaction_id !== status.transaction_id)) {
    throw new PaymentError("Identitas atau nominal pembayaran selisih tidak cocok.", 422, "PAYMENT_MISMATCH");
  }
}

async function applyProvider(change: ScheduleChange, provider: ProviderStatus) {
  await scheduleTransaction(change.id_reservasi, null, async (tx, order) => {
    const current = await tx.scheduleChange.findUniqueOrThrow({ where: { id: change.id } });
    assertPayment(current, provider);
    if (current.received_at) {
      if (["refund", "partial_refund", "chargeback", "partial_chargeback"].includes(provider.transaction_status)) {
        await tx.scheduleChange.update({ where: { id: change.id }, data: { review_reason: "PROVIDER_REVERSAL_REQUIRES_REVIEW" } });
      }
      return;
    }
    const state = scheduleStatus(current);
    const common = { provider_status: provider.transaction_status, provider_transaction_id: provider.transaction_id };
    const accepted = provider.status_code === "200" &&
      (provider.transaction_status === "settlement" || provider.transaction_status === "capture") &&
      (!provider.fraud_status || provider.fraud_status === "accept") &&
      (provider.payment_type !== "credit_card" || provider.fraud_status === "accept");
    if (accepted) {
      const paidAt = providerPaidTime(provider.settlement_time);
      const now = new Date();
      let review = state !== "AWAITING_PAYMENT" || !current.deadline || now >= current.deadline ||
        (provider.settlement_time && (!paidAt || paidAt > current.deadline || (current.decided_at && +paidAt < +current.decided_at - 60_000)))
        ? "PAID_AFTER_RELEASE_OR_TIME_INVALID" : null;
      if (!review) {
        try { await applySchedule(tx, order, current, null, true); }
        catch (error) {
          if (!(error instanceof ReservationError)) throw error;
          review = "RESERVATION_OR_SLOT_CHANGED";
        }
      }
      await tx.scheduleChange.update({ where: { id: change.id }, data: {
        ...common, received_at: now, review_reason: review, checkout_url: null,
        ...(review ? { status: ["FAILED", "REJECTED"].includes(state) ? state : "EXPIRED" } : {}),
      } });
      return;
    }
    const failed = ["deny", "cancel", "failure"].includes(provider.transaction_status) || provider.fraud_status === "deny";
    const expired = state === "EXPIRED" || provider.transaction_status === "expire";
    await tx.scheduleChange.update({ where: { id: change.id }, data: {
      ...common,
      ...(!["FAILED", "REJECTED"].includes(state) && (expired || failed) ? { status: expired ? "EXPIRED" : "FAILED", checkout_url: null } : {}),
    } });
  });
}

// Lease diambil singkat dengan lock unit. Jaringan Snap dan GET Status berjalan di luar transaksi.
export async function schedulePayment(id: string, changeId: string, owner: string | null, command: "open" | "check", notice?: ProviderStatus) {
  const work = await scheduleTransaction(id, owner, async (tx) => {
    const change = await tx.scheduleChange.findFirst({ where: { id: changeId, id_reservasi: id } });
    if (!change || !change.provider_order_id || !change.deadline) throw new ReservationError("Tagihan selisih tidak ditemukan.", 404);
    if (notice) assertPayment(change, notice);
    if (change.received_at && (!notice || !["refund", "partial_refund", "chargeback", "partial_chargeback"].includes(notice.transaction_status))) return null;
    const now = Date.now();
    if (command === "open") {
      if (scheduleStatus(change) !== "AWAITING_PAYMENT") throw new ReservationError("Tagihan selisih sudah berakhir. Jadwal awal tetap berlaku.");
      if (change.checkout_url) return null;
      if (!midtransConfig().enabled) throw new PaymentError("Midtrans Sandbox belum tersedia.", 503, "NOT_CONFIGURED");
      if (+change.deadline - now < MIN_SNAP_REMAINING_MS) throw new ReservationError("Sisa waktu tidak cukup untuk membuka pembayaran selisih.");
    }
    if (change.lease_until && +change.lease_until > now) {
      if (notice) throw new PaymentError("Pembayaran sedang diperiksa. Coba lagi.", 503, "PAYMENT_BUSY");
      return null;
    }
    if (!notice && change.next_check_at && +change.next_check_at > now) return null;
    const lease = randomUUID();
    const leased = await tx.scheduleChange.update({ where: { id: change.id }, data: {
      lease_owner: lease, lease_until: new Date(now + 25000), next_check_at: new Date(now + 4000),
    } });
    return { change: leased, lease };
  });
  if (!work) return;
  const { change, lease } = work;
  try {
    const status = await getProviderStatus(change.provider_order_id!);
    if (status) {
      await applyProvider(change, status);
      return;
    }
    if (notice) throw new PaymentError("Status pembayaran selisih belum tersedia.", 503, "STATUS_NOT_READY");
    if (command === "open") {
      const result = await createSnap({ orderId: change.provider_order_id!, deadline: change.deadline!, amount: change.new_total - change.old_total });
      await prisma.scheduleChange.updateMany({
        where: { id: change.id, lease_owner: lease, status: "AWAITING_PAYMENT", deadline: { gt: new Date() }, received_at: null },
        data: { checkout_url: result.url },
      });
    }
  } finally {
    await prisma.scheduleChange.updateMany({ where: { id: change.id, lease_owner: lease }, data: { lease_owner: null, lease_until: null } });
  }
}
