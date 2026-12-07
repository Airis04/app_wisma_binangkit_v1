import prisma from "@/lib/prisma";
import { jsonError, jsonOk } from "@/lib/mobile/api-response";
import { requireMobileUser } from "@/lib/mobile/auth";
import { formatReservasiMobile } from "@/lib/mobile/reservations";
import { expireHolds } from "@/lib/reservation-service";
import { cancellationLabel } from "@/lib/cancellation-service";
import { scheduleLabel, scheduleLatest, scheduleStatus } from "@/lib/schedule-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireMobileUser(request);
  if (!auth.ok) return auth.response;

  try {
    await expireHolds(prisma);
    const reservations = await prisma.reservation.findMany({
      where: { id_user: auth.user.id_user },
      orderBy: { created_at: "desc" },
      include: {
        payment: true,
        schedule_changes: { ...scheduleLatest, select: { status: true, deadline: true, review_reason: true, credit_amount: true, credit_completed_at: true } },
        cancellations: {
          take: 1, orderBy: [{ created_at: "desc" }, { id_request: "desc" }],
          select: { status: true, refund: { select: { status: true } } },
        },
        unit: {
          select: {
            id_unit: true,
            nama_unit: true,
            kategori: true,
            harga_per_malam: true,
            kapasitas: true,
            foto_unit: true,
            status_unit: true,
          },
        },
      },
    });

    return jsonOk(reservations.map((r) => {
      const cancellation = r.cancellations[0];
      const schedule = r.schedule_changes[0];
      return {
        ...formatReservasiMobile(r),
        cancellation_label: cancellation ? cancellationLabel(cancellation) : null,
        cancellation_pending: cancellation?.status === "PENDING",
        schedule_label: schedule ? scheduleLabel(schedule) : null,
        schedule_status: schedule ? scheduleStatus(schedule) : null,
        schedule_deadline: schedule?.deadline?.toISOString() ?? null,
        schedule_needs_review: !!schedule?.review_reason,
      };
    }), { headers: { "Cache-Control": "private, no-store", Vary: "Authorization" } });
  } catch (err) {
    console.error("Gagal mengambil riwayat reservasi:", err);
    return jsonError("Gagal mengambil riwayat reservasi", 500);
  }
}
