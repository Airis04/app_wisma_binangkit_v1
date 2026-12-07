"use client";

import { Building2, Eye, EyeOff } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import type { RefundDestination } from "@/lib/refund-destination";

const unavailable = "Rekening tujuan belum dapat dibuka. Coba lagi.";

export function RefundDestinationPanel({ id, last4, canReveal }: {
  id: string;
  last4: string | null;
  canReveal: boolean;
}) {
  const [destination, setDestination] = useState<RefundDestination | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const revealed = canReveal ? destination : null;

  async function reveal() {
    if (loading) return;
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`/api/admin/cancellations/${id}/refund-destination`, { cache: "no-store" });
      const result = await response.json() as { data?: RefundDestination; message?: string };
      if (!response.ok || !result.data) {
        setError(result.message ?? unavailable);
        return;
      }
      setDestination(result.data);
    } catch {
      setError(unavailable);
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="space-y-2 rounded-lg border border-blue-200 bg-blue-50/60 p-4 text-sm">
      <h3 className="flex items-center gap-2 font-semibold text-blue-950">
        <Building2 aria-hidden className="size-4 shrink-0" /> Rekening tujuan refund
      </h3>
      {last4 ? (
        <>
          {revealed ? (
            <dl className="grid gap-2 sm:grid-cols-3">
              <div className="min-w-0"><dt className="text-slate-600">Bank</dt><dd className="font-semibold [overflow-wrap:anywhere]">{revealed.bank_name}</dd></div>
              <div className="min-w-0"><dt className="text-slate-600">Nomor rekening</dt><dd className="font-semibold tabular-nums [overflow-wrap:anywhere]">{revealed.account_number}</dd></div>
              <div className="min-w-0"><dt className="text-slate-600">Nama pemilik rekening</dt><dd className="font-semibold [overflow-wrap:anywhere]">{revealed.account_holder}</dd></div>
            </dl>
          ) : (
            <p className="text-slate-700">Rekening berakhiran <span className="font-semibold tabular-nums">{last4}</span></p>
          )}
          {canReveal && (
            <Button type="button" variant="outline" className="min-h-11 w-fit" disabled={loading}
              onClick={revealed ? () => setDestination(null) : reveal}>
              {revealed ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
              {loading ? "Memuat rekening…" : revealed ? "Sembunyikan rekening" : "Lihat rekening tujuan"}
            </Button>
          )}
        </>
      ) : (
        <p className="text-slate-700">Pengajuan ini belum memiliki rekening tujuan. Konfirmasi rekening dengan tamu sebelum mengirim dana.</p>
      )}
      {error && canReveal && <p role="alert" className="text-red-800">{error}</p>}
    </section>
  );
}
