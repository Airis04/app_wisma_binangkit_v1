"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { currentAdminId } from "@/lib/admin-access";
import { decideCancellation, recordRefund } from "@/lib/cancellation-service";
import { ReservationError } from "@/lib/reservation-service";

const reason = z.string().trim().min(3).max(500);
const actionSchema = z.discriminatedUnion("action", [
  z.object({ id: z.uuid(), action: z.enum(["approve", "reject"]), reason }),
  z.object({ id: z.uuid(), action: z.literal("failed"), reason }),
  z.object({ id: z.uuid(), action: z.literal("complete"), reference: z.string().trim().min(3).max(120), transferred: z.literal(true) }),
]);

export async function updateCancellation(input: unknown) {
  const admin = await currentAdminId();
  if (!admin) return { ok: false, message: "Masuk sebagai admin untuk memproses pengajuan." };
  const parsed = actionSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Lengkapi alasan atau referensi dan konfirmasi transfer." };
  const data = parsed.data;
  try {
    if (data.action === "complete") await recordRefund(data.id, admin, { reference: data.reference });
    else if (data.action === "failed") await recordRefund(data.id, admin, { failure: data.reason });
    else await decideCancellation(data.id, admin, data.action === "approve", data.reason);
  } catch (error) {
    if (error instanceof ReservationError) return { ok: false, message: error.message };
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return { ok: false, message: "Catatan atau referensi tersebut sudah dipakai." };
    }
    return { ok: false, message: "Perubahan belum dapat disimpan. Periksa status dan coba lagi." };
  }
  for (const path of ["/pembayaran/pembatalan", "/pembayaran/transaksi", "/dasbor", "/pemesanan", "/keuangan"]) {
    revalidatePath(path);
  }
  return { ok: true, message: "Perubahan tersimpan." };
}
