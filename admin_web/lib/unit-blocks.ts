import type { Prisma } from "@prisma/client";

export function unitBlockOverlap(db: Prisma.TransactionClient, unit: string, checkin: Date, checkout: Date) {
  return db.unitBlock.findFirst({
    where: { id_unit: unit, released_at: null, starts_on: { lt: checkout }, ends_on: { gt: checkin } },
    select: { id: true },
  });
}
