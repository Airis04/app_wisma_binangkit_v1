import { z } from "zod";
import { randomUUID } from "node:crypto";
import { requireMobileUser } from "@/lib/mobile/auth";
import { paymentResponse, paymentApiError } from "@/lib/mobile/payments";
import { chooseManualPayment, startMidtransPayment } from "@/lib/payment-service";
import { PaymentError, paymentTrace } from "@/lib/midtrans";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function POST(request: Request, context: { params: Promise<{ id_reservasi: string }> }) {
  const user = await requireMobileUser(request);
  if (!user.ok) return user.response;
  const traceId = randomUUID();
  paymentTrace(traceId, "api_received");
  try {
    let input: unknown;
    try { input = await request.json(); } catch { throw new PaymentError("JSON pembayaran tidak valid", 400, "INVALID_CHANNEL"); }
    const body = z.object({ channel: z.enum(["MANUAL", "MIDTRANS"]) }).safeParse(input);
    if (!body.success) throw new PaymentError("Pilih jalur pembayaran yang tersedia", 400, "INVALID_CHANNEL");
    const { id_reservasi: id } = await context.params;
    if (!/^RES-\d{6}$/.test(id)) throw new PaymentError("Reservasi tidak ditemukan", 404, "NOT_FOUND");
    if (body.data.channel === "MANUAL") await chooseManualPayment(id, user.user.id_user);
    else await startMidtransPayment(id, user.user.id_user, traceId);
    return await paymentResponse(id, user.user.id_user, traceId);
  } catch (error) { return paymentApiError(error, traceId); }
}
