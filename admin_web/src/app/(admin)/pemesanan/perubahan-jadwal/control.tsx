"use client";

import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { reviewScheduleChange } from "./actions";

export function ScheduleControl({ id, reservation, action }: { id: string; reservation: string; action: "approve" | "reject" | "check" | "credit" }) {
  const [result, submit, pending] = useActionState(
    async (_previous: { ok: boolean; message: string } | null, form: FormData) =>
      reviewScheduleChange({ id, reservation, action, reason: form.get("reason"), reference: form.get("reference"), transferred: form.get("transferred") === "on" }), null,
  );
  const label = { approve: "Setujui perubahan", reject: "Tolak pengajuan", check: "Periksa pembayaran selisih", credit: "Catat pengembalian selisih" }[action];
  return (
    <form action={submit} className="space-y-2">
      {(action === "approve" || action === "reject") && <label className="block space-y-1 text-sm">
        <span>{action === "approve" ? "Alasan persetujuan" : "Alasan penolakan"}</span>
        <Textarea name="reason" required minLength={3} maxLength={500} rows={2} />
      </label>}
      {action === "credit" && <>
        <label className="block text-sm">Referensi pengembalian <Input name="reference" required minLength={3} maxLength={120} /></label>
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="transferred" required /> Selisih sesuai nominal sudah saya kembalikan.</label>
      </>}
      <Button type="submit" disabled={pending} variant={action === "approve" ? "default" : "outline"}>
        {pending ? "Memproses…" : label}
      </Button>
      {result && <p role={result.ok ? "status" : "alert"} className={result.ok ? "text-sm text-green-800" : "text-sm text-red-800"}>{result.message}</p>}
    </form>
  );
}
