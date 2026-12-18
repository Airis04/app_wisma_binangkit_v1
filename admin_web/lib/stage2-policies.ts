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
export const loyaltyRule = z.object({
  stays: z.number().int().min(1).max(100),
  percent: z.union([z.literal(5), z.literal(10), z.literal(15), z.literal(20)]),
  validDays: z.number().int().min(1).max(365),
});
export const MAX_LOYALTY_RULES = 5;
// Format lama menyimpan satu aturan datar ({stays, percent, validDays}); dibaca sebagai daftar berisi satu aturan.
export const loyaltySettings = z.preprocess(raw => {
  if (raw && typeof raw === "object" && !("rules" in raw) && "stays" in raw) {
    const { enabled, stays, percent, validDays } = raw as Record<string, unknown>;
    return { enabled, rules: [{ stays, percent, validDays }] };
  }
  return raw;
}, z.object({
  enabled: z.boolean(),
  rules: z.array(loyaltyRule).min(1).max(MAX_LOYALTY_RULES)
    .refine(rules => new Set(rules.map(rule => rule.stays)).size === rules.length, "Jumlah masa inap tiap aturan harus berbeda"),
}));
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
