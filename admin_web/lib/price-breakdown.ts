import { z } from "zod";

export const priceSnapshotSchema = z.object({
  versi: z.literal(1),
  jumlah_malam: z.number().int().positive(),
  rincian_malam: z.array(z.object({
    tanggal: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    tarif: z.number().int().positive(),
    subtotal: z.number().int().positive(),
    sumber: z.enum(["dasar", "khusus"]),
    nama_tarif: z.string(),
    id_tarif: z.string().nullable(),
  })),
  subtotal: z.number().int().positive(),
  diskon: z.number().int().nonnegative().optional(),
  coupon_id: z.uuid().optional(),
  discount_percent: z.number().int().min(5).max(20).optional(),
  total_tagihan: z.number().int().positive(),
});

export type PriceSnapshot = z.infer<typeof priceSnapshotSchema>;
export type PriceQuote = PriceSnapshot & { quote_token: string };

export function readStoredPrice(value: unknown): PriceSnapshot | null {
  const parsed = priceSnapshotSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}
