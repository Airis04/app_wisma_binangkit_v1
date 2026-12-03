"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { isCurrentAdmin } from "@/lib/admin-access";
import { reconcilePayment } from "@/lib/payment-service";
export async function periksaPembayaran(form: FormData) {
  if (!await isCurrentAdmin()) redirect("/login");
  const id = String(form.get("id_reservasi") ?? "");
  if (!/^RES-\d{6}$/.test(id)) redirect("/pembayaran/transaksi");
  let result = "diperiksa";
  try { await reconcilePayment(id); } catch { result = "belum-terhubung"; }
  revalidatePath("/pembayaran/transaksi"); revalidatePath("/dasbor"); revalidatePath("/keuangan"); revalidatePath("/pemesanan");
  redirect(`/pembayaran/transaksi?hasil=${result}`);
}
