import { createHmac, timingSafeEqual } from "node:crypto";
import type { Prisma } from "@prisma/client";
import type { PriceSnapshot, PriceQuote } from "./price-breakdown";
import { DAY_MS, MAX_NIGHTS, hitungMalam, toDateOnly } from "./reservation-dates";

export class PricingError extends Error {}

export function applyDiscount(price: PriceSnapshot, id: string, percent: number): PriceSnapshot {
  const diskon = Math.min(price.subtotal - 1, Math.floor(price.subtotal * percent / 100));
  return { ...price, coupon_id: id, discount_percent: percent, diskon, total_tagihan: price.subtotal - diskon };
}
// Satu query mengambil semua aturan yang beririsan; tidak ada query per malam.
export async function calculateUnitPrice(
  db: Prisma.TransactionClient,
  unit: { id_unit: string; harga_per_malam: number },
  checkin: Date,
  checkout: Date,
): Promise<PriceSnapshot> {
  const nights = hitungMalam(checkin, checkout);
  if (!Number.isInteger(nights) || nights < 1 || nights > MAX_NIGHTS) throw new PricingError("Durasi reservasi tidak valid");
  const rules = await db.unitRate.findMany({ where: {
    id_unit: unit.id_unit, aktif: true, tgl_mulai: { lt: checkout }, tgl_selesai: { gte: checkin },
  }, orderBy: { prioritas: "desc" } });
  const lines: PriceSnapshot["rincian_malam"] = [];
  for (let i = 0; i < nights; i++) {
    const night = new Date(checkin.getTime() + i * DAY_MS);
    const matching = rules.filter((rule) => rule.tgl_mulai <= night && rule.tgl_selesai >= night);
    const rule = matching[0];
    if (rule && matching[1]?.prioritas === rule.prioritas) throw new PricingError("Aturan tarif aktif bertabrakan. Hubungi pengelola.");
    const rate = rule?.harga_per_malam ?? unit.harga_per_malam;
    if (!Number.isSafeInteger(rate) || rate <= 0) throw new PricingError("Tarif unit tidak valid");
    lines.push({ tanggal: toDateOnly(night), tarif: rate, subtotal: rate, sumber: rule ? "khusus" : "dasar", nama_tarif: rule?.nama_tarif ?? "Tarif dasar", id_tarif: rule?.id_tarif ?? null });
  }
  const total = lines.reduce((sum, line) => sum + line.subtotal, 0);
  if (!Number.isSafeInteger(total) || total > 2147483647) throw new PricingError("Total tagihan melewati batas yang didukung");
  return { versi: 1, jumlah_malam: nights, rincian_malam: lines, subtotal: total, total_tagihan: total };
}

function quoteToken(idUnit: string, snapshot: PriceSnapshot) {
  const secret = process.env.MOBILE_JWT_SECRET ?? process.env.AUTH_SECRET ?? process.env.NEXTAUTH_SECRET;
  if (!secret) throw new Error("Secret penawaran harga belum dikonfigurasi");
  // Mengikat setiap tanggal dan nominal, bukan hanya total. Perubahan nama aturan
  // dengan nominal sama tidak memerlukan persetujuan harga lagi.
  return createHmac("sha256", secret).update(JSON.stringify({
    unit: idUnit, malam: snapshot.rincian_malam.map((line) => [line.tanggal, line.tarif]), total: snapshot.total_tagihan,
    ...(snapshot.coupon_id ? { coupon: snapshot.coupon_id, percent: snapshot.discount_percent } : {}),
  })).digest("hex");
}

export function createPriceQuote(idUnit: string, snapshot: PriceSnapshot): PriceQuote {
  return { ...snapshot, quote_token: quoteToken(idUnit, snapshot) };
}

export function matchesPriceQuote(idUnit: string, snapshot: PriceSnapshot, token?: string) {
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return false;
  return timingSafeEqual(Buffer.from(token, "hex"), Buffer.from(quoteToken(idUnit, snapshot), "hex"));
}
