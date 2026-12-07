import type { Prisma } from "@prisma/client";
import sharp from "sharp";
import prisma from "@/lib/prisma";
import { activityProfiles } from "@/lib/activity-profiles";
import { ReservationError } from "./reservation-service";

export const complaintMessages = {
  orderBy: [{ created_at: "desc" }, { id: "desc" }], take: 100,
  select: { id: true, sender_id: true, from_admin: true, body: true, created_at: true, attachment: { select: { message_id: true } } },
} satisfies Prisma.ComplaintTicket$messagesArgs;

export async function guestTicket(id: string, owner: string) {
  const reservation = await prisma.reservation.findFirst({ where: { id_reservasi: id, id_user: owner }, select: {
    ticket: { select: { id: true, subject: true, status: true, resolution: true, messages: complaintMessages } },
  } });
  if (!reservation) throw new ReservationError("Reservasi tidak ditemukan.", 404);
  const ticket = reservation.ticket;
  if (!ticket) return null;
  const profiles = await activityProfiles(ticket.messages.map(message => message.sender_id));
  return { ...ticket, messages: ticket.messages.reverse().map(message => ({
    id: message.id, from_admin: message.from_admin, body: message.body, created_at: message.created_at,
    sender: profiles.get(message.sender_id.trim()) ?? null,
    attachment: message.attachment ? `/tickets/attachments/${message.id}` : null,
  })) };
}

export async function readComplaintForm(request: Request) {
  const max = 2 * 1024 * 1024 + 32768;
  if (Number(request.headers.get("content-length")) > max) throw new ReservationError("Lampiran maksimal 2 MB.", 413);
  const reader = request.body?.getReader();
  if (!reader) throw new ReservationError("Isian aduan diperlukan.", 400);
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > max) {
      await reader.cancel();
      throw new ReservationError("Lampiran maksimal 2 MB.", 413);
    }
    chunks.push(value);
  }
  return new Response(Buffer.concat(chunks), { headers: { "Content-Type": request.headers.get("content-type") ?? "" } }).formData();
}

export async function complaintImage(file: FormDataEntryValue | null) {
  if (file === null || (file instanceof File && file.size === 0)) return null;
  if (!(file instanceof File) || file.size > 2097152) throw new ReservationError("Lampiran harus gambar maksimal 2 MB.", 413);
  try {
    const image = sharp(Buffer.from(await file.arrayBuffer()), { limitInputPixels: 16000000 });
    const { format } = await image.metadata();
    if (!format || !["jpeg", "png", "webp"].includes(format)) throw new Error();
    const bytes = await image.resize({ width: 1280, withoutEnlargement: true }).webp({ quality: 78 }).toBuffer();
    if (bytes.length > 2097152) throw new Error();
    return new Uint8Array(bytes);
  } catch {
    throw new ReservationError("Lampiran harus berupa JPG, PNG atau WEBP yang valid.", 400);
  }
}

export async function addGuestMessage(input: { reservation: string; owner: string; key: string; subject?: string; text: string; image: Uint8Array<ArrayBuffer> | null }) {
  await prisma.$transaction(async tx => {
    const own = await tx.$queryRaw<{ id_reservasi: string }[]>`SELECT id_reservasi FROM reservations
      WHERE id_reservasi = ${input.reservation} AND id_user = ${input.owner} FOR UPDATE`;
    if (!own.length) throw new ReservationError("Reservasi tidak ditemukan.", 404);
    const current = await tx.complaintTicket.findUnique({ where: { id_reservasi: input.reservation } });
    if (current) {
      const repeated = await tx.complaintMessage.findUnique({ where: { ticket_id_sender_id_request_key: {
        ticket_id: current.id, sender_id: input.owner, request_key: input.key,
      } } });
      if (repeated) {
        if (repeated.body !== input.text) throw new ReservationError("Kunci pengiriman sudah dipakai.");
        return;
      }
      if (current.status === "RESOLVED") throw new ReservationError("Tiket sudah selesai. Pengelola dapat membuka kembali tiket.");
    } else if (!input.subject) throw new ReservationError("Judul aduan diperlukan.", 400);
    const ticket = current ?? await tx.complaintTicket.create({ data: { id_reservasi: input.reservation, subject: input.subject! } });
    await tx.complaintMessage.create({ data: {
      ticket_id: ticket.id, request_key: input.key, sender_id: input.owner, body: input.text, from_admin: false,
      ...(input.image ? { attachment: { create: { image: input.image } } } : {}),
    } });
    await tx.complaintTicket.update({ where: { id: ticket.id }, data: { updated_at: new Date() } });
  });
}

export async function updateTicket(input: { id: string; admin: string; key: string; text?: string; status?: string; resolution?: string }) {
  await prisma.$transaction(async tx => {
    const ticket = await tx.complaintTicket.findUnique({ where: { id: input.id } });
    if (!ticket) throw new ReservationError("Tiket tidak ditemukan.", 404);
    await tx.$queryRaw`SELECT id_reservasi FROM reservations WHERE id_reservasi = ${ticket.id_reservasi} FOR UPDATE`;
    if (input.text) {
      await tx.complaintMessage.createMany({ data: { ticket_id: ticket.id, request_key: input.key,
        sender_id: input.admin, from_admin: true, body: input.text }, skipDuplicates: true });
    }
    if (input.status === "RESOLVED" && !input.resolution) throw new ReservationError("Isi ringkasan penyelesaian.", 400);
    const state = await tx.complaintTicket.findUniqueOrThrow({ where: { id: ticket.id }, select: { status: true, resolution: true } });
    const resolve = input.status === "RESOLVED" && (state.status !== "RESOLVED" || input.resolution !== state.resolution);
    await tx.complaintTicket.update({ where: { id: ticket.id }, data: {
      status: input.status, updated_at: new Date(),
      ...(resolve ? { resolution: input.resolution, resolved_by: input.admin, resolved_at: new Date() } : {}),
    } });
  });
}
