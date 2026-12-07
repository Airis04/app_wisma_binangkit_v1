import type { Reservation, Unit, PaymentAttempt } from "@prisma/client";
import { paymentView } from "@/lib/payment-view";

import prisma from "@/lib/prisma";
import { activeReservationWhere } from "@/lib/reservation-service";
import { scheduleHoldOverlap } from "@/lib/schedule-slots";
import { unitBlockOverlap } from "@/lib/unit-blocks";
import { proofUrl } from "@/lib/private-storage";
import { readStoredPrice } from "@/lib/price-breakdown";
import { toDateOnly } from "@/lib/reservation-dates";
export { parseDateOnly, toDateOnly, hitungMalam, validasiInputTanggalReservasi } from "@/lib/reservation-dates";

export const STATUS_AKTIF_OVERLAP = ["Menunggu Pembayaran", "Menunggu Konfirmasi", "Selesai"];

export async function cekKetersediaanUnit(input: {
  id_unit: string;
  checkin: Date;
  checkout: Date;
}) {
  const unit = await prisma.unit.findUnique({
    where: { id_unit: input.id_unit },
    select: {
      id_unit: true,
      nama_unit: true,
      kategori: true,
      harga_per_malam: true,
      status_unit: true,
    },
  });

  if (!unit) {
    return {
      ok: false as const,
      status: 404,
      message: "Unit tidak ditemukan",
    };
  }

  if (unit.status_unit === "Perawatan" || await unitBlockOverlap(prisma, input.id_unit, input.checkin, input.checkout)) {
    return {
      ok: true as const,
      available: false,
      reason: "UNIT_PERAWATAN",
      message: "Unit sedang dalam perawatan",
      unit,
    };
  }

  const overlap = await prisma.reservation.findFirst({
    where: {
      id_unit: input.id_unit,
      ...activeReservationWhere(),
      tgl_checkin: { lt: input.checkout },
      tgl_checkout: { gt: input.checkin },
    },
    select: {
      id_reservasi: true,
      tgl_checkin: true,
      tgl_checkout: true,
      status_pesanan: true,
    },
  });

  if (overlap) {
    return {
      ok: true as const,
      available: false,
      reason: "SLOT_TERISI",
      message: "Tanggal ini sudah terisi untuk unit ini",
      unit,
      overlap: {
        id_reservasi: overlap.id_reservasi,
        tgl_checkin: toDateOnly(overlap.tgl_checkin),
        tgl_checkout: toDateOnly(overlap.tgl_checkout),
        status_pesanan: overlap.status_pesanan,
      },
    };
  }

  if (await scheduleHoldOverlap(prisma, input.id_unit, input.checkin, input.checkout)) {
    return { ok: true as const, available: false, reason: "SLOT_TERISI", message: "Tanggal ini sedang ditahan untuk perubahan jadwal", unit };
  }

  return {
    ok: true as const,
    available: true,
    reason: null,
    message: "Tanggal tersedia",
    unit,
  };
}

export function formatReservasiMobile(
  reservasi: Reservation & {
    payment?: PaymentAttempt | null;
    unit: Pick<
      Unit,
      | "id_unit"
      | "nama_unit"
      | "kategori"
      | "harga_per_malam"
      | "kapasitas"
      | "foto_unit"
      | "status_unit"
    >;
  }, includeCheckout = false
) {
  return {
    id_reservasi: reservasi.id_reservasi,
    ...paymentView(reservasi, reservasi.payment, includeCheckout),
    id_user: reservasi.id_user,
    id_unit: reservasi.id_unit,
    tgl_checkin: toDateOnly(reservasi.tgl_checkin),
    tgl_checkout: toDateOnly(reservasi.tgl_checkout),
    total_tagihan: reservasi.total_tagihan,
    rincian_harga: readStoredPrice(reservasi.rincian_harga),
    bukti_bayar: reservasi.bukti_bayar ? proofUrl(reservasi.id_reservasi) : null,
    batas_pembayaran: reservasi.batas_pembayaran?.toISOString() ?? null,
    status_pesanan: reservasi.status_pesanan,
    sumber: reservasi.source,
    checkin_aktual: reservasi.checkin_actual?.toISOString() ?? null,
    checkout_aktual: reservasi.checkout_actual?.toISOString() ?? null,
    created_at: reservasi.created_at.toISOString(),
    unit: reservasi.unit,
  };
}
