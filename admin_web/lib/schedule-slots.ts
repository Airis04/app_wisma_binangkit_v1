import type { Prisma } from "@prisma/client";

export const ACTIVE_SCHEDULE_STATES = ["PENDING", "REQUOTE", "AWAITING_PAYMENT"];
export const SCHEDULE_CONFLICT = "Tanggal baru tidak tersedia. Pesanan Anda tetap pada jadwal semula.";

export function activeScheduleHold(now = new Date()): Prisma.ScheduleChangeWhereInput {
  return { status: "AWAITING_PAYMENT", deadline: { gt: now } };
}

export async function scheduleHoldOverlap(db: Prisma.TransactionClient, unit: string, checkin: Date, checkout: Date, exceptReservation?: string) {
  return db.scheduleChange.findFirst({
    where: {
      ...activeScheduleHold(), reservation: { id_unit: unit, status_pesanan: "Selesai" },
      ...(exceptReservation ? { id_reservasi: { not: exceptReservation } } : {}),
      new_checkin: { lt: checkout }, new_checkout: { gt: checkin },
    }, select: { id: true },
  });
}

// Dipanggil dengan lock unit. Query ketersediaan langsung mengabaikan hold lewat.
export async function expireScheduleHold(tx: Prisma.TransactionClient, id: string) {
  await tx.scheduleChange.updateMany({
    where: { id_reservasi: id, status: "AWAITING_PAYMENT", deadline: { lte: new Date() } },
    data: { status: "EXPIRED" },
  });
}

export async function hasActiveSchedule(tx: Prisma.TransactionClient, id: string) {
  await expireScheduleHold(tx, id);
  return tx.scheduleChange.findFirst({
    where: { id_reservasi: id, status: { in: ACTIVE_SCHEDULE_STATES } }, select: { id: true },
  });
}
