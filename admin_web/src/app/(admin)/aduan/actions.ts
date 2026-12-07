"use server";

import { randomUUID } from "node:crypto";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { currentAdminId } from "@/lib/admin-access";
import { updateTicket } from "@/lib/complaints";
import { ReservationError } from "@/lib/reservation-service";
import type { StageResult } from "@/components/stage-form";

const schema = z.object({ id: z.uuid(), key: z.uuid(),
  text: z.string().trim().max(2000), resolution: z.string().trim().max(500),
  status: z.enum(["", "OPEN", "IN_PROGRESS", "RESOLVED"]),
});
export async function ticketAction(_old: StageResult, form: FormData): Promise<StageResult & { nextKey?: string }> {
  const admin = await currentAdminId();
  if (!admin) return { ok: false, message: "Masuk sebagai admin." };
  const parsed = schema.safeParse(Object.fromEntries(form));
  if (!parsed.success || (!parsed.data.text && !parsed.data.status)) return { ok: false, message: "Isi balasan atau pilih status." };
  try {
    const { id, key, text, status, resolution } = parsed.data;
    await updateTicket({ id, admin, key, text: text || undefined, status: status || undefined, resolution });
    revalidatePath("/aduan");
    return { ok: true, message: text ? "Balasan terkirim." : "Status aduan diperbarui.", nextKey: randomUUID() };
  } catch (error) {
    return { ok: false, message: error instanceof ReservationError ? error.message : "Aduan belum dapat diperbarui." };
  }
}
