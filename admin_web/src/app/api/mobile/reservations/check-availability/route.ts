import { z } from "zod";

import { jsonError, jsonOk } from "@/lib/mobile/api-response";
import { requireMobileUser } from "@/lib/mobile/auth";
import prisma from "@/lib/prisma";
import { applyDiscount, calculateUnitPrice, createPriceQuote, PricingError } from "@/lib/pricing";
import { couponForQuote } from "@/lib/loyalty";
import {
  cekKetersediaanUnit,
  validasiInputTanggalReservasi,
} from "@/lib/mobile/reservations";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const availabilitySchema = z.object({
  id_unit: z.string().trim().max(10, "ID unit maksimal 10 karakter"),
  tgl_checkin: z.string().trim(),
  tgl_checkout: z.string().trim(),
  coupon_id: z.uuid().optional(),
});

export async function POST(request: Request) {
  const auth = await requireMobileUser(request);
  if (!auth.ok) return auth.response;

  let parsed;
  try {
    parsed = availabilitySchema.parse(await request.json());
  } catch (err) {
    if (err instanceof z.ZodError) {
      return jsonError(
        err.issues[0]?.message ?? "Data cek ketersediaan tidak valid"
      );
    }
    return jsonError("Body JSON tidak valid");
  }

  const tanggal = validasiInputTanggalReservasi(parsed);
  if (!tanggal.ok) {
    return jsonError(tanggal.message);
  }

  try {
    const result = await cekKetersediaanUnit({
      id_unit: parsed.id_unit,
      checkin: tanggal.checkin,
      checkout: tanggal.checkout,
    });

    if (!result.ok) {
      return jsonError(result.message, result.status);
    }

    const base = result.available ? await calculateUnitPrice(prisma, result.unit, tanggal.checkin, tanggal.checkout) : null;
    const coupon = base && parsed.coupon_id ? await couponForQuote(prisma, auth.user.id_user, parsed.coupon_id) : null;
    const price = base && coupon ? applyDiscount(base, coupon.id, coupon.percent) : base;
    const quote = price ? createPriceQuote(result.unit.id_unit, price) : null;

    return jsonOk({
      available: result.available,
      reason: result.reason,
      message: result.message,
      jumlah_malam: tanggal.jumlah_malam,
      total_tagihan: quote?.total_tagihan ?? 0,
      rincian_harga: price,
      quote_token: quote?.quote_token ?? null,
      unit: result.unit,
      overlap: "overlap" in result ? result.overlap : null,
    });
  } catch (err) {
    if (err instanceof PricingError) return jsonError(err.message, 400);
    console.error("Gagal cek ketersediaan:", err);
    return jsonError("Gagal cek ketersediaan", 500);
  }
}
