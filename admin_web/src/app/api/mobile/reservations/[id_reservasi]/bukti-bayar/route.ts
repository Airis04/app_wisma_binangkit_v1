import { auth as adminAuth } from "@/auth";
import prisma from "@/lib/prisma";
import { readBearerToken, requireMobileUser } from "@/lib/mobile/auth";
import { jsonError, jsonOk } from "@/lib/mobile/api-response";
import { formatReservasiMobile } from "@/lib/mobile/reservations";
import { saveProof, readProof, removeProof } from "@/lib/private-storage";
import { lockUnit, expireHolds, reservationInclude } from "@/lib/reservation-service";
import { claimManualPayment } from "@/lib/payment-ledger";
import { PaymentError } from "@/lib/midtrans";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id_reservasi: string }> };
const privateHeaders = { "Cache-Control": "private, no-store, max-age=0", Vary: "Cookie, Authorization", "X-Content-Type-Options": "nosniff" };

export async function GET(request: Request, context: Context) {
  let userId: string | undefined;
  let isAdmin = false;
  if (readBearerToken(request)) {
    const user = await requireMobileUser(request);
    if (!user.ok) return user.response;
    userId = user.user.id_user;
  } else {
    const session = await adminAuth();
    if (session?.user.role === "admin") {
      const user = await prisma.user.findUnique({ where: { id_user: session.user.id_user }, select: { role: true } });
      isAdmin = user?.role === "admin";
    }
    if (!isAdmin) return jsonError("Silakan masuk untuk melihat bukti pembayaran", 401);
  }
  const { id_reservasi } = await context.params;
  const reservation = await prisma.reservation.findUnique({ where: { id_reservasi } });
  if (!reservation?.bukti_bayar || (!isAdmin && reservation.id_user !== userId)) return new Response("Not found", { status: 404, headers: privateHeaders });
  try {
    return new Response(new Uint8Array(await readProof(reservation.bukti_bayar)), { headers: { ...privateHeaders, "Content-Type": "image/webp", "Content-Disposition": "inline; filename=\"bukti-pembayaran.webp\"" } });
  } catch { return new Response("Not found", { status: 404, headers: privateHeaders }); }
}

export async function POST(request: Request, context: Context) {
  const user = await requireMobileUser(request);
  if (!user.ok) return user.response;
  const { id_reservasi } = await context.params;
  const initial = await prisma.reservation.findUnique({ where: { id_reservasi } });
  if (!initial || initial.id_user !== user.user.id_user) return jsonError("Reservasi tidak ditemukan", 404);
  let key: string | undefined;
  try {
    const form = await request.formData();
    const file = form.get("bukti_bayar");
    if (!(file instanceof File)) return jsonError("Bukti pembayaran wajib dipilih");
    key = await saveProof(file, id_reservasi);
  } catch (error) { return jsonError(error instanceof Error ? error.message : "Upload bukti gagal"); }
  try {
    const result = await prisma.$transaction(async (tx) => {
      await lockUnit(tx, initial.id_unit);
      await expireHolds(tx, initial.id_unit);
      const current = await tx.reservation.findUnique({ where: { id_reservasi }, include: reservationInclude });
      if (!current || current.id_user !== user.user.id_user) return null;
      if (current.bukti_bayar && ["Menunggu Konfirmasi", "Selesai"].includes(current.status_pesanan)) return { reservation: current, saved: false };
      if (current.status_pesanan !== "Menunggu Pembayaran") return null;
      await claimManualPayment(tx, current, "MANUAL_REVIEW");
      const reservation = await tx.reservation.update({ where: { id_reservasi }, data: { bukti_bayar: key!, status_pesanan: "Menunggu Konfirmasi", batas_pembayaran: null }, include: reservationInclude });
      return { reservation, saved: true };
    });
    if (!result || !result.saved) await removeProof(key);
    if (!result) return jsonError("Pesanan sudah berakhir atau batas pembayaran telah lewat", 409);
    if (result.saved) await removeProof(initial.bukti_bayar);
    return jsonOk(formatReservasiMobile(result.reservation));
  } catch (error) {
    await removeProof(key);
    if (error instanceof PaymentError) return jsonError(error.message, error.status);
    return jsonError("Upload belum tersimpan. Silakan lanjutkan pesanan yang sama.", 500);
  }
}
