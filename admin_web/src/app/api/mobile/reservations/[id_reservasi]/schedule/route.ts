import { z } from "zod";
import { requireMobileUser } from "@/lib/mobile/auth";
import { jsonOk } from "@/lib/mobile/api-response";
import { PricingError } from "@/lib/pricing";
import { PaymentError } from "@/lib/midtrans";
import { validasiInputTanggalReservasi } from "@/lib/reservation-dates";
import { ReservationError } from "@/lib/reservation-service";
import { quoteSchedule, requestSchedule, scheduleView } from "@/lib/schedule-service";
import { schedulePayment } from "@/lib/schedule-payment";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store", Vary: "Authorization" };
const dates = { tgl_checkin: z.string().max(10), tgl_checkout: z.string().max(10) };
const confirm = { ...dates, token: z.string().regex(/^[a-f0-9]{64}$/) };
const schema = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("quote"), ...dates }),
  z.strictObject({ action: z.literal("submit"), ...confirm }),
  z.strictObject({ action: z.literal("confirm"), id: z.uuid(), ...confirm }),
  z.strictObject({ action: z.enum(["open", "check"]), id: z.uuid() }),
]);
type Context = { params: Promise<{ id_reservasi: string }> };

function failure(error: unknown) {
  if (error instanceof ReservationError || error instanceof PaymentError) {
    return Response.json({ ok: false, message: error.message }, { status: error.status, headers });
  }
  if (error instanceof PricingError) return Response.json({ ok: false, message: error.message }, { status: 400, headers });
  return Response.json({ ok: false, message: "Perubahan jadwal belum dapat diproses. Coba lagi." }, { status: 500, headers });
}

export async function POST(request: Request, context: Context) {
  const auth = await requireMobileUser(request);
  if (!auth.ok) return auth.response;
  const { id_reservasi: id } = await context.params;
  const owner = auth.user.id_user;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return failure(new ReservationError("Data perubahan jadwal tidak valid.", 400));
  const input = parsed.data;
  try {
    if (!("tgl_checkin" in input)) {
      await schedulePayment(id, input.id, owner, input.action);
    } else {
      const dates = validasiInputTanggalReservasi(input);
      if (!dates.ok) throw new ReservationError(dates.message, 400);
      if (input.action === "quote") return jsonOk({ quote: await quoteSchedule(id, owner, dates) }, { headers });
      const key = input.action === "confirm" ? input.id : request.headers.get("Idempotency-Key") ?? "";
      if (!/^[A-Za-z0-9_-]{16,80}$/.test(key)) throw new ReservationError("Kunci pengajuan tidak valid.", 400);
      const quote = await requestSchedule(id, owner, dates, input.token, key, input.action === "confirm" ? input.id : undefined);
      if (quote) return jsonOk({ price_changed: true, quote }, { headers });
    }
    return jsonOk(await scheduleView(id, owner), { headers });
  } catch (error) {
    return failure(error);
  }
}
