"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, Eye } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { formatRupiah } from "@/lib/format";
import type { PriceSnapshot } from "@/lib/price-breakdown";
import BillBreakdown from "@/components/bill-breakdown";
import { setujuiReservasi, tolakReservasi } from "../_actions";

export type ReservasiPending = {
  id_reservasi: string;
  nama_tamu: string;
  nama_unit: string;
  tgl_checkin: string;
  tgl_checkout: string;
  total_tagihan: number;
  rincian_harga: PriceSnapshot | null;
  bukti_bayar: string | null;
};

type ConfirmAction = {
  type: "setujui" | "tolak";
  reservasi: ReservasiPending;
};

type Props = {
  data: ReservasiPending[];
  unitLabel: string;
};

export default function TabelVerifikasiPembayaran({ data, unitLabel }: Props) {
  const router = useRouter();
  const [confirmAction, setConfirmAction] = useState<ConfirmAction | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null);
  const [isPending, startTransition] = useTransition();

  function review(type: ConfirmAction["type"], reservasi: ReservasiPending) {
    setFeedback(null);
    setConfirmAction({ type, reservasi });
  }

  function handleConfirm() {
    if (!confirmAction) return;
    const { type, reservasi } = confirmAction;

    startTransition(async () => {
      try {
        const result = type === "setujui"
          ? await setujuiReservasi(reservasi.id_reservasi)
          : await tolakReservasi(reservasi.id_reservasi);
        setFeedback(result);
        if (result.ok) {
          setConfirmAction(null);
          router.refresh();
        }
      } catch {
        setFeedback({ ok: false, message: "Keputusan belum dapat disimpan. Coba lagi." });
      }
    });
  }

  return (
    <section id="verifikasi-pembayaran" aria-labelledby="judul-verifikasi" tabIndex={-1} className="rounded-xl border bg-white">
      <header className="space-y-1 border-b px-4 py-3 sm:px-6">
        <h2 id="judul-verifikasi" className="text-lg font-bold text-slate-950">Verifikasi Pembayaran</h2>
        <p className="text-sm text-slate-600">{unitLabel} · Antrean diperbarui otomatis</p>
        {feedback?.ok && <p role="status" className="text-sm font-medium text-emerald-800">{feedback.message}</p>}
      </header>
      {data.length === 0 ? (
        <p className="px-4 py-4 text-sm text-slate-700 sm:px-6">Tidak ada pembayaran yang perlu diverifikasi.</p>
      ) : (
        <ul className="divide-y">
          {data.map((row) => (
            <li key={row.id_reservasi} className="grid min-w-0 gap-3 px-4 py-4 sm:px-6 md:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
              <div className="min-w-0 space-y-1 text-sm text-slate-700 [overflow-wrap:anywhere]">
                <h3 className="font-semibold text-slate-950">{row.id_reservasi} · {row.nama_unit}</h3>
                <p>{row.nama_tamu}</p>
                <p>{row.tgl_checkin} – {row.tgl_checkout}</p>
              </div>
              <div className="min-w-0 text-sm">
                <p className="font-semibold tabular-nums text-slate-950 [overflow-wrap:anywhere]">{formatRupiah(row.total_tagihan)}</p>
                <details className="group mt-1">
                  <summary className="flex min-h-11 cursor-pointer items-center gap-1 text-[#1E3A8A] underline underline-offset-4">
                    <ChevronDown aria-hidden className="size-4 group-open:rotate-180" /> Rincian tagihan
                  </summary>
                  <BillBreakdown snapshot={row.rincian_harga} total={row.total_tagihan} />
                </details>
              </div>
              <div className="flex flex-wrap items-start gap-2 md:col-span-2 xl:col-span-1">
                {row.bukti_bayar ? (
                  <Button asChild variant="outline" className="min-h-11">
                    <a href={row.bukti_bayar} target="_blank" rel="noopener noreferrer">
                      <Eye aria-hidden /> Lihat bukti<span className="sr-only"> {row.id_reservasi} (tab baru)</span>
                    </a>
                  </Button>
                ) : <span className="text-sm text-slate-600">Bukti belum tersedia</span>}
                <Button className="min-h-11" onClick={() => review("setujui", row)}>
                  Setujui<span className="sr-only"> pembayaran {row.id_reservasi}</span>
                </Button>
                <Button variant="outline" className="min-h-11 text-red-800" onClick={() => review("tolak", row)}>
                  Tolak<span className="sr-only"> pembayaran {row.id_reservasi}</span>
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <Dialog
        open={confirmAction !== null}
        onOpenChange={(open) => !open && !isPending && setConfirmAction(null)}
      >
        <DialogContent showCloseButton={false} className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {confirmAction?.type === "setujui"
                ? "Setujui pembayaran transfer"
                : "Tolak pembayaran transfer"}
            </DialogTitle>
            <DialogDescription className="pt-2">
              {confirmAction?.type === "setujui" ? (
                <>
                  Reservasi <strong>{confirmAction?.reservasi.id_reservasi}</strong>{" "}
                  atas nama <strong>{confirmAction?.reservasi.nama_tamu}</strong> akan terkonfirmasi.
                </>
              ) : (
                <>
                  Reservasi <strong>{confirmAction?.reservasi.id_reservasi}</strong>{" "}
                  akan dibatalkan dan slot tanggalnya kembali tersedia untuk
                  tamu lain.
                </>
              )}
            </DialogDescription>
          </DialogHeader>
          {confirmAction && <dl className="space-y-2 text-sm text-slate-700">
            <div><dt className="font-semibold">Unit dan jadwal</dt><dd>{confirmAction.reservasi.nama_unit} · {confirmAction.reservasi.tgl_checkin} – {confirmAction.reservasi.tgl_checkout}</dd></div>
            <div><dt className="font-semibold">Total tagihan</dt><dd>{formatRupiah(confirmAction.reservasi.total_tagihan)}</dd></div>
          </dl>}
          {feedback && !feedback.ok && <p role="alert" className="text-sm text-red-800">{feedback.message}</p>}
          <DialogFooter>
            <Button
              variant="outline"
              className="min-h-11"
              onClick={() => setConfirmAction(null)}
              disabled={isPending}
            >
              Batal
            </Button>
            <Button
              variant={confirmAction?.type === "tolak" ? "destructive" : "default"}
              className={confirmAction?.type === "tolak" ? "min-h-11 bg-red-700 text-white hover:bg-red-800" : "min-h-11"}
              onClick={handleConfirm}
              disabled={isPending}
            >
              {isPending ? "Menyimpan…" : confirmAction?.type === "setujui" ? "Setujui pembayaran" : "Tolak pembayaran"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
