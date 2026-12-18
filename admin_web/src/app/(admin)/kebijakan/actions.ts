"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import prisma from "@/lib/prisma";
import { currentAdminId } from "@/lib/admin-access";
import { MAX_LOYALTY_RULES, policySchemas, type PolicyKind } from "@/lib/stage2-policies";
import type { StageResult } from "@/components/stage-form";

export async function savePolicy(kind: PolicyKind, _state: StageResult, form: FormData): Promise<StageResult> {
  const admin = await currentAdminId();
  if (!admin) return { ok: false, message: "Masuk sebagai admin." };
  if (kind !== "CANCELLATION" && kind !== "SCHEDULE" && kind !== "LOYALTY") return { ok: false, message: "Kebijakan tidak dikenali." };
  const enabled = form.get("enabled") === "on";
  const earlyPercent = form.get("earlyPercent");
  const number = (name: string) => {
    const input = form.get(name);
    return typeof input === "string" && /^\d+$/.test(input) ? Number(input) : NaN;
  };
  const fields = {
    CANCELLATION: { enabled, checkInWib: form.get("checkInWib"), windowHours: number("windowHours"),
      shortPercent: number("shortPercent"), earlyPercent: earlyPercent == null || earlyPercent === "" ? null : number("earlyPercent") },
    SCHEDULE: { enabled, checkInWib: form.get("checkInWib"), minHours: number("minHours"), maxChanges: number("maxChanges"), lowerPrice: form.get("lowerPrice") },
    LOYALTY: { enabled, rules: Array.from({ length: MAX_LOYALTY_RULES }, (_, i) => i)
      .filter(i => String(form.get(`stays_${i}`) ?? "").trim() !== "") // baris kosong dilewati
      .map(i => ({ stays: number(`stays_${i}`), percent: number(`percent_${i}`), validDays: number(`validDays_${i}`) })) },
  };
  const settings = policySchemas[kind].safeParse(fields[kind]);
  const reason = z.string().trim().min(3).max(500).safeParse(form.get("reason"));
  if (!settings.success || !reason.success) return { ok: false, message: "Isi semua parameter kebijakan dan alasan keputusan." };
  await prisma.policyRevision.create({ data: { kind, settings: settings.data, admin_id: admin, reason: reason.data } });
  revalidatePath("/kebijakan");
  return { ok: true, message: enabled ? "Kebijakan aktif tersimpan." : "Kebijakan disimpan dalam keadaan nonaktif." };
}
