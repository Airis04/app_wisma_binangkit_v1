import { z } from "zod";

export const adminCredentialsSchema = z.object({
  email: z.string().trim().pipe(z.email("Format email tidak valid").max(30, "Email maksimal 30 karakter")),
  password: z.string().min(1, "Kata sandi wajib diisi"),
});

export function adminReturnPath(value: unknown): string {
  if (typeof value !== "string" || value.length > 2048 || value.includes("\\") || [...value].some((character) => character.charCodeAt(0) <= 32)) return "/dasbor";
  return /^\/(?:dasbor|unit|pemesanan|keuangan|pembayaran|pengaturan|akun)(?:[/?#]|$)/.test(value) ? value : "/dasbor";
}

export function adminLoginMessage(code: unknown): string | null {
  if (!code) return null;
  if (code === "CredentialsSignin" || code === "Credentials") return "Email atau kata sandi salah";
  if (code === "SessionNotSaved") return "Browser belum dapat menyimpan sesi login. Izinkan cookie untuk situs ini, lalu coba lagi.";
  if (code === "UnsafeLoginRequest") return "Pengiriman login sebelumnya tidak aman. Silakan masukkan kembali email dan kata sandi melalui formulir ini.";
  return "Tidak dapat masuk. Muat ulang halaman dan coba lagi. Jika tetap gagal, periksa koneksi atau hubungi pengelola.";
}
