import prisma from "@/lib/prisma";
import { reservationInclude } from "@/lib/reservation-service";
import { PaymentError, paymentTrace } from "@/lib/midtrans";
import { formatReservasiMobile } from "./reservations";
import { jsonOk } from "./api-response";

export async function paymentResponse(id: string, userId: string, traceId?: string) {
  const reservation = await prisma.reservation.findUnique({ where: { id_reservasi: id }, include: reservationInclude });
  if (!reservation || reservation.id_user !== userId) throw new PaymentError("Reservasi tidak ditemukan", 404, "NOT_FOUND");
  const busy = reservation.payment && ["PREPARING", "UNKNOWN"].includes(reservation.payment.status) && !reservation.payment.checkout_url;
  const data = formatReservasiMobile(reservation, true);
  if (traceId) paymentTrace(traceId, "api_response", { checkout_available: !!data.pembayaran?.checkout_url });
  return jsonOk(data, { status: busy ? 202 : 200,
    headers: { "Cache-Control": "private, no-store", Vary: "Authorization", ...(traceId ? { "X-Payment-Trace-Id": traceId } : {}) } });
}
export function paymentApiError(error: unknown, traceId?: string) {
  if (error instanceof PaymentError) {
    const diagnostic = error.diagnostic;
    const correlation = diagnostic?.trace_id ?? traceId;
    if (correlation) paymentTrace(correlation, diagnostic?.stage ?? "api_error", { code: error.code, http: diagnostic?.provider_http_status });
    return Response.json({ ok: false, message: error.message, code: error.code,
      ...(correlation ? { trace_id: correlation } : {}),
      ...(diagnostic ? { stage: diagnostic.stage, provider_http_status: diagnostic.provider_http_status } : {}),
    }, { status: error.status, headers: { "Cache-Control": "no-store" } });
  }
  console.error("[payments] INTERNAL_ERROR");
  if (traceId) paymentTrace(traceId, "api_internal", { code: "INTERNAL_ERROR" });
  return Response.json({ ok: false, message: "Pembayaran belum dapat diproses. Periksa pesanan yang sama.", ...(traceId ? { trace_id: traceId } : {}) }, { status: 500, headers: { "Cache-Control": "no-store" } });
}
