import { randomUUID } from "node:crypto";
import { ArrowLeft, MessageSquareText, Paperclip } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { currentAdminId } from "@/lib/admin-access";
import { activityProfiles } from "@/lib/activity-profiles";
import { complaintMessages } from "@/lib/complaints";
import { ActivityAvatar } from "@/components/activity-avatar";
import { Button } from "@/components/ui/button";
import { StageForm } from "@/components/stage-form";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { ticketAction } from "./actions";
import { ChatTranscript, RefreshChat, ReplyComposer } from "./chat-controls";

const labels: Record<string, string> = { OPEN: "Terbuka", IN_PROGRESS: "Ditangani", RESOLVED: "Selesai" };
const wib = new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" });
const guest = { nama_lengkap: true, foto_profil: true } as const;

export default async function TicketsPage({ searchParams }: { searchParams: Promise<{ id?: string; page?: string }> }) {
  const adminId = await currentAdminId();
  if (!adminId) redirect("/login");
  const params = await searchParams;
  const page = /^\d{1,4}$/.test(params.page ?? "") ? Math.max(1, Number(params.page)) : 1;
  const [list, ticket] = await Promise.all([
    prisma.complaintTicket.findMany({ orderBy: [{ updated_at: "desc" }, { id: "desc" }], skip: (page - 1) * 25, take: 26,
      select: { id: true, subject: true, status: true, id_reservasi: true,
        reservation: { select: { user: { select: guest } } },
        messages: { orderBy: [{ created_at: "desc" }, { id: "desc" }], take: 1, select: { body: true, from_admin: true } },
      } }),
    z.uuid().safeParse(params.id).success ? prisma.complaintTicket.findUnique({ where: { id: params.id },
      include: { messages: complaintMessages, reservation: { select: { user: { select: guest } } } } }) : null,
  ]);
  const members = await activityProfiles(ticket?.messages.map(message => message.sender_id) ?? []);
  const messages = ticket?.messages.toReversed() ?? [];
  return <div className="space-y-4">
    <header>
      <h1 className="text-2xl font-bold sm:text-3xl">Percakapan aduan</h1>
      <p className="mt-1 text-sm text-slate-600">Balas pesan tamu dan kelola penyelesaian per reservasi.</p>
    </header>
    <div className="grid min-w-0 items-start gap-4 xl:grid-cols-[minmax(15rem,1fr)_minmax(0,2fr)]">
      <section aria-label="Daftar aduan" className={cn("min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white", ticket && "hidden xl:block")}>
        <h2 className="border-b border-slate-200 px-4 py-3 font-semibold">Daftar percakapan</h2>
        {list.length === 0 && <p className="p-4 text-sm text-slate-600">Percakapan muncul saat tamu mengirim aduan.</p>}
        <ul className="divide-y divide-slate-200">
          {list.slice(0, 25).map(item => {
            const sender = item.reservation.user;
            const latest = item.messages[0];
            return <li key={item.id}>
              <Link href={`?id=${item.id}&page=${page}`} aria-current={item.id === ticket?.id ? "page" : undefined}
                className={cn("flex min-w-0 gap-3 p-3 hover:bg-slate-50 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-800", item.id === ticket?.id && "bg-blue-50")}>
                <ActivityAvatar name={sender.nama_lengkap} image={sender.foto_profil} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{sender.nama_lengkap}</span>
                  <span className="block truncate text-sm text-slate-700">{item.subject}</span>
                  {latest && <span className="block truncate text-sm text-slate-600">{latest.from_admin && "Pengelola: "}{latest.body}</span>}
                  <span className="mt-1 block text-xs text-slate-600">{item.id_reservasi} · {labels[item.status]}</span>
                </span>
              </Link>
            </li>;
          })}
        </ul>
        {(page > 1 || list.length > 25) && <nav aria-label="Halaman aduan" className="flex flex-wrap gap-2 border-t border-slate-200 p-3">
          {page > 1 && <Button variant="outline" asChild><Link href={`?page=${page - 1}`}>Sebelumnya</Link></Button>}
          {list.length > 25 && <Button variant="outline" asChild><Link href={`?page=${page + 1}`}>Berikutnya</Link></Button>}
        </nav>}
      </section>
      {ticket ? <section className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white">
        <header className="space-y-3 border-b border-slate-200 p-4">
          <Button variant="ghost" asChild className="min-h-10 xl:hidden"><Link href={`?page=${page}`}><ArrowLeft aria-hidden /> Daftar aduan</Link></Button>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <ActivityAvatar name={ticket.reservation.user.nama_lengkap} image={ticket.reservation.user.foto_profil} />
              <div className="min-w-0">
                <h2 className="font-bold break-words">{ticket.subject}</h2>
                <p className="text-sm text-slate-600">{ticket.reservation.user.nama_lengkap} · {ticket.id_reservasi}</p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-md bg-blue-50 px-2 py-1 text-sm font-semibold text-blue-900">{labels[ticket.status]}</span>
              <RefreshChat />
            </div>
          </div>
        </header>
        <ChatTranscript key={`transcript-${ticket.id}`} lastMessage={messages.at(-1)?.id}>
          {messages.length === 0 && <li className="text-sm text-slate-600">Belum ada pesan.</li>}
          {messages.map(message => {
            const senderId = message.sender_id.trim();
            const actor = members.get(senderId);
            const role = message.from_admin ? "Pengelola" : "Tamu";
            const name = senderId === adminId.trim() ? `Anda · ${role}` : actor ? `${actor.name} · ${role}` : role;
            return <li key={message.id} className={cn("flex", message.from_admin ? "justify-end" : "justify-start")}>
            <article className={cn("min-w-0 max-w-[90%] rounded-xl border p-3 sm:max-w-[78%]", message.from_admin ? "border-blue-200 bg-blue-100 text-blue-950" : "border-slate-200 bg-white text-slate-950")}>
              <p className="text-xs font-semibold">{name}</p>
              <p className="mt-1 whitespace-pre-wrap [overflow-wrap:anywhere]">{message.body}</p>
              {message.attachment && <a className="mt-1 inline-flex min-h-9 items-center gap-1.5 text-sm font-medium text-blue-900 underline" href={`/api/tickets/attachments/${message.id}`} target="_blank" rel="noreferrer"><Paperclip className="size-4" aria-hidden /> Lihat lampiran</a>}
              <time dateTime={message.created_at.toISOString()} className="mt-1.5 block text-right text-xs text-slate-600">{wib.format(message.created_at)} WIB</time>
            </article>
          </li>;
          })}
        </ChatTranscript>
        <ReplyComposer key={`reply-${ticket.id}`} id={ticket.id} initialKey={randomUUID()} />
        <details className="space-y-3 border-t border-slate-200 p-4">
          <summary className="cursor-pointer font-semibold text-blue-950">Ubah status atau catat penyelesaian</summary>
          {ticket.status === "RESOLVED" && ticket.resolution && <p className="rounded-lg bg-emerald-50 p-3 text-sm break-words text-emerald-900">Penyelesaian: {ticket.resolution}{ticket.resolved_at && ` · ${wib.format(ticket.resolved_at)} WIB`}</p>}
          <StageForm action={ticketAction} label="Simpan status">
            <input type="hidden" name="id" value={ticket.id} /><input type="hidden" name="key" value={randomUUID()} /><input type="hidden" name="text" value="" />
            <label className="grid gap-1.5 text-sm">Status aduan
              <select name="status" required defaultValue="" className="w-fit max-w-full rounded-md border p-2">
                <option value="" disabled>Pilih status</option>{Object.entries(labels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select>
            </label>
            <label className="grid gap-1.5 text-sm">Ringkasan penyelesaian <Textarea name="resolution" rows={2} maxLength={500} />
              <span className="text-slate-600">Isi saat menandai aduan selesai. Ringkasan terlihat oleh tamu.</span>
            </label>
          </StageForm>
        </details>
      </section> : <div className="hidden min-h-64 flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-slate-300 bg-white p-5 text-center text-slate-600 xl:flex">
        <MessageSquareText aria-hidden className="size-7 text-blue-900" />
        {params.id ? "Percakapan tidak ditemukan. Pilih aduan dari daftar." : "Pilih aduan untuk melihat dan membalas pesan tamu."}
      </div>}
    </div>
  </div>;
}
