"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { formatRupiah } from "@/lib/format";
import { updateCancellation } from "./actions";

type Operation = "approve" | "reject" | "complete" | "failed";
type Props = { id: string } & (
  { operation: Exclude<Operation, "approve"> } |
  { operation: "approve"; reservation: string; unit: string; stay: string; refund: number }
);
const labels: Record<Operation, string> = {
  approve: "Setujui dan batalkan",
  reject: "Tolak pengajuan",
  complete: "Tandai refund selesai",
  failed: "Catat kegagalan",
};

export function CancellationControl(props: Props) {
  const { id, operation } = props;
  const [open, setOpen] = useState(false);
  const [approvalReason, setApprovalReason] = useState("");
  const [result, submit, pending] = useActionState(async (_state: { ok: boolean; message: string } | null, form: FormData) => {
    const result = await updateCancellation({
      id, action: operation, reason: form.get("reason"),
      reference: form.get("reference"), transferred: form.get("transferred") === "on",
    });
    if (result.ok && operation === "approve") setOpen(false);
    return result;
  }, null);
  const fieldId = `${id}-${operation}`;
  const form = (
    <form action={submit} className={operation === "approve" ? "space-y-3" : "space-y-3 rounded-lg border p-3"}>
      {operation === "complete" ? (
        <>
          <label htmlFor={fieldId} className="block text-sm font-medium">Referensi pengembalian</label>
          <Input id={fieldId} name="reference" required minLength={3} maxLength={120} disabled={pending} />
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" name="transferred" className="mt-1" required disabled={pending} />
            Dana sesuai nominal di atas sudah saya kembalikan.
          </label>
        </>
      ) : (
        <>
          <label htmlFor={fieldId} className="block text-sm font-medium">
            {operation === "approve" ? "Alasan persetujuan" : operation === "reject" ? "Alasan penolakan" : "Alasan refund gagal"}
          </label>
          <Textarea
            id={fieldId}
            name="reason"
            required
            minLength={3}
            maxLength={500}
            rows={2}
            disabled={pending}
            {...(operation === "approve" ? { value: approvalReason, onChange: event => setApprovalReason(event.target.value) } : {})}
          />
        </>
      )}
      {result && <p role={result.ok ? "status" : "alert"} className={result.ok ? "text-sm text-green-800" : "text-sm text-red-800"}>{result.message}</p>}
      <div className="flex flex-wrap gap-2">
        {operation === "approve" && <DialogClose asChild><Button type="button" variant="outline" className="min-h-11" disabled={pending}>Kembali</Button></DialogClose>}
        <Button
          type="submit"
          variant={operation === "approve" ? "destructive" : operation === "complete" ? "default" : "outline"}
          className={operation === "approve" ? "min-h-11 bg-red-700 text-white hover:bg-red-800" : "min-h-11"}
          disabled={pending}
        >
          {pending ? "Menyimpan…" : labels[operation]}
        </Button>
      </div>
    </form>
  );

  if (props.operation !== "approve") return form;

  return (
    <Dialog open={open} onOpenChange={next => { if (!pending) setOpen(next); }}>
      <DialogTrigger asChild>
        <Button variant="outline" className="min-h-11 w-fit" aria-label={`Tinjau persetujuan ${props.reservation}`}>
          Tinjau persetujuan
        </Button>
      </DialogTrigger>
      <DialogContent showCloseButton={false} className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Setujui pembatalan {props.reservation}</DialogTitle>
          <DialogDescription>Reservasi akan dibatalkan dan tanggal menginap segera tersedia kembali.</DialogDescription>
        </DialogHeader>
        <dl className="space-y-2 text-sm text-slate-700 [overflow-wrap:anywhere]">
          <div><dt className="font-semibold">Unit dan jadwal yang dilepas</dt><dd>{props.unit} · {props.stay}</dd></div>
          <div>
            <dt className="font-semibold">Estimasi pengembalian</dt>
            <dd className="tabular-nums">{formatRupiah(props.refund)}</dd>
            <dd>{props.refund > 0 ? "Refund akan berstatus Diproses sampai pengembalian dicatat." : "Pembatalan ini tidak memerlukan pengembalian dana."}</dd>
          </div>
        </dl>
        {form}
      </DialogContent>
    </Dialog>
  );
}
