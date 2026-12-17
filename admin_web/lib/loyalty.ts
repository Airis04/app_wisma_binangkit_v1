import type { Prisma, Reservation } from "@prisma/client";
import { loyaltyPolicy } from "./stage2-policies";
import { PricingError } from "./pricing";
import { readStoredPrice } from "./price-breakdown";
import { parseDateOnly } from "./reservation-dates";

// Masa inap selesai: reservasi terkonfirmasi yang check-out aktualnya tercatat, atau tanggal check-out
// terjadwalnya sudah tiba (WIB). Dengan begitu kupon tidak bergantung pada admin menekan check-out.
function stayEnded(user: string) {
  const today = parseDateOnly(new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10))!;
  return { id_user: user, status_pesanan: "Selesai",
    OR: [{ checkout_actual: { not: null } }, { tgl_checkout: { lte: today } }] } satisfies Prisma.ReservationWhereInput;
}

const couponBooking = { select: { status_pesanan: true, batas_pembayaran: true, payment: { select: { status: true } } } } satisfies Prisma.LoyaltyCoupon$reservationArgs;

function blocked(booking: { status_pesanan: string; batas_pembayaran: Date | null; payment: { status: string } | null } | null) {
  if (!booking) return false;
  return booking.payment?.status === "PAID" || booking.status_pesanan === "Selesai" ||
    booking.status_pesanan === "Menunggu Konfirmasi" ||
    (booking.status_pesanan === "Menunggu Pembayaran" && (!booking.batas_pembayaran || +booking.batas_pembayaran > Date.now()));
}

export async function couponForQuote(db: Prisma.TransactionClient, user: string, id: string, lock = false) {
  if (lock) await db.$queryRaw`SELECT id FROM loyalty_coupons WHERE id = ${id}::uuid AND id_user = ${user} FOR UPDATE`;
  const coupon = await db.loyaltyCoupon.findFirst({ where: { id, id_user: user }, include: { reservation: couponBooking } });
  if (!coupon || +coupon.expires_at <= Date.now() || blocked(coupon.reservation)) {
    throw new PricingError("Kupon sudah dipakai, ditahan atau kedaluwarsa. Pilih kupon lain atau lanjutkan tanpa kupon.");
  }
  return coupon;
}

export async function couponClaimValid(tx: Prisma.TransactionClient, reservation: Reservation) {
  const coupon = readStoredPrice(reservation.rincian_harga)?.coupon_id;
  if (!coupon) return true;
  const rows = await tx.$queryRaw<{ reserved_by: string | null }[]>`SELECT reserved_by FROM loyalty_coupons WHERE id = ${coupon}::uuid FOR UPDATE`;
  return rows[0]?.reserved_by?.trimEnd() === reservation.id_reservasi;
}

export async function issueCoupons(tx: Prisma.TransactionClient, user: string) {
  const rule = await loyaltyPolicy(tx);
  if (!rule) return;
  await tx.$queryRaw`SELECT id_user FROM users WHERE id_user = ${user} FOR UPDATE`;
  const completed = await tx.reservation.count({ where: stayEnded(user) });
  const issued = await tx.loyaltyCoupon.aggregate({ where: { id_user: user }, _max: { reward_index: true } });
  const last = issued._max.reward_index ?? 0;
  const earned = Math.floor(completed / rule.stays);
  if (earned <= last) return;
  const expires_at = new Date(Date.now() + rule.validDays * 86400000);
  await tx.loyaltyCoupon.createMany({ data: Array.from({ length: earned - last }, (_, index) => ({
    id_user: user, reward_index: last + index + 1, percent: rule.percent, expires_at,
  })) });
}

export async function loyaltyView(db: Prisma.TransactionClient, user: string) {
  const [rule, count, coupons, issued] = await Promise.all([
    loyaltyPolicy(db), db.reservation.count({ where: stayEnded(user) }),
    db.loyaltyCoupon.findMany({ where: { id_user: user, expires_at: { gt: new Date() } }, orderBy: { expires_at: "asc" },
      include: { reservation: couponBooking }, take: 100 }),
    db.loyaltyCoupon.aggregate({ where: { id_user: user }, _max: { reward_index: true } }),
  ]);
  return { completed: count, threshold: rule?.stays ?? null,
    progress: rule ? Math.max(0, Math.min(rule.stays, count - (issued._max.reward_index ?? 0) * rule.stays)) : null,
    reward_percent: rule?.percent ?? null,
    available: coupons.filter(coupon => !blocked(coupon.reservation)).map(coupon => ({
      id: coupon.id, percent: coupon.percent, expires_at: coupon.expires_at,
    })) };
}
