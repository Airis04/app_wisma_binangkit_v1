"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import prisma from "@/lib/prisma";
import { currentAdminId } from "@/lib/admin-access";
import { MAX_LOYALTY_RULES, loyaltySettings, policySchemas, type PolicyKind } from "@/lib/stage2-policies";
import type { StageResult } from "@/components/stage-form";

type LoyaltyRule = { stays: number; percent: number; validDays: number };
async function currentLoyalty() {
  const last = await prisma.policyRevision.findFirst({ where: { kind: "LOYALTY" }, orderBy: { id: "desc" } });
  const parsed = last ? loyaltySettings.safeParse(last.settings) : null;
  return parsed?.success ? parsed.data : null;
}
// Satu simpan = tambah/perbarui satu aturan (kunci: jumlah masa inap); aturan lain yang sudah tersimpan tetap berlaku.
async function mergedLoyaltyRules(rule: LoyaltyRule, kind: PolicyKind): Promise<LoyaltyRule[]> {
  if (kind !== "LOYALTY") return [];
  const others = (await currentLoyalty())?.rules.filter(existing => existing.stays !== rule.stays) ?? [];
  return [...others, rule].sort((a, b) => a.stays - b.stays);
}

export async function removeLoyaltyRule(form: FormData): Promise<void> {
  const admin = await currentAdminId();
  const stays = Number(form.get("stays"));
  const current = await currentLoyalty();
  if (!admin || !current || !Number.isInteger(stays)) return;
  const rules = current.rules.filter(rule => rule.stays !== stays);
  if (rules.length === 0 || rules.length === current.rules.length) return; // aturan terakhir tidak dihapus; nonaktifkan lewat kotak aktivasi
  await prisma.policyRevision.create({ data: { kind: "LOYALTY", settings: { enabled: current.enabled, rules }, admin_id: admin,
    reason: `Aturan ${stays} masa inap dihapus` } });
  revalidatePath("/kebijakan");
}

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
    LOYALTY: { enabled, rules: await mergedLoyaltyRules({ stays: number("stays"), percent: number("percent"), validDays: number("validDays") }, kind) },
  };
  const settings = policySchemas[kind].safeParse(fields[kind]);
  const reason = z.string().trim().min(3).max(500).safeParse(form.get("reason"));
  if (kind === "LOYALTY" && fields.LOYALTY.rules.length > MAX_LOYALTY_RULES) return { ok: false, message: `Maksimal ${MAX_LOYALTY_RULES} aturan kupon. Hapus salah satu aturan terlebih dahulu.` };
  if (!settings.success || !reason.success) return { ok: false, message: "Isi semua parameter kebijakan dan alasan keputusan." };
  await prisma.policyRevision.create({ data: { kind, settings: settings.data, admin_id: admin, reason: reason.data } });
  revalidatePath("/kebijakan");
  return { ok: true, message: enabled ? "Kebijakan aktif tersimpan." : "Kebijakan disimpan dalam keadaan nonaktif." };
}
