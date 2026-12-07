"use client";

import { RefreshCw, Send } from "lucide-react";
import { useRouter } from "next/navigation";
import { useActionState, useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ticketAction } from "./actions";

export function ChatTranscript({ children, lastMessage }: { children: ReactNode; lastMessage?: string }) {
  const transcript = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const list = transcript.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [lastMessage]);

  return <ol ref={transcript} tabIndex={0} aria-label="Percakapan aduan" className="max-h-[28rem] min-h-36 space-y-3 overflow-y-auto bg-slate-50 p-4 focus-visible:outline-2 focus-visible:outline-blue-800 sm:p-5">
    {children}
  </ol>;
}

export function RefreshChat() {
  const router = useRouter();
  const [pending, start] = useTransition();
  return <Button variant="outline" className="min-h-10" disabled={pending} onClick={() => start(() => router.refresh())}>
    <RefreshCw aria-hidden /> {pending ? "Memuat…" : "Muat pesan"}
  </Button>;
}

export function ReplyComposer({ id, initialKey }: { id: string; initialKey: string }) {
  const [draft, setDraft] = useState("");
  const [result, submit, pending] = useActionState(async (previous: Awaited<ReturnType<typeof ticketAction>>, data: FormData) => {
    data.set("key", previous.nextKey ?? initialKey);
    const next = await ticketAction(previous, data);
    if (next.ok) setDraft("");
    return { ...next, nextKey: next.nextKey ?? previous.nextKey };
  }, { ok: true, message: "", nextKey: initialKey });
  return <form action={submit} className="space-y-2 border-t border-slate-200 bg-white p-4">
    <input type="hidden" name="id" value={id} />
    <input type="hidden" name="status" value="" />
    <input type="hidden" name="resolution" value="" />
    <label className="grid gap-1.5 text-sm font-medium">
      Balasan untuk tamu
      <Textarea name="text" placeholder="Tulis pesan…" value={draft} onChange={event => setDraft(event.target.value)} rows={2} maxLength={2000} required readOnly={pending} />
    </label>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p role={result.ok ? "status" : "alert"} className={result.ok ? "text-sm text-emerald-800" : "text-sm text-red-800"}>{result.message}</p>
      <Button type="submit" className="ml-auto min-h-10" disabled={pending || !draft.trim()}><Send aria-hidden /> {pending ? "Mengirim…" : "Kirim balasan"}</Button>
    </div>
  </form>;
}
