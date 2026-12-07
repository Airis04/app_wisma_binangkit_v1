import { z } from "zod";
import { CancellationEstimateChangedError, getGuestCancellation, submitCancellation } from "@/lib/cancellation-service";
import { jsonOk } from "@/lib/mobile/api-response";
import { requireMobileUser } from "@/lib/mobile/auth";
import { ReservationError } from "@/lib/reservation-service";
import { refundDestinationSchema } from "@/lib/refund-destination";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store", Vary: "Authorization" };
const input = z.object({
  reason: z.string().trim().min(3).max(500),
  expected_refund: z.number().int().min(0).max(2147483647).optional(),
  refund_destination: refundDestinationSchema.optional(),
}).strict();
const validId = /^RES-\d{6}$/;
const validKey = /^[A-Za-z0-9_-]{16,80}$/;
type Context = { params: Promise<{ id_reservasi: string }> };

function errorResponse(error: unknown) {
  if (error instanceof CancellationEstimateChangedError) {
    return Response.json({ ok: false, code: "CANCELLATION_ESTIMATE_CHANGED", message: error.message, data: error.current },
      { status: error.status, headers });
  }
  const expected = error instanceof ReservationError;
  return Response.json({ ok: false, message: expected ? error.message : "Pengajuan belum dapat diproses. Coba lagi." },
    { status: expected ? error.status : 500, headers });
}

export async function GET(request: Request, context: Context) {
  const auth = await requireMobileUser(request);
  if (!auth.ok) return auth.response;
  const { id_reservasi: id } = await context.params;
  if (!validId.test(id)) return errorResponse(new ReservationError("Reservasi tidak ditemukan.", 404));
  try {
    return jsonOk(await getGuestCancellation(id, auth.user.id_user), { headers });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: Request, context: Context) {
  const auth = await requireMobileUser(request);
  if (!auth.ok) return auth.response;
  const { id_reservasi: id } = await context.params;
  if (!validId.test(id)) return errorResponse(new ReservationError("Reservasi tidak ditemukan.", 404));
  const key = request.headers.get("Idempotency-Key");
  const body = input.safeParse(await request.json().catch(() => null));
  if (!key || !validKey.test(key)) {
    return errorResponse(new ReservationError("Buka ulang formulir lalu kirim pengajuan.", 400));
  }
  if (!body.success) {
    const invalidDestination = body.error.issues.some(issue => issue.path[0] === "refund_destination");
    return errorResponse(new ReservationError(invalidDestination
      ? "Periksa nama bank, nama pemilik, dan nomor rekening 6–24 digit."
      : "Isi alasan 3–500 karakter dan periksa data pengajuan.", 400));
  }
  try {
    const { created, ...data } = await submitCancellation(id, auth.user.id_user, key, body.data);
    return jsonOk(data, { status: created ? 201 : 200, headers });
  } catch (error) {
    return errorResponse(error);
  }
}
