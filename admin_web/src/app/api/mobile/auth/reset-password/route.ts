import { z } from "zod";
import { jsonError, jsonOk } from "@/lib/mobile/api-response";
import { completePasswordReset } from "@/lib/password-reset";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const schema = z.object({ challenge_id: z.uuid(), code: z.string().regex(/^\d{6}$/), password_baru: z.string().min(8).max(72) }).strict();
export async function POST(request: Request) {
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return jsonError("Kode verifikasi dan kata sandi baru tidak valid");
  try {
    const valid = await completePasswordReset(parsed.data.challenge_id, parsed.data.code, parsed.data.password_baru);
    return valid ? jsonOk({ message: "Kata sandi berhasil diperbarui. Silakan masuk kembali." }) : jsonError("Kode tidak valid, kedaluwarsa, sudah dipakai, atau batas percobaan tercapai");
  } catch { return jsonError("Reset kata sandi tidak dapat diproses", 500); }
}
