import { z } from "zod";
import { jsonError, jsonOk } from "@/lib/mobile/api-response";
import { requestPasswordReset } from "@/lib/password-reset";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const schema = z.object({ email: z.email().max(30) }).strict();
export async function POST(request: Request) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError("Gunakan alur permintaan kode verifikasi dengan email yang valid");
  try {
    const result = await requestPasswordReset(parsed.data.email);
    return result.ok ? jsonOk(result) : jsonError(result.message, result.status);
  } catch { return jsonError("Permintaan kode tidak dapat diproses", 500); }
}
