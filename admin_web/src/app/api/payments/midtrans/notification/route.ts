import prisma from "@/lib/prisma";
import { parseProviderStatus, verifySignature, PaymentError } from "@/lib/midtrans";
import { reconcilePayment } from "@/lib/payment-service";
import { schedulePayment } from "@/lib/schedule-payment";
import { paymentApiError } from "@/lib/mobile/payments";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function POST(request: Request) {
  try {
    if (!request.headers.get("content-type")?.toLowerCase().includes("application/json")) throw new PaymentError("JSON diperlukan", 415, "INVALID_NOTIFICATION");
    const reader = request.body?.getReader();
    if (!reader) throw new PaymentError("Notifikasi kosong", 400, "INVALID_NOTIFICATION");
    let bytes = 0;
    const chunks: Uint8Array[] = [];
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.length;
      if (bytes > 16_384) { await reader.cancel(); throw new PaymentError("Notifikasi terlalu besar", 413, "INVALID_NOTIFICATION"); }
      chunks.push(value);
    }
    let body: unknown;
    try { body = JSON.parse(Buffer.concat(chunks).toString("utf8")); }
    catch { throw new PaymentError("Notifikasi tidak valid", 400, "INVALID_NOTIFICATION"); }
    const notification = parseProviderStatus(body);
    if (!verifySignature(notification)) throw new PaymentError("Signature tidak valid", 401, "INVALID_SIGNATURE");
    const payment = await prisma.paymentAttempt.findUnique({ where: { provider_order_id: notification.order_id } });
    // Signature tidak mengikat seluruh atribut status; GET Status terautentikasi
    // menjadi sumber status kanonik. Panggilan jaringan selalu di luar transaksi.
    if (payment) {
      await reconcilePayment(payment.id_reservasi, notification);
    } else {
      const change = await prisma.scheduleChange.findUnique({ where: { provider_order_id: notification.order_id } });
      if (!change) throw new PaymentError("Order provider tidak dikenali", 404, "UNKNOWN_ORDER");
      await schedulePayment(change.id_reservasi, change.id, null, "check", notification);
    }
    return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return paymentApiError(error); }
}
