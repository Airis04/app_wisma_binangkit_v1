"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { currentAdminId } from "@/lib/admin-access";
import { decideSchedule, recordScheduleCredit } from "@/lib/schedule-service";
import { schedulePayment } from "@/lib/schedule-payment";
import { ReservationError } from "@/lib/reservation-service";
import { PaymentError } from "@/lib/midtrans";
import { PricingError } from "@/lib/pricing";

const schema = z.discriminatedUnion("action", [
  z.object({ id: z.uuid(), action: z.enum(["approve", "reject"]), reason: z.string().trim().min(3).max(500) }),
  z.object({ id: z.uuid(), action: z.literal("check"), reservation: z.string().regex(/^RES-\d{6}$/) }),
  z.object({ id: z.uuid(), action: z.literal("credit"), reference: z.string().trim().min(3).max(120), transferred: z.literal(true) }),
]);

export async function reviewScheduleChange(input: unknown) {
  const admin = await currentAdminId();
  if (!admin) return { ok: false, message: "Masuk sebagai admin." };
  const result = schema.safeParse(input);
  if (!result.success) return { ok: false, message: "Periksa isian pengajuan." };
  const data = result.data;
  try {
    if (data.action === "check") await schedulePayment(data.reservation, data.id, null, "check");
    else if (data.action === "credit") await recordScheduleCredit(data.id, admin, data.reference);
    else await decideSchedule(data.id, admin, data.action === "approve", data.reason);
  } catch (error) {
    const known = error instanceof ReservationError || error instanceof PaymentError || error instanceof PricingError;
    return { ok: false, message: known ? error.message : "Perubahan belum tersimpan. Periksa status dan coba lagi." };
  }
  for (const path of ["/pemesanan", "/pemesanan/perubahan-jadwal", "/dasbor", "/pembayaran/transaksi"]) revalidatePath(path);
  return { ok: true, message: data.action === "check" ? "Pemeriksaan selesai. Lihat status terbaru." : "Keputusan tersimpan." };
}
