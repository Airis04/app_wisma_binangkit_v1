"use server";

import { revalidatePath } from "next/cache";
import { currentAdminId } from "@/lib/admin-access";
import { markNoticeRead } from "@/lib/notices";

export async function readAdminNotice(form: FormData) {
  const admin = await currentAdminId();
  const id = form.get("id");
  if (!admin || typeof id !== "string" || !/^\d{1,18}$/.test(id)) return;
  await markNoticeRead(admin, BigInt(id));
  revalidatePath("/notifikasi");
}
