import { z } from "zod";
import { requireMobileUser } from "@/lib/mobile/auth";
import { jsonError, jsonOk } from "@/lib/mobile/api-response";
import { addGuestMessage, complaintImage, guestTicket, readComplaintForm } from "@/lib/complaints";
import { ReservationError } from "@/lib/reservation-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ id_reservasi: string }> };
const headers = { "Cache-Control": "private, no-store", Vary: "Authorization" };
const fields = z.object({
  subject: z.string().trim().min(3).max(100).optional(), body: z.string().trim().min(3).max(2000),
  key: z.string().regex(/^[A-Za-z0-9_-]{16,80}$/),
});
function failed(error: unknown) {
  return error instanceof ReservationError ? jsonError(error.message, error.status) : jsonError("Aduan belum dapat diproses.", 500);
}
export async function GET(request: Request, context: Context) {
  const user = await requireMobileUser(request);
  if (!user.ok) return user.response;
  const { id_reservasi } = await context.params;
  try { return jsonOk({ ticket: await guestTicket(id_reservasi, user.user.id_user) }, { headers }); }
  catch (error) { return failed(error); }
}
export async function POST(request: Request, context: Context) {
  const user = await requireMobileUser(request);
  if (!user.ok) return user.response;
  const { id_reservasi } = await context.params;
  try {
    await guestTicket(id_reservasi, user.user.id_user);
    const form = await readComplaintForm(request);
    const parsed = fields.safeParse({ key: request.headers.get("Idempotency-Key"), subject: form.get("subject") ?? undefined, body: form.get("body") });
    if (!parsed.success) return jsonError("Periksa judul dan isi aduan.", 400);
    await addGuestMessage({ reservation: id_reservasi, owner: user.user.id_user, key: parsed.data.key, subject: parsed.data.subject,
      text: parsed.data.body, image: await complaintImage(form.get("attachment")) });
    return jsonOk({ ticket: await guestTicket(id_reservasi, user.user.id_user) }, { headers });
  } catch (error) { return failed(error); }
}
