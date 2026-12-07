import { z } from "zod";
import { requireMobileUser } from "@/lib/mobile/auth";
import { jsonError, jsonOk } from "@/lib/mobile/api-response";
import { formatReservasiMobile, validasiInputTanggalReservasi } from "@/lib/mobile/reservations";
import { allocateReservation, ReservationError, PriceChangedError } from "@/lib/reservation-service";
import { PricingError } from "@/lib/pricing";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const schema = z.object({ id_unit: z.string().trim().min(1).max(10), tgl_checkin: z.string(), tgl_checkout: z.string(), quote_token: z.string().regex(/^[a-f0-9]{64}$/).optional(), coupon_id: z.uuid().optional() });
export async function POST(request: Request) {
  const auth = await requireMobileUser(request);
  if (!auth.ok) return auth.response;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError("Data reservasi tidak valid");
  const key = request.headers.get("Idempotency-Key") ?? undefined;
  if (key && !/^[A-Za-z0-9_-]{16,80}$/.test(key)) return jsonError("Kunci pengiriman tidak valid");
  const date = validasiInputTanggalReservasi(parsed.data);
  if (!date.ok) return jsonError(date.message);
  try {
    const reservation = await allocateReservation({ id_user: auth.user.id_user, id_unit: parsed.data.id_unit, checkin: date.checkin, checkout: date.checkout, key, quoteToken: parsed.data.quote_token, couponId: parsed.data.coupon_id });
    return jsonOk(formatReservasiMobile(reservation), { status: 201 });
  } catch (error) {
    if (error instanceof PriceChangedError) return Response.json({ ok: false, code: error.code, message: error.message, data: error.quote }, { status: 409 });
    if (error instanceof PricingError) return jsonError(error.message, 400);
    return error instanceof ReservationError ? jsonError(error.message, error.status) : jsonError("Gagal membuat reservasi", 500);
  }
}
