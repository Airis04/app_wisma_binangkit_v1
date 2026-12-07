import type { Prisma, ScheduleChange } from "@prisma/client";
import prisma from "@/lib/prisma";
import { midtransConfig } from "./midtrans";
import { applyDiscount, calculateUnitPrice, createPriceQuote, matchesPriceQuote } from "./pricing";
import { type PriceSnapshot, readStoredPrice } from "./price-breakdown";
import { appliedScheduleFunding, requestFundingIssue } from "./refund-policy";
import { schedulePolicy } from "./stage2-policies";
import { toDateOnly } from "./reservation-dates";
import { activeReservationWhere, HOLD_MS, lockUnit, ReservationError } from "./reservation-service";
import { ACTIVE_SCHEDULE_STATES, expireScheduleHold, scheduleHoldOverlap, SCHEDULE_CONFLICT } from "./schedule-slots";
import { unitBlockOverlap } from "./unit-blocks";
import { assertRefundReference } from "./refund-reference";

export const scheduleInclude = {
  payment: true, unit: true,
  schedule_changes: appliedScheduleFunding,
  cancellations: { where: { status: { in: ["PENDING", "APPROVED"] } }, select: { id_request: true }, take: 1 },
} satisfies Prisma.ReservationInclude;
type Order = Prisma.ReservationGetPayload<{ include: typeof scheduleInclude }>;
type Dates = { checkin: Date; checkout: Date };

function checkInTime(date: Date, clock: string) {
  return new Date(`${toDateOnly(date)}T${clock}:00+07:00`);
}

type Policy = Awaited<ReturnType<typeof schedulePolicy>>;
function eligibility(order: Order, policy: Policy, target?: Date, approvedHold = false) {
  const fundingIssue = requestFundingIssue(order);
  if (fundingIssue) return fundingIssue;
  if (order.cancellations.length) return "Selesaikan pengajuan pembatalan sebelum mengubah jadwal.";
  if (approvedHold) return null;
  if (!policy) return "Kebijakan perubahan jadwal belum aktif. Silakan hubungi pengelola.";
  if (order.schedule_changes.length >= policy.maxChanges) return "Batas jumlah perubahan jadwal sudah tercapai.";
  const limit = checkInTime(order.tgl_checkin, policy.checkInWib);
  const newLimit = target ? checkInTime(target, policy.checkInWib) : limit;
  if (Math.min(+limit, +newLimit) - policy.minHours * 3600000 <= Date.now()) return "Batas waktu perubahan jadwal sudah lewat.";
  return null;
}

export function scheduleStatus(change: Pick<ScheduleChange, "status" | "deadline">) {
  return change.status === "AWAITING_PAYMENT" && change.deadline && +change.deadline <= Date.now() ? "EXPIRED" : change.status;
}

export function scheduleLabel(change: Pick<ScheduleChange, "status" | "deadline" | "review_reason"> & { credit_amount?: number | null; credit_completed_at?: Date | null }) {
  if (change.review_reason) return "Pembayaran selisih perlu diperiksa";
  if (change.credit_amount) return change.credit_completed_at ? "Jadwal diperbarui · selisih dikembalikan" : "Jadwal diperbarui · pengembalian selisih diproses";
  return ({
    PENDING: "Perubahan jadwal diajukan", REQUOTE: "Konfirmasi harga baru",
    AWAITING_PAYMENT: "Menunggu pembayaran selisih", APPLIED: "Jadwal diperbarui",
    REJECTED: "Perubahan jadwal ditolak", EXPIRED: "Tenggat perubahan jadwal habis",
    FAILED: "Pembayaran selisih gagal",
  } as Record<string, string>)[scheduleStatus(change)] ?? "Pengajuan perubahan jadwal";
}

export const scheduleLatest = { orderBy: [{ created_at: "desc" }, { id: "desc" }], take: 1 } satisfies Prisma.Reservation$schedule_changesArgs;

function offer(order: Order, dates: Dates, price: PriceSnapshot) {
  return {
    old_checkin: toDateOnly(order.tgl_checkin), old_checkout: toDateOnly(order.tgl_checkout), old_total: order.total_tagihan,
    new_checkin: toDateOnly(dates.checkin), new_checkout: toDateOnly(dates.checkout), new_total: price.total_tagihan,
    difference: price.total_tagihan - order.total_tagihan, ...createPriceQuote(order.id_unit, price),
  };
}

export async function scheduleView(id: string, owner: string) {
  const [order, change, policy] = await Promise.all([
    prisma.reservation.findFirst({ where: { id_reservasi: id, id_user: owner }, include: scheduleInclude }),
    prisma.scheduleChange.findFirst({ where: { id_reservasi: id, reservation: { id_user: owner } }, orderBy: scheduleLatest.orderBy }),
    schedulePolicy(prisma),
  ]);
  if (!order) throw new ReservationError("Reservasi tidak ditemukan.", 404);
  const status = change ? scheduleStatus(change) : null;
  const reason = ACTIVE_SCHEDULE_STATES.includes(status ?? "")
    ? "Selesaikan pengajuan perubahan jadwal yang sedang berjalan sebelum mengajukan lagi."
    : eligibility(order, policy);
  return {
    eligible: reason === null,
    reason,
    request: change ? {
      id: change.id, status, label: scheduleLabel(change), old_checkin: toDateOnly(change.old_checkin),
      old_checkout: toDateOnly(change.old_checkout), old_total: change.old_total,
      new_checkin: toDateOnly(change.new_checkin), new_checkout: toDateOnly(change.new_checkout), new_total: change.new_total,
      difference: change.new_total - change.old_total, deadline: change.deadline?.toISOString() ?? null,
      decision_reason: status === "REJECTED" ? change.decision_reason : null,
      quote: status === "REQUOTE" ? offer(order, { checkin: change.new_checkin, checkout: change.new_checkout }, readStoredPrice(change.new_price)!) : null,
      checkout_url: status === "AWAITING_PAYMENT" && !change.review_reason ? change.checkout_url : null,
      credit_amount: change.credit_amount, credit_completed_at: change.credit_completed_at?.toISOString() ?? null,
    } : null,
  };
}

export async function scheduleTransaction<T>(
  id: string, owner: string | null, work: (tx: Prisma.TransactionClient, order: Order) => Promise<T>,
) {
  const where = { id_reservasi: id, ...(owner ? { id_user: owner } : {}) };
  const anchor = await prisma.reservation.findFirst({ where, select: { id_unit: true } });
  if (!anchor) throw new ReservationError("Reservasi tidak ditemukan.", 404);
  return prisma.$transaction(async tx => {
    await lockUnit(tx, anchor.id_unit);
    const order = await tx.reservation.findFirst({ where, include: scheduleInclude });
    if (!order) throw new ReservationError("Reservasi tidak ditemukan.", 404);
    return work(tx, order);
  }, { isolationLevel: "ReadCommitted", maxWait: 15000, timeout: 15000 });
}

export async function validateSchedule(tx: Prisma.TransactionClient, order: Order, dates: Dates, policy: Policy, approvedHold = false) {
  const reason = eligibility(order, policy, dates.checkin, approvedHold);
  if (reason) throw new ReservationError(reason);
  if (+dates.checkin === +order.tgl_checkin && +dates.checkout === +order.tgl_checkout) {
    throw new ReservationError("Pilih jadwal yang berbeda dari pesanan saat ini.", 400);
  }
  const overlap = await tx.reservation.findFirst({ where: {
    ...activeReservationWhere(), id_unit: order.id_unit, id_reservasi: { not: order.id_reservasi },
    tgl_checkin: { lt: dates.checkout }, tgl_checkout: { gt: dates.checkin },
  }, select: { id_reservasi: true } });
  if (order.unit.status_unit === "Perawatan" || overlap ||
      await unitBlockOverlap(tx, order.id_unit, dates.checkin, dates.checkout) ||
      await scheduleHoldOverlap(tx, order.id_unit, dates.checkin, dates.checkout, order.id_reservasi)) {
    throw new ReservationError(SCHEDULE_CONFLICT);
  }
}

async function schedulePrice(tx: Prisma.TransactionClient, order: Order, dates: Dates) {
  const price = await calculateUnitPrice(tx, order.unit, dates.checkin, dates.checkout);
  const previous = readStoredPrice(order.rincian_harga);
  return previous?.coupon_id && previous.discount_percent
    ? applyDiscount(price, previous.coupon_id, previous.discount_percent) : price;
}

export async function quoteSchedule(id: string, owner: string, dates: Dates) {
  return scheduleTransaction(id, owner, async (tx, order) => {
    await validateSchedule(tx, order, dates, await schedulePolicy(tx));
    return offer(order, dates, await schedulePrice(tx, order, dates));
  });
}

export async function requestSchedule(id: string, owner: string, dates: Dates, token: string, key: string, confirmId?: string) {
  return scheduleTransaction(id, owner, async (tx, order) => {
    await expireScheduleHold(tx, id);
    const existing = await tx.scheduleChange.findFirst({ where: confirmId ? { id: confirmId, id_reservasi: id } :
      { id_reservasi: id, request_key: key } });
    if (existing && (+existing.new_checkin !== +dates.checkin || +existing.new_checkout !== +dates.checkout)) {
      throw new ReservationError("Kunci pengajuan sudah dipakai untuk jadwal lain.");
    }
    if (existing && (!confirmId || existing.status === "PENDING")) return null;
    if (confirmId && existing?.status !== "REQUOTE") throw new ReservationError("Pengajuan tidak sedang menunggu persetujuan harga.");
    if (!confirmId && await tx.scheduleChange.findFirst({ where: { id_reservasi: id, status: { in: ACTIVE_SCHEDULE_STATES } }, select: { id: true } })) {
      throw new ReservationError("Sudah ada pengajuan aktif.");
    }
    await validateSchedule(tx, order, dates, await schedulePolicy(tx));
    const price = await schedulePrice(tx, order, dates);
    if (!matchesPriceQuote(order.id_unit, price, token)) return offer(order, dates, price);
    if (existing) {
      await tx.scheduleChange.update({ where: { id: existing.id }, data: { status: "PENDING", new_price: price, new_total: price.total_tagihan } });
    } else {
      await tx.scheduleChange.create({ data: {
        id_reservasi: id, request_key: key, old_checkin: order.tgl_checkin, old_checkout: order.tgl_checkout,
        old_total: order.total_tagihan, old_price: readStoredPrice(order.rincian_harga) ?? undefined,
        new_checkin: dates.checkin, new_checkout: dates.checkout, new_total: price.total_tagihan, new_price: price,
      } });
    }
    return null;
  });
}

export async function applySchedule(tx: Prisma.TransactionClient, order: Order, change: ScheduleChange, policy: Policy, approvedHold = false) {
  if (+order.tgl_checkin !== +change.old_checkin || +order.tgl_checkout !== +change.old_checkout || order.total_tagihan !== change.old_total) {
    throw new ReservationError("Pesanan sudah berubah. Pengajuan perlu diperiksa.");
  }
  await validateSchedule(tx, order, { checkin: change.new_checkin, checkout: change.new_checkout }, policy, approvedHold);
  await tx.reservation.update({ where: { id_reservasi: order.id_reservasi }, data: {
    tgl_checkin: change.new_checkin, tgl_checkout: change.new_checkout,
    total_tagihan: change.new_total, rincian_harga: readStoredPrice(change.new_price)!,
  } });
  await tx.scheduleChange.update({ where: { id: change.id }, data: { status: "APPLIED", applied_at: new Date(), checkout_url: null,
    credit_amount: change.new_total < change.old_total ? change.old_total - change.new_total : null } });
}

export async function decideSchedule(id: string, admin: string, approve: boolean, reason: string) {
  const anchor = await prisma.scheduleChange.findUnique({ where: { id }, select: { id_reservasi: true } });
  if (!anchor) throw new ReservationError("Pengajuan tidak ditemukan.", 404);
  return scheduleTransaction(anchor.id_reservasi, null, async (tx, order) => {
    const change = await tx.scheduleChange.findUniqueOrThrow({ where: { id } });
    if (change.decision_reason === reason && change.decided_by === admin &&
        (approve ? ["AWAITING_PAYMENT", "APPLIED", "REQUOTE"].includes(change.status) : change.status === "REJECTED")) return;
    if (change.status !== "PENDING" && !(!approve && ["REQUOTE", "AWAITING_PAYMENT"].includes(scheduleStatus(change)))) {
      throw new ReservationError("Pengajuan sudah diproses atau menunggu konfirmasi harga.");
    }
    const now = new Date();
    const decision = { decided_by: admin, decided_at: now, decision_reason: reason };
    if (!approve) {
      await tx.scheduleChange.update({ where: { id }, data: { ...decision, status: "REJECTED", checkout_url: null } });
      return;
    }
    const dates = { checkin: change.new_checkin, checkout: change.new_checkout };
    const policy = await schedulePolicy(tx);
    await validateSchedule(tx, order, dates, policy);
    const price = await schedulePrice(tx, order, dates);
    const previous = readStoredPrice(change.new_price)!;
    if (!matchesPriceQuote(order.id_unit, price, createPriceQuote(order.id_unit, previous).quote_token)) {
      await tx.scheduleChange.update({ where: { id }, data: { ...decision, status: "REQUOTE", new_price: price, new_total: price.total_tagihan } });
      return;
    }
    if (change.new_total < change.old_total && policy?.lowerPrice !== "REFUND_DIFFERENCE") {
      throw new ReservationError("Harga lebih rendah. Persetujuan menunggu kebijakan pengembalian selisih dari pemilik.");
    }
    if (change.new_total <= change.old_total) {
      await applySchedule(tx, order, change, policy);
      await tx.scheduleChange.update({ where: { id }, data: decision });
      return;
    }
    if (!midtransConfig().enabled) throw new ReservationError("Midtrans Sandbox belum tersedia.", 503);
    const deadline = new Date(+now + HOLD_MS);
    if (+deadline > Math.min(+checkInTime(order.tgl_checkin, policy!.checkInWib), +checkInTime(change.new_checkin, policy!.checkInWib)) - policy!.minHours * 3600000) {
      throw new ReservationError("Waktu sebelum check-in tidak cukup untuk menahan tanggal baru selama 15 menit.");
    }
    await tx.scheduleChange.update({ where: { id }, data: {
      ...decision, status: "AWAITING_PAYMENT", deadline, provider_order_id: `WS-${id.replaceAll("-", "")}`,
    } });
  });
}

export async function recordScheduleCredit(id: string, admin: string, reference: string) {
  const change = await prisma.scheduleChange.findUnique({ where: { id } });
  if (!change) throw new ReservationError("Pengajuan tidak ditemukan.", 404);
  return scheduleTransaction(change.id_reservasi, null, async (tx, order) => {
    const current = await tx.scheduleChange.findUniqueOrThrow({ where: { id } });
    if (current.credit_completed_at && current.credit_reference === reference) return;
    const paid = order.payment;
    if (current.status !== "APPLIED" || !current.credit_amount || current.credit_completed_at ||
        !paid || paid.status !== "PAID" || !paid.received_at || !paid.confirmed_at || paid.needs_review ||
        order.schedule_changes.some(event => !!event.review_reason)) {
      throw new ReservationError("Pengembalian selisih perlu diperiksa.");
    }
    await assertRefundReference(tx, reference, "schedule");
    await tx.scheduleChange.update({ where: { id }, data: {
      credit_completed_at: new Date(), credit_reference: reference, credit_by: admin,
    } });
  });
}
