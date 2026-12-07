import type { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { applyDiscount, calculateUnitPrice, createPriceQuote, matchesPriceQuote } from "@/lib/pricing";
import { readStoredPrice, type PriceQuote } from "@/lib/price-breakdown";
import { recordManualDecision } from "@/lib/payment-ledger";
import { scheduleHoldOverlap } from "./schedule-slots";
import { unitBlockOverlap } from "./unit-blocks";
import { couponClaimValid, couponForQuote } from "./loyalty";

export const HOLD_MS = 15 * 60 * 1000;
export const reservationInclude = { payment: true, unit: { select: {
  id_unit: true, nama_unit: true, kategori: true, harga_per_malam: true,
  kapasitas: true, foto_unit: true, status_unit: true,
} } } satisfies Prisma.ReservationInclude;

export async function lockUnit(tx: Prisma.TransactionClient, id: string) {
  // Semua alokasi, unggah bukti, dan keputusan admin mengikuti urutan lock ini.
  await tx.$queryRaw`SELECT id_unit FROM units WHERE id_unit = ${id} FOR UPDATE`;
}
export async function expireHolds(tx: Prisma.TransactionClient, idUnit?: string) {
  await tx.reservation.updateMany({ where: {
    ...(idUnit ? { id_unit: idUnit } : {}), status_pesanan: "Menunggu Pembayaran",
    batas_pembayaran: { lte: new Date() },
  }, data: { status_pesanan: "Batal" } });
}
export function activeReservationWhere(): Prisma.ReservationWhereInput {
  return { OR: [
    { status_pesanan: { in: ["Menunggu Konfirmasi", "Selesai"] } },
    { status_pesanan: "Menunggu Pembayaran", OR: [{ batas_pembayaran: null }, { batas_pembayaran: { gt: new Date() } }] },
  ] };
}
export class ReservationError extends Error {
  constructor(message: string, public status = 409) { super(message); }
}
export class PriceChangedError extends ReservationError {
  constructor(public quote: PriceQuote, public code: "PRICE_CHANGED" | "PRICE_CONFIRMATION_REQUIRED") {
    super(code === "PRICE_CHANGED" ? "Harga berubah sejak pengecekan terakhir. Tinjau rincian terbaru dan konfirmasi kembali." : "Tinjau rincian harga sebelum mengonfirmasi pesanan.");
  }
}
export async function nextReservationId(tx: Prisma.TransactionClient) {
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext('wisma-reservation-id'))::text`;
  const last = await tx.reservation.findFirst({ where: { id_reservasi: { startsWith: "RES-" } }, orderBy: { id_reservasi: "desc" }, select: { id_reservasi: true } });
  const number = last ? Number(last.id_reservasi.slice(4)) + 1 : 1;
  if (!Number.isInteger(number) || number > 999999) throw new ReservationError("Nomor reservasi tidak tersedia", 503);
  return `RES-${String(number).padStart(6, "0")}`;
}
export async function allocateReservation(input: { id_user: string; id_unit: string; checkin: Date; checkout: Date; key?: string; quoteToken?: string; couponId?: string }) {
  // READ COMMITTED: query setelah row lock melihat hasil transaksi pendahulu.
  return prisma.$transaction(async (tx) => {
    if (input.key) {
      // Retry dengan key sama tetap serial meskipun payload memilih unit berbeda.
      const scope = `reservation-key:${input.id_user}:${input.key}`;
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${scope}))::text`;
    }
    await lockUnit(tx, input.id_unit);
    await expireHolds(tx, input.id_unit);
    if (input.key) {
      const previous = await tx.reservation.findUnique({ where: { id_user_kunci_idempotensi: { id_user: input.id_user, kunci_idempotensi: input.key } }, include: reservationInclude });
      if (previous) {
        const original = await tx.scheduleChange.findFirst({ where: { id_reservasi: previous.id_reservasi, status: "APPLIED" }, orderBy: [{ applied_at: "asc" }, { id: "asc" }],
          select: { old_checkin: true, old_checkout: true, old_price: true } });
        if (previous.id_unit !== input.id_unit || +(original?.old_checkin ?? previous.tgl_checkin) !== +input.checkin ||
            +(original?.old_checkout ?? previous.tgl_checkout) !== +input.checkout ||
            readStoredPrice(original?.old_price ?? previous.rincian_harga)?.coupon_id !== input.couponId) throw new ReservationError("Kunci pengiriman sudah dipakai untuk pesanan berbeda");
        return previous;
      }
    }
    const unit = await tx.unit.findUnique({ where: { id_unit: input.id_unit } });
    if (!unit) throw new ReservationError("Unit tidak ditemukan", 404);
    if (unit.status_unit === "Perawatan") throw new ReservationError("Unit sedang dalam perawatan", 400);
    if (await unitBlockOverlap(tx, input.id_unit, input.checkin, input.checkout)) throw new ReservationError("Unit diblokir pada tanggal tersebut");
    const overlap = await tx.reservation.findFirst({ where: {
      id_unit: input.id_unit, ...activeReservationWhere(), tgl_checkin: { lt: input.checkout }, tgl_checkout: { gt: input.checkin },
    }, include: reservationInclude });
    if (overlap) {
      if (overlap.id_user === input.id_user && +overlap.tgl_checkin === +input.checkin && +overlap.tgl_checkout === +input.checkout) return overlap;
      throw new ReservationError("Slot tanggal sudah terisi");
    }
    if (await scheduleHoldOverlap(tx, input.id_unit, input.checkin, input.checkout)) throw new ReservationError("Slot tanggal sudah terisi");
    const base = await calculateUnitPrice(tx, unit, input.checkin, input.checkout);
    const coupon = input.couponId ? await couponForQuote(tx, input.id_user, input.couponId, true) : null;
    const price = coupon ? applyDiscount(base, coupon.id, coupon.percent) : base;
    if (!matchesPriceQuote(unit.id_unit, price, input.quoteToken)) {
      throw new PriceChangedError(createPriceQuote(unit.id_unit, price), input.quoteToken ? "PRICE_CHANGED" : "PRICE_CONFIRMATION_REQUIRED");
    }
    const created = await tx.reservation.create({ data: {
      id_reservasi: await nextReservationId(tx), id_user: input.id_user, id_unit: input.id_unit,
      tgl_checkin: input.checkin, tgl_checkout: input.checkout, total_tagihan: price.total_tagihan, rincian_harga: price,
      status_pesanan: "Menunggu Pembayaran", batas_pembayaran: new Date(Date.now() + HOLD_MS), kunci_idempotensi: input.key,
    }, include: reservationInclude });
    if (coupon) await tx.loyaltyCoupon.update({ where: { id: coupon.id }, data: { reserved_by: created.id_reservasi } });
    return created;
  }, { isolationLevel: "ReadCommitted", maxWait: 15000, timeout: 15000 });
}

export async function decideReservation(id: string, approve: boolean) {
  const initial = await prisma.reservation.findUnique({ where: { id_reservasi: id }, select: { id_unit: true } });
  if (!initial) return { ok: false as const, message: "Reservasi tidak ditemukan" };
  return prisma.$transaction(async (tx) => {
    await lockUnit(tx, initial.id_unit);
    const reservation = await tx.reservation.findUnique({ where: { id_reservasi: id } });
    if (!reservation || reservation.status_pesanan !== "Menunggu Konfirmasi") return { ok: false as const, message: "Reservasi sudah diproses atau belum memiliki bukti pembayaran" };
    if (approve) {
      await expireHolds(tx, initial.id_unit);
      const conflict = await tx.reservation.findFirst({ where: {
        id_reservasi: { not: id }, id_unit: initial.id_unit, ...activeReservationWhere(),
        tgl_checkin: { lt: reservation.tgl_checkout }, tgl_checkout: { gt: reservation.tgl_checkin },
      } });
      if (conflict || await scheduleHoldOverlap(tx, initial.id_unit, reservation.tgl_checkin, reservation.tgl_checkout, id) ||
          await unitBlockOverlap(tx, initial.id_unit, reservation.tgl_checkin, reservation.tgl_checkout) || !await couponClaimValid(tx, reservation)) {
        return { ok: false as const, message: "Slot sudah disetujui untuk reservasi lain" };
      }
    }
    const payment = await tx.paymentAttempt.findUnique({ where: { id_reservasi: id } });
    if (payment?.channel === "MIDTRANS") return { ok: false as const, message: "Transaksi Midtrans diperiksa melalui status provider" };
    await recordManualDecision(tx, reservation, approve);
    await tx.reservation.update({ where: { id_reservasi: id }, data: { status_pesanan: approve ? "Selesai" : "Batal" } });
    return { ok: true as const, message: approve ? "Pembayaran disetujui dan jadwal terkunci" : "Pesanan dibatalkan dan slot dilepas" };
  }, { isolationLevel: "ReadCommitted" });
}
