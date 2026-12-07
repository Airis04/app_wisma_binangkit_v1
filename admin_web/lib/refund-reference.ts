import type { Prisma } from "@prisma/client";
import { ReservationError } from "./reservation-service";

export async function assertRefundReference(tx: Prisma.TransactionClient, reference: string, source: "cancellation" | "schedule") {
  const scope = `external-refund:${reference}`;
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${scope}))::text`;
  const used = source === "cancellation"
    ? await tx.scheduleChange.findUnique({ where: { credit_reference: reference }, select: { id: true } })
    : await tx.reservationRefund.findUnique({ where: { external_reference: reference }, select: { id_refund: true } });
  if (used) throw new ReservationError("Referensi pengembalian tersebut sudah dicatat pada transaksi lain.");
}
