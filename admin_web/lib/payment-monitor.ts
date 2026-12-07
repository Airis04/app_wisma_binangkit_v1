import prisma from "./prisma";

// Snap token/URL dan credential tidak pernah dipilih untuk monitor admin/keuangan.
export async function getPaymentMonitor(reviewOnly = false, unit?: string) {
  // Hold berakhir walaupun tamu tidak membuka aplikasi lagi. Ini hanya menandai
  // ketidakpastian untuk admin, bukan menganggap uang masuk/gagal atau mengambil slot.
  await prisma.paymentAttempt.updateMany({ where: { channel: "MIDTRANS", expires_at: { lte: new Date() },
    status: { in: ["PREPARING", "READY", "PENDING", "UNKNOWN"] }, needs_review: false },
    data: { needs_review: true, review_reason: "UNRESOLVED_AT_EXPIRY" } });
  return prisma.paymentAttempt.findMany({ where: {
    ...(reviewOnly ? { needs_review: true } : {}), ...(unit ? { reservation: { id_unit: unit } } : {}),
  }, take: 100,
    orderBy: [{ created_at: "desc" }, { id_payment: "desc" }], select: {
      id_payment: true, id_reservasi: true, channel: true, status: true, expected_amount: true,
      payment_method: true, provider_order_id: true, provider_transaction_id: true, provider_status: true,
      expires_at: true, paid_at: true, received_at: true, confirmed_at: true, needs_review: true, review_reason: true,
      legacy: true, last_checked_at: true, last_error_code: true,
      reservation: { select: { status_pesanan: true, unit: { select: { nama_unit: true } } } },
    },
  });
}
