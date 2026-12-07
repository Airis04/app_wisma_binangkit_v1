import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import prisma from "@/lib/prisma";
import { lockUnit, ReservationError } from "./reservation-service";
import { appliedScheduleFunding, cancellationPolicy, cancellationQuote, verifiedPayment } from "./refund-policy";
import { hasActiveSchedule, ACTIVE_SCHEDULE_STATES, activeScheduleHold } from "./schedule-slots";
import { assertRefundReference } from "./refund-reference";
import { openRefundDestination, sealRefundDestination, type RefundDestination } from "./refund-destination";

const orderInclude = { payment: true, schedule_changes: appliedScheduleFunding } satisfies Prisma.ReservationInclude;
const requestInclude = {
  refund: true,
  refund_destination: { select: { account_last4: true } },
} satisfies Prisma.CancellationRequestInclude;
type RequestWithRefund = Prisma.CancellationRequestGetPayload<{ include: typeof requestInclude }>;

export function cancellationLabel(request: { status: string; refund?: { status: string } | null }) {
  if (request.status === "PENDING") return "Menunggu persetujuan admin";
  if (request.status === "REJECTED") return "Pembatalan ditolak";
  if (!request.refund) return "Pembatalan disetujui";
  if (request.refund?.status === "FAILED") return "Refund gagal";
  if (request.refund?.status === "COMPLETED") return "Refund selesai";
  return "Refund diproses";
}

function requestView(request: RequestWithRefund) {
  return {
    id: request.id_request,
    status: request.status,
    label: cancellationLabel(request),
    reason: request.guest_reason,
    decision_reason: request.status === "REJECTED" ? request.decision_reason : null,
    amount_paid: request.paid_amount,
    estimate: request.estimated_refund,
    refund_account_last4: request.refund_destination?.account_last4 ?? null,
    requested_at: request.created_at.toISOString(),
    refund: request.refund && {
      status: request.refund.status,
      amount: request.refund.amount,
      completed_at: request.refund.completed_at?.toISOString() ?? null,
    },
  };
}

function eligibility(order: Parameters<typeof cancellationQuote>[0], request: RequestWithRefund | null, policy: Awaited<ReturnType<typeof cancellationPolicy>>) {
  const quote = cancellationQuote(order, policy, new Date());
  const active = request?.status === "PENDING" || request?.status === "APPROVED";
  return {
    enabled: policy.state === "active",
    test_policy: policy.state === "active" && !policy.rule.code,
    eligible: quote.eligible && !active,
    reason: active || quote.eligible ? null : quote.reason,
    reason_code: active || quote.eligible ? null : quote.reasonCode,
    amount_paid: quote.paid,
    estimate: quote.eligible ? quote.refund : null,
    checkin_at: "checkIn" in quote ? quote.checkIn?.toISOString() ?? null : null,
    opens_at: "opens" in quote ? quote.opens?.toISOString() ?? null : null,
    request: request ? requestView(request) : null,
  };
}

function latestFor(id: string) {
  return {
    where: { id_reservasi: id },
    orderBy: [{ created_at: "desc" }, { id_request: "desc" }],
    include: requestInclude,
  } satisfies Prisma.CancellationRequestFindFirstArgs;
}

export async function getGuestCancellation(id: string, owner: string) {
  const order = await prisma.reservation.findFirst({ where: { id_reservasi: id, id_user: owner }, include: orderInclude });
  if (!order) throw new ReservationError("Reservasi tidak ditemukan.", 404);
  return guestCancellationView(order);
}

export async function guestCancellationView(order: Parameters<typeof cancellationQuote>[0] & { id_reservasi: string }) {
  const [request, active, policy] = await Promise.all([
    prisma.cancellationRequest.findFirst(latestFor(order.id_reservasi)),
    prisma.scheduleChange.findFirst({ where: { id_reservasi: order.id_reservasi, OR: [
      { status: { in: ACTIVE_SCHEDULE_STATES.filter(status => status !== "AWAITING_PAYMENT") } }, activeScheduleHold(),
    ] }, select: { id: true } }),
    cancellationPolicy(prisma),
  ]);
  const view = eligibility(order, request, policy);
  return active ? { ...view, eligible: false, reason_code: "SCHEDULE_PENDING",
    reason: "Selesaikan perubahan jadwal sebelum mengajukan pembatalan." } : view;
}

export class CancellationEstimateChangedError extends ReservationError {
  constructor(public readonly current: ReturnType<typeof eligibility>) {
    super("Estimasi refund berubah. Tinjau nominal terbaru sebelum mengirim ulang.");
  }
}

type CancellationSubmission = {
  reason: string;
  expected_refund?: number;
  refund_destination?: RefundDestination;
};

export async function submitCancellation(id: string, owner: string, key: string, input: CancellationSubmission) {
  return prisma.$transaction(async tx => {
    const initial = await tx.reservation.findFirst({ where: { id_reservasi: id, id_user: owner }, select: { id_unit: true } });
    if (!initial) throw new ReservationError("Reservasi tidak ditemukan.", 404);
    await lockUnit(tx, initial.id_unit);
    const order = await tx.reservation.findFirst({ where: { id_reservasi: id, id_user: owner }, include: orderInclude });
    if (!order) throw new ReservationError("Reservasi tidak ditemukan.", 404);
    const policy = await cancellationPolicy(tx);
    const replay = await tx.cancellationRequest.findUnique({
      where: { id_reservasi_request_key: { id_reservasi: id, request_key: key } }, include: requestInclude,
    });
    if (replay) {
      if (replay.guest_reason !== input.reason ||
        (input.expected_refund !== undefined && replay.estimated_refund !== input.expected_refund)) {
        throw new ReservationError("Kunci pengajuan sudah dipakai untuk pengajuan berbeda.");
      }
      if (replay.refund_destination) {
        const destination = await tx.cancellationRefundDestination.findUniqueOrThrow({
          where: { id_request: replay.id_request },
          select: { encrypted_destination: true },
        });
        const stored = openRefundDestination(replay.id_request, destination.encrypted_destination);
        if (JSON.stringify(stored) !== JSON.stringify(input.refund_destination)) {
          throw new ReservationError("Kunci pengajuan sudah dipakai dengan rekening tujuan berbeda.");
        }
      }
      return { ...eligibility(order, replay, policy), created: false };
    }
    const active = await tx.cancellationRequest.findFirst({ where: { id_reservasi: id, status: "PENDING" }, include: requestInclude });
    if (active) return { ...eligibility(order, active, policy), created: false };
    if (await hasActiveSchedule(tx, id)) throw new ReservationError("Selesaikan perubahan jadwal sebelum mengajukan pembatalan.");
    const now = new Date();
    const quote = cancellationQuote(order, policy, now);
    if (!quote.eligible) throw new ReservationError(quote.reason);
    if (input.expected_refund !== undefined && input.expected_refund !== quote.refund) {
      throw new CancellationEstimateChangedError(eligibility(order, null, policy));
    }
    const destination = quote.refund > 0 ? input.refund_destination : undefined;
    if (quote.refund > 0 && !destination) {
      throw new ReservationError("Isi nama bank, nomor rekening, dan nama pemilik rekening tujuan refund.", 400);
    }
    const requestId = randomUUID();
    const created = await tx.cancellationRequest.create({ include: requestInclude, data: {
      id_request: requestId, id_reservasi: id, request_key: key, guest_reason: input.reason, policy: quote.code,
      checkin_at: quote.checkIn, window_hours: quote.windowHours, refund_bps: quote.bps,
      paid_amount: quote.paid, lodging_amount: quote.lodging, estimated_refund: quote.refund, created_at: now,
      ...(destination && { refund_destination: { create: {
        encrypted_destination: sealRefundDestination(requestId, destination),
        account_last4: destination.account_number.slice(-4),
      } } }),
    } });
    return { ...eligibility(order, created, policy), created: true };
  }, { isolationLevel: "ReadCommitted" });
}

export async function getRefundDestinationForProcessing(id: string) {
  const destination = await prisma.cancellationRefundDestination.findFirst({
    where: { id_request: id, request: { status: "APPROVED", refund: { status: { in: ["PROCESSING", "FAILED"] } } } },
    select: { encrypted_destination: true },
  });
  if (!destination) throw new ReservationError("Rekening tujuan tidak tersedia untuk refund ini.", 404);
  return openRefundDestination(id, destination.encrypted_destination);
}

async function withLockedCancellation<T>(id: string, work: (tx: Prisma.TransactionClient, request: RequestWithRefund & {
  reservation: Prisma.ReservationGetPayload<{ include: typeof orderInclude }>;
}) => Promise<T>) {
  return prisma.$transaction(async tx => {
    const initial = await tx.cancellationRequest.findUnique({ where: { id_request: id }, select: { reservation: { select: { id_unit: true } } } });
    if (!initial) throw new ReservationError("Pengajuan tidak ditemukan.", 404);
    await lockUnit(tx, initial.reservation.id_unit);
    const request = await tx.cancellationRequest.findUniqueOrThrow({ where: { id_request: id }, include: {
      ...requestInclude, reservation: { include: orderInclude },
    } });
    return work(tx, request);
  }, { isolationLevel: "ReadCommitted" });
}

export async function decideCancellation(id: string, adminId: string, approve: boolean, reason: string) {
  return withLockedCancellation(id, async (tx, request) => {
    const status = approve ? "APPROVED" : "REJECTED";
    if (request.status === status && request.decision_reason === reason) return;
    if (request.status !== "PENDING") throw new ReservationError("Pengajuan sudah diputuskan.");
    const now = new Date();
    if (approve) {
      if (await hasActiveSchedule(tx, request.id_reservasi)) throw new ReservationError("Selesaikan perubahan jadwal sebelum membatalkan pesanan.");
      const quote = cancellationQuote(request.reservation, await cancellationPolicy(tx), now);
      if (!quote.eligible) throw new ReservationError(quote.reason);
      if (request.policy !== quote.code || request.refund_bps !== quote.bps ||
          request.window_hours !== quote.windowHours || +request.checkin_at !== +quote.checkIn ||
          request.paid_amount !== quote.paid || request.lodging_amount !== quote.lodging || request.estimated_refund !== quote.refund) {
        throw new ReservationError("Dasar estimasi berubah. Tolak pengajuan ini agar tamu dapat meninjau ulang.");
      }
      // Refund versi pertama hanya boleh sekali per pembayaran, termasuk yang masih diproses/gagal.
      if (await tx.reservationRefund.findUnique({ where: { id_payment: quote.paymentId } })) {
        throw new ReservationError("Pembayaran ini sudah memiliki catatan refund.");
      }
      if (quote.refund > 0) {
        await tx.reservationRefund.create({ data: { id_request: id, id_payment: quote.paymentId, amount: quote.refund } });
      }
      await tx.reservation.update({ where: { id_reservasi: request.id_reservasi }, data: { status_pesanan: "Batal", batas_pembayaran: null } });
    }
    await tx.cancellationRequest.update({ where: { id_request: id }, data: { status, decided_by: adminId, decided_at: now, decision_reason: reason } });
  });
}

export async function recordRefund(id: string, adminId: string, outcome: { reference: string } | { failure: string }) {
  return withLockedCancellation(id, async (tx, request) => {
    const refund = request.refund;
    if (request.status !== "APPROVED" || !refund || request.reservation.status_pesanan !== "Batal") {
      throw new ReservationError("Pembatalan belum disetujui.");
    }
    if (refund.status === "COMPLETED") {
      if ("reference" in outcome && refund.external_reference === outcome.reference) return;
      throw new ReservationError("Refund sudah dicatat selesai.");
    }
    const now = new Date();
    if ("reference" in outcome) {
      const payment = verifiedPayment(request.reservation);
      if (!payment || payment.id_payment !== refund.id_payment ||
          refund.amount > payment.paidAmount || refund.amount !== request.estimated_refund) {
        throw new ReservationError("Pembayaran perlu direkonsiliasi sebelum refund dapat dicatat selesai.");
      }
      await assertRefundReference(tx, outcome.reference, "cancellation");
      await tx.reservationRefund.update({ where: { id_refund: refund.id_refund }, data: {
        status: "COMPLETED", completed_at: now, completed_by: adminId, external_reference: outcome.reference,
      } });
    } else if (refund.status !== "FAILED" || refund.failure_reason !== outcome.failure) {
      await tx.reservationRefund.update({ where: { id_refund: refund.id_refund }, data: {
        status: "FAILED", failed_at: now, failed_by: adminId, failure_reason: outcome.failure,
      } });
    }
  });
}
