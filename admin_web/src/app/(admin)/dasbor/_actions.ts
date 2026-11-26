"use server";
import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import { decideReservation } from "@/lib/reservation-service";
async function decide(id: string, approve: boolean) {
  const session = await auth();
  if (session?.user.role !== "admin") throw new Error("Tidak diizinkan");
  const result = await decideReservation(id, approve);
  for (const route of ["/dasbor", "/pemesanan", "/unit"]) revalidatePath(route);
  return result;
}
export async function setujuiReservasi(id: string) { return decide(id, true); }
export async function tolakReservasi(id: string) { return decide(id, false); }
