import prisma from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import { activeReservationWhere, lockUnit, nextReservationId, ReservationError } from "./reservation-service";
import { scheduleHoldOverlap, ACTIVE_SCHEDULE_STATES } from "./schedule-slots";
import { unitBlockOverlap } from "./unit-blocks";
import { issueCoupons } from "./loyalty";
import { parseDateOnly } from "./reservation-dates";

export async function createCalendarEntry(input: {
  admin: string; idUnit: string; start: Date; end: Date; note: string; guest?: string; key: string;
}) {
  return prisma.$transaction(async tx => {
    await lockUnit(tx, input.idUnit);
    const unit = await tx.unit.findUnique({ where: { id_unit: input.idUnit }, select: { status_unit: true } });
    if (!unit) throw new ReservationError("Unit tidak ditemukan.", 404);
    if (input.guest) {
      const repeat = await tx.reservation.findUnique({ where: { id_user_kunci_idempotensi: {
        id_user: input.guest, kunci_idempotensi: input.key,
      } } });
      if (repeat) {
        if (repeat.source !== "EXTERNAL" || repeat.id_unit !== input.idUnit || +repeat.tgl_checkin !== +input.start ||
            +repeat.tgl_checkout !== +input.end || repeat.operational_note !== input.note) throw new ReservationError("Kunci formulir sudah pernah digunakan.");
        return;
      }
    } else {
      const existing = await tx.unitBlock.findUnique({ where: { id: input.key } });
      if (existing) {
        if (existing.id_unit !== input.idUnit || +existing.starts_on !== +input.start || +existing.ends_on !== +input.end ||
            existing.reason !== input.note || existing.created_by !== input.admin) throw new ReservationError("Kunci formulir sudah pernah digunakan.");
        return;
      }
    }
    const conflict = await tx.reservation.findFirst({ where: {
      id_unit: input.idUnit, ...activeReservationWhere(), tgl_checkin: { lt: input.end }, tgl_checkout: { gt: input.start },
    }, select: { id_reservasi: true } });
    if ((input.guest && unit.status_unit === "Perawatan") || conflict ||
        await scheduleHoldOverlap(tx, input.idUnit, input.start, input.end) ||
        await unitBlockOverlap(tx, input.idUnit, input.start, input.end)) throw new ReservationError("Unit sudah terisi atau diblokir pada rentang ini.");
    if (!input.guest) {
      await tx.unitBlock.create({ data: { id: input.key, id_unit: input.idUnit, starts_on: input.start, ends_on: input.end,
        reason: input.note, created_by: input.admin } });
      return;
    }
    const guest = await tx.user.findFirst({ where: { id_user: input.guest, role: "tamu" }, select: { id_user: true } });
    if (!guest) throw new ReservationError("Pilih akun tamu yang terdaftar.");
    await tx.reservation.create({ data: { id_reservasi: await nextReservationId(tx), id_unit: input.idUnit, id_user: guest.id_user,
      tgl_checkin: input.start, tgl_checkout: input.end, total_tagihan: 0, operational_note: input.note,
      status_pesanan: "Selesai", source: "EXTERNAL", kunci_idempotensi: input.key } });
  });
}

export async function releaseUnitBlock(id: string, admin: string) {
  await prisma.$transaction(async tx => {
    const block = await tx.unitBlock.findUnique({ where: { id } });
    if (!block) throw new ReservationError("Blok tidak ditemukan.", 404);
    await lockUnit(tx, block.id_unit);
    await tx.unitBlock.updateMany({ where: { id, released_at: null }, data: { released_at: new Date(), released_by: admin } });
  });
}

export async function recordStay(id: string, admin: string, step: "in" | "out") {
  await prisma.$transaction(async (tx: Prisma.TransactionClient) => {
    const anchor = await tx.reservation.findUnique({ where: { id_reservasi: id }, select: { id_unit: true } });
    if (!anchor) throw new ReservationError("Reservasi tidak ditemukan.", 404);
    await lockUnit(tx, anchor.id_unit);
    const current = await tx.reservation.findUniqueOrThrow({ where: { id_reservasi: id }, include: { payment: true } });
    if (current.status_pesanan !== "Selesai") throw new ReservationError("Reservasi belum terkonfirmasi.");
    const now = new Date();
    if (step === "in") {
      if (current.checkin_actual) return;
      const day = parseDateOnly(new Date(+now + 7 * 3600000).toISOString().slice(0, 10))!;
      if (day < current.tgl_checkin || day >= current.tgl_checkout) throw new ReservationError("Check-in hanya dapat dicatat pada masa reservasi.");
      if (current.source === "APP" && current.payment?.needs_review) throw new ReservationError("Periksa pembayaran sebelum mencatat check-in.");
      const reason = "Tamu sudah check-in.";
      await tx.cancellationRequest.updateMany({ where: { id_reservasi: id, status: "PENDING" },
        data: { status: "REJECTED", decided_by: admin, decided_at: now, decision_reason: reason } });
      await tx.scheduleChange.updateMany({ where: { id_reservasi: id, status: { in: ACTIVE_SCHEDULE_STATES } },
        data: { status: "REJECTED", decided_by: admin, decided_at: now, decision_reason: reason, checkout_url: null } });
      await tx.reservation.update({ where: { id_reservasi: id }, data: { checkin_actual: now, checkin_by: admin } });
    } else {
      if (current.checkout_actual) return;
      if (!current.checkin_actual) throw new ReservationError("Catat check-in terlebih dahulu.");
      await tx.reservation.update({ where: { id_reservasi: id }, data: { checkout_actual: now, checkout_by: admin } });
      await issueCoupons(tx, current.id_user);
    }
  });
}
