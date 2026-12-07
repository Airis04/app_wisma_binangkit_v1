import prisma from "@/lib/prisma";
import { jsonError, jsonOk } from "@/lib/mobile/api-response";
import { requireMobileUser } from "@/lib/mobile/auth";
import { formatReservasiMobile } from "@/lib/mobile/reservations";
import { expireHolds, reservationInclude } from "@/lib/reservation-service";
import { reconcilePayment } from "@/lib/payment-service";
import { guestCancellationView } from "@/lib/cancellation-service";
import { appliedScheduleFunding } from "@/lib/refund-policy";
import { scheduleView } from "@/lib/schedule-service";
import { schedulePayment } from "@/lib/schedule-payment";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ id_reservasi: string }> }
) {
  const auth = await requireMobileUser(request);
  if (!auth.ok) return auth.response;

  const { id_reservasi } = await context.params;
  if (id_reservasi.length > 10) {
    return jsonError("ID reservasi tidak valid");
  }

  try {
    await expireHolds(prisma);
    const include = { ...reservationInclude, schedule_changes: appliedScheduleFunding };
    let reservasi = await prisma.reservation.findUnique({
      where: { id_reservasi },
      include,
    });

    if (!reservasi || reservasi.id_user !== auth.user.id_user) {
      return jsonError("Reservasi tidak ditemukan", 404);
    }

    if (reservasi.payment?.channel === "MIDTRANS") {
      try { await reconcilePayment(id_reservasi); } catch { /* Data sebelumnya tetap; error diagnostik tersimpan tanpa credential. */ }
      reservasi = await prisma.reservation.findUniqueOrThrow({ where: { id_reservasi }, include });
    }
    let schedule = await scheduleView(id_reservasi, auth.user.id_user);
    if (schedule?.request?.checkout_url) {
      try {
        await schedulePayment(id_reservasi, schedule.request.id, auth.user.id_user, "check");
        schedule = await scheduleView(id_reservasi, auth.user.id_user);
        reservasi = await prisma.reservation.findUniqueOrThrow({ where: { id_reservasi }, include });
      } catch { /* Pemeriksaan manual dan webhook masih tersedia. */ }
    }
    const cancellation = await guestCancellationView(reservasi).catch(() => {
      console.error("Gagal mengambil data pembatalan untuk detail reservasi.");
      return { eligible: false, enabled: false, reason_code: "LOAD_FAILED",
        reason: "Informasi pembatalan belum dapat dimuat. Coba muat ulang." };
    });
    return jsonOk({ ...formatReservasiMobile(reservasi, true), cancellation, schedule },
      { headers: { "Cache-Control": "private, no-store", Vary: "Authorization" } });
  } catch (err) {
    console.error("Gagal mengambil detail reservasi:", err);
    return jsonError("Gagal mengambil detail reservasi", 500);
  }
}
