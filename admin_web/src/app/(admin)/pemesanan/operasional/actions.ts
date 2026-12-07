"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { currentAdminId } from "@/lib/admin-access";
import type { StageResult } from "@/components/stage-form";
import { createCalendarEntry, recordStay, releaseUnitBlock } from "@/lib/stay-operations";
import { validasiInputTanggalReservasi } from "@/lib/reservation-dates";
import { ReservationError } from "@/lib/reservation-service";

export async function calendarAction(_old: StageResult, form: FormData): Promise<StageResult> {
  const admin = await currentAdminId();
  if (!admin) return { ok: false, message: "Masuk sebagai admin." };
  try {
    const action = form.get("operation");
    if (action === "in" || action === "out") {
      await recordStay(z.string().regex(/^RES-\d{6}$/).parse(form.get("id")), admin, action);
    } else if (action === "release") {
      await releaseUnitBlock(z.uuid().parse(form.get("id")), admin);
    } else if (action === "block" || action === "external") {
      const input = z.object({ unit: z.string().trim().min(1).max(10), note: z.string().trim().min(3).max(500),
        key: z.uuid(), tgl_checkin: z.string(), tgl_checkout: z.string() }).parse(Object.fromEntries(form));
      const dates = validasiInputTanggalReservasi(input);
      if (!dates.ok) throw new ReservationError(dates.message, 400);
      const guest = action === "external" ? z.string().trim().min(1).max(10).parse(form.get("guest")) : undefined;
      await createCalendarEntry({ admin, idUnit: input.unit, start: dates.checkin, end: dates.checkout, note: input.note, key: input.key, guest });
    } else return { ok: false, message: "Tindakan tidak dikenali." };
    revalidatePath("/pemesanan");
    revalidatePath("/pemesanan/operasional");
    revalidatePath("/dasbor");
    return { ok: true, message: "Catatan operasional tersimpan." };
  } catch (error) {
    return { ok: false, message: error instanceof ReservationError ? error.message : "Periksa isian dan kondisi reservasi, lalu coba lagi." };
  }
}
