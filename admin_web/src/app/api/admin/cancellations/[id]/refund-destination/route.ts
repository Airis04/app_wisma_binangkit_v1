import { z } from "zod";
import { currentAdminId } from "@/lib/admin-access";
import { getRefundDestinationForProcessing } from "@/lib/cancellation-service";
import { jsonOk } from "@/lib/mobile/api-response";
import { ReservationError } from "@/lib/reservation-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  if (!await currentAdminId()) {
    return Response.json({ ok: false, message: "Masuk sebagai admin untuk melihat rekening tujuan." }, { status: 401, headers });
  }
  const { id } = await context.params;
  if (!z.uuid().safeParse(id).success) {
    return Response.json({ ok: false, message: "Pengajuan tidak ditemukan." }, { status: 404, headers });
  }
  try {
    return jsonOk(await getRefundDestinationForProcessing(id), { headers });
  } catch (error) {
    const expected = error instanceof ReservationError;
    return Response.json({
      ok: false,
      message: expected ? error.message : "Rekening tujuan belum dapat dibuka. Hubungi pengelola sistem.",
    }, { status: expected ? error.status : 500, headers });
  }
}
