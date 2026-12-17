import { createHmac, randomInt, randomUUID, timingSafeEqual } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import bcrypt from "bcrypt";
import prisma from "@/lib/prisma";
import { privateRoot } from "@/lib/private-storage";

const MAX_ATTEMPTS = 5;
function digest(value: string) {
  const secret = process.env.MOBILE_JWT_SECRET ?? process.env.AUTH_SECRET;
  if (!secret) throw new Error("Secret autentikasi belum tersedia");
  return createHmac("sha256", secret).update(value).digest("hex");
}
export async function requestPasswordReset(email: string) {
  // Sink pengiriman lokal tidak boleh aktif di produksi; kode tidak pernah direspons/log.
  const resendKey = process.env.RESEND_API_KEY?.trim();
  const mailFrom = process.env.MAIL_FROM?.trim();
  const useResend = !!resendKey && !!mailFrom;
  if (!useResend && (process.env.NODE_ENV === "production" || (process.env.PASSWORD_RESET_DELIVERY ?? "file") !== "file")) return { ok: false as const, status: 503, message: "Pengiriman kode belum dikonfigurasi. Hubungi pengelola." };
  const emailHash = digest(email.trim().toLowerCase());
  const id = randomUUID();
  const code = String(randomInt(0, 1000000)).padStart(6, "0");
  const expires = new Date(Date.now() + 10 * 60 * 1000);
  const result = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${emailHash}))::text`;
    const count = await tx.passwordReset.count({ where: { email_hash: emailHash, created_at: { gte: new Date(Date.now() - 15 * 60 * 1000) } } });
    if (count >= 3) return null;
    const user = await tx.user.findUnique({ where: { email: email.trim().toLowerCase() }, select: { id_user: true, role: true } });
    await tx.passwordReset.updateMany({ where: { email_hash: emailHash, digunakan_at: null }, data: { digunakan_at: new Date() } });
    await tx.passwordReset.create({ data: { id_reset: id, id_user: user?.role === "tamu" ? user.id_user : null, email_hash: emailHash, kode_hash: digest(`${id}:${code}`), kedaluwarsa_at: expires } });
    return user?.role === "tamu";
  });
  if (result === null) return { ok: false as const, status: 429, message: "Terlalu banyak permintaan. Coba lagi setelah 15 menit." };
  if (result) {
    try {
      if (useResend) {
        const res = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            from: mailFrom,
            to: [email.trim().toLowerCase()],
            subject: "Kode reset password Wisma Binangkit",
            text: `Kode verifikasi Anda: ${code}\nKode berlaku 10 menit. Jangan bagikan kode ini kepada siapa pun.\nAbaikan email ini jika Anda tidak meminta reset password.`,
          }),
          signal: AbortSignal.timeout(10_000),
        });
        if (!res.ok) throw new Error(`Resend ${res.status}`);
      } else {
        const directory = path.join(privateRoot, "dev-mail");
        await mkdir(directory, { recursive: true, mode: 0o700 });
        await writeFile(path.join(directory, `${id}.json`), JSON.stringify({ email, code, expires_at: expires.toISOString() }), { mode: 0o600, flag: "wx" });
      }
    } catch {
      await prisma.passwordReset.update({ where: { id_reset: id }, data: { digunakan_at: new Date() } });
      return { ok: false as const, status: 503, message: "Pengiriman kode gagal. Silakan coba lagi nanti." };
    }
  }
  return { ok: true as const, challenge_id: id, message: "Jika akun terdaftar, kode verifikasi telah dikirim. Kode berlaku 10 menit." };
}
export async function completePasswordReset(id: string, code: string, password: string) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id_reset FROM password_resets WHERE id_reset = ${id}::uuid FOR UPDATE`;
    const challenge = await tx.passwordReset.findUnique({ where: { id_reset: id } });
    if (!challenge || challenge.digunakan_at || challenge.kedaluwarsa_at <= new Date() || challenge.percobaan >= MAX_ATTEMPTS) return false;
    const matches = timingSafeEqual(Buffer.from(challenge.kode_hash, "hex"), Buffer.from(digest(`${id}:${code}`), "hex"));
    await tx.passwordReset.update({ where: { id_reset: id }, data: { percobaan: { increment: 1 } } });
    if (!matches || !challenge.id_user) return false;
    await tx.user.update({ where: { id_user: challenge.id_user }, data: { password: await bcrypt.hash(password, 10), versi_token: { increment: 1 } } });
    await tx.passwordReset.updateMany({ where: { email_hash: challenge.email_hash, digunakan_at: null }, data: { digunakan_at: new Date() } });
    return true;
  });
}
