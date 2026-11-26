"use server";

import { revalidatePath } from "next/cache";
import prisma from "@/lib/prisma";
import { isCurrentAdmin } from "@/lib/admin-access";
import { saveUnitRate, deleteUnitRate } from "@/lib/rate-service";
import { ReservationError } from "@/lib/reservation-service";
import { calculateUnitPrice, PricingError } from "@/lib/pricing";
import { validasiInputTanggalReservasi } from "@/lib/reservation-dates";

export async function saveRate(input: unknown) {
  if (!await isCurrentAdmin()) return { ok: false as const, message: "Tidak diizinkan" };
  try {
    const rule = await saveUnitRate(input);
    revalidatePath(`/unit/${rule.id_unit}/tarif`);
    return { ok: true as const, id_tarif: rule.id_tarif };
  } catch (error) {
    return { ok: false as const, message: error instanceof ReservationError ? error.message : "Gagal menyimpan tarif. Silakan coba lagi." };
  }
}

export async function deleteRate(idUnit: string, id: string) {
  if (!await isCurrentAdmin()) return { ok: false as const, message: "Tidak diizinkan" };
  try {
    await deleteUnitRate(idUnit, id);
    revalidatePath(`/unit/${idUnit}/tarif`);
    return { ok: true as const };
  } catch (error) {
    return { ok: false as const, message: error instanceof ReservationError ? error.message : "Gagal menghapus tarif. Silakan coba lagi." };
  }
}

export async function previewPrice(idUnit: string, checkin: string, checkout: string) {
  if (!await isCurrentAdmin()) return { ok: false as const, message: "Tidak diizinkan" };
  if (typeof idUnit !== "string" || !idUnit || idUnit.length > 10 || typeof checkin !== "string" || typeof checkout !== "string") return { ok: false as const, message: "Data tanggal tidak valid" };
  const dates = validasiInputTanggalReservasi({ tgl_checkin: checkin, tgl_checkout: checkout });
  if (!dates.ok) return dates;
  try {
    const unit = await prisma.unit.findUnique({ where: { id_unit: idUnit } });
    if (!unit) return { ok: false as const, message: "Unit tidak ditemukan" };
    const price = await calculateUnitPrice(prisma, unit, dates.checkin, dates.checkout);
    return { ok: true as const, price };
  } catch (error) {
    return { ok: false as const, message: error instanceof PricingError ? error.message : "Gagal menghitung harga. Silakan coba lagi." };
  }
}
