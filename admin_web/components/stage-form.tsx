"use client";

import { useActionState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";

export type StageResult = { ok: boolean; message: string };

export function StageForm({ action, label, children, className = "space-y-3" }: {
  action: (state: StageResult, form: FormData) => Promise<StageResult>;
  label: string; children: ReactNode; className?: string;
}) {
  const [result, submit, pending] = useActionState(action, { ok: true, message: "" });
  return (
    <form action={submit} className={className}>
      {children}
      <Button type="submit" disabled={pending}>{pending ? "Memproses…" : label}</Button>
      {result.message && <p role={result.ok ? "status" : "alert"} className={result.ok ? "text-sm text-green-800" : "text-sm text-red-800"}>{result.message}</p>}
    </form>
  );
}
