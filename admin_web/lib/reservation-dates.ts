export const DAY_MS = 24 * 60 * 60 * 1000;
export const MAX_NIGHTS = 366;

export function parseDateOnly(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (Number.isNaN(date.getTime()) || date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return date;
}

export function toDateOnly(value: Date) {
  return value.toISOString().slice(0, 10);
}

export function hitungMalam(checkin: Date, checkout: Date) {
  return Math.round((checkout.getTime() - checkin.getTime()) / DAY_MS);
}

export function validasiInputTanggalReservasi(input: { tgl_checkin: string; tgl_checkout: string }) {
  const checkin = parseDateOnly(input.tgl_checkin);
  const checkout = parseDateOnly(input.tgl_checkout);
  if (!checkin || !checkout) return { ok: false as const, message: "Tanggal wajib memakai format YYYY-MM-DD dan tanggal kalender yang valid" };
  const today = parseDateOnly(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()))!;
  if (checkin < today) return { ok: false as const, message: "Tanggal check-in tidak boleh sebelum hari ini" };
  if (checkout <= checkin) return { ok: false as const, message: "Tanggal check-out harus setelah check-in" };
  const nights = hitungMalam(checkin, checkout);
  if (nights > MAX_NIGHTS) return { ok: false as const, message: `Maksimal ${MAX_NIGHTS} malam dalam satu reservasi` };
  return { ok: true as const, checkin, checkout, jumlah_malam: nights };
}
