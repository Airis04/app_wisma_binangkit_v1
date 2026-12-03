import prisma from "@/lib/prisma";
import { requireMobileUser } from "@/lib/mobile/auth";
import { paymentResponse, paymentApiError } from "@/lib/mobile/payments";
import { reconcilePayment } from "@/lib/payment-service";
import { PaymentError } from "@/lib/midtrans";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function POST(request: Request, context: { params: Promise<{ id_reservasi: string }> }) {
  const user = await requireMobileUser(request);
  if (!user.ok) return user.response;
  try {
    const { id_reservasi: id } = await context.params;
    const reservation = await prisma.reservation.findUnique({ where: { id_reservasi: id } });
    if (!reservation || reservation.id_user !== user.user.id_user) throw new PaymentError("Reservasi tidak ditemukan", 404, "NOT_FOUND");
    await reconcilePayment(id);
    return await paymentResponse(id, user.user.id_user);
  } catch (error) { return paymentApiError(error); }
}
