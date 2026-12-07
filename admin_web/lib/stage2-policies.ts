import type { Prisma } from "@prisma/client";
import { z } from "zod";

const wibClock = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
const hours = z.number().int().min(0).max(720);
const percent = z.number().int().min(0).max(100);
export const cancellationSettings = z.object({
  enabled: z.boolean(), checkInWib: wibClock, windowHours: hours.min(1),
  shortPercent: percent, earlyPercent: percent.nullable().default(null),
});
export const scheduleSettings = z.object({
  enabled: z.boolean(), checkInWib: wibClock, minHours: hours, maxChanges: z.number().int().min(1).max(10),
  lowerPrice: z.enum(["REVIEW", "REFUND_DIFFERENCE"]),
});
export const loyaltySettings = z.object({
  enabled: z.boolean(), stays: z.number().int().min(1).max(100),
  percent: z.union([z.literal(5), z.literal(10), z.literal(15), z.literal(20)]),
  validDays: z.number().int().min(1).max(365),
});
export const policySchemas = { CANCELLATION: cancellationSettings, SCHEDULE: scheduleSettings, LOYALTY: loyaltySettings };
export type PolicyKind = keyof typeof policySchemas;
export async function lastPolicy(db: Prisma.TransactionClient, kind: PolicyKind) {
  return db.policyRevision.findFirst({ where: { kind }, orderBy: { id: "desc" } });
}

export async function schedulePolicy(db: Prisma.TransactionClient) {
  const revision = await lastPolicy(db, "SCHEDULE");
  if (revision) {
    const result = scheduleSettings.safeParse(revision.settings);
    return result.success && result.data.enabled ? result.data : null;
  }
  const checkInWib = process.env.RESERVATION_SCHEDULE_CHECKIN_WIB;
  if (process.env.NODE_ENV === "development" && process.env.RESERVATION_SCHEDULE_ENABLED === "true" &&
      wibClock.safeParse(checkInWib).success) {
    return { enabled: true, checkInWib: checkInWib!, minHours: 0, maxChanges: 1, lowerPrice: "REVIEW" as const };
  }
  return null;
}

export async function loyaltyPolicy(db: Prisma.TransactionClient) {
  const revision = await lastPolicy(db, "LOYALTY");
  if (!revision) return null;
  const settings = loyaltySettings.parse(revision.settings);
  return settings.enabled ? settings : null;
}
