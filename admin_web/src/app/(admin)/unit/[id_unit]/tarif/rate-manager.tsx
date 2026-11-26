"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import BillBreakdown from "@/components/bill-breakdown";
import { unitRateSchema, type UnitRateInput } from "@/lib/rate-schema";
import type { PriceSnapshot } from "@/lib/price-breakdown";
import { formatRupiah } from "@/lib/format";
import { saveRate, deleteRate, previewPrice } from "./_actions";

export default function RateManager({ idUnit, rules }: { idUnit: string; rules: UnitRateInput[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [previewPending, startPreview] = useTransition();
  const [editing, setEditing] = useState(false);
  const [remove, setRemove] = useState<UnitRateInput | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [preview, setPreview] = useState<PriceSnapshot | null>(null);
  const defaults: UnitRateInput = { id_unit: idUnit, nama_tarif: "", tgl_mulai: "", tgl_selesai: "", harga_per_malam: 1, prioritas: 100, aktif: true };
  const form = useForm<UnitRateInput>({ resolver: zodResolver(unitRateSchema), defaultValues: defaults });
  function reset() { form.reset(defaults); setEditing(false); setError(null); }
  function submit(input: UnitRateInput) {
    startTransition(async () => {
      setError(null);
      try {
        const result = await saveRate(input);
        if (!result.ok) { setError(result.message); return; }
        toast.success("Tarif periode tersimpan"); reset(); setPreview(null); router.refresh();
      } catch { setError("Tidak dapat menyimpan tarif. Periksa koneksi lalu coba lagi."); }
    });
  }
  return <div className="space-y-6">
    <section className="rounded-xl border border-gray-200 bg-white p-5">
      <h2 className="mb-4 text-lg font-semibold">{editing ? "Edit tarif periode" : "Tambah tarif periode"}</h2>
      <form onSubmit={form.handleSubmit(submit)} className="space-y-4">
        <fieldset disabled={pending} className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          <label className="space-y-1 text-sm">Nama tarif<Input {...form.register("nama_tarif")} maxLength={60} /><span className="text-red-600">{form.formState.errors.nama_tarif?.message}</span></label>
          <label className="space-y-1 text-sm">Tanggal awal<Input type="date" {...form.register("tgl_mulai")} /><span className="text-red-600">{form.formState.errors.tgl_mulai?.message}</span></label>
          <label className="space-y-1 text-sm">Tanggal akhir (termasuk)<Input type="date" {...form.register("tgl_selesai")} /><span className="text-red-600">{form.formState.errors.tgl_selesai?.message}</span></label>
          <label className="space-y-1 text-sm">Tarif per malam (Rp)<Input type="number" min={1} max={2147483647} {...form.register("harga_per_malam", { valueAsNumber: true })} /><span className="text-red-600">{form.formState.errors.harga_per_malam?.message}</span></label>
          <label className="space-y-1 text-sm">Prioritas (1–1000)<Input type="number" min={1} max={1000} {...form.register("prioritas", { valueAsNumber: true })} /><span className="text-red-600">{form.formState.errors.prioritas?.message}</span></label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" {...form.register("aktif")} />Aktif</label>
        </fieldset>
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
        <div className="flex gap-2"><Button disabled={pending}>{pending ? "Menyimpan..." : "Simpan tarif"}</Button>{editing && <Button type="button" variant="outline" disabled={pending} onClick={reset}>Batalkan edit</Button>}</div>
      </form>
    </section>
    <section className="rounded-xl border border-gray-200 bg-white p-5">
      <h2 className="mb-4 text-lg font-semibold">Aturan tarif</h2>
      {!rules.length ? <p className="text-sm text-gray-500">Belum ada tarif khusus. Semua malam memakai tarif dasar.</p> : <div className="overflow-x-auto"><table className="w-full text-left text-sm">
        <thead><tr><th className="p-2">Nama / periode</th><th className="p-2">Per malam</th><th className="p-2">Prioritas</th><th className="p-2">Status</th><th className="p-2">Tindakan</th></tr></thead>
        <tbody>{rules.map((rule) => <tr key={rule.id_tarif} className="border-t border-gray-100">
          <td className="p-2">{rule.nama_tarif}<span className="block text-xs text-gray-500">{rule.tgl_mulai} s/d {rule.tgl_selesai}</span></td>
          <td className="p-2">{formatRupiah(rule.harga_per_malam)}</td><td className="p-2">{rule.prioritas}</td><td className="p-2">{rule.aktif ? "Aktif" : "Nonaktif"}</td>
          <td className="space-x-2 p-2"><Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => { form.reset(rule); setEditing(true); setError(null); }}>Edit</Button><Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => setRemove(rule)}>Hapus</Button></td>
        </tr>)}</tbody>
      </table></div>}
    </section>
    <section className="space-y-4 rounded-xl border border-gray-200 bg-white p-5">
      <h2 className="text-lg font-semibold">Simulasi rincian tagihan</h2>
      <p className="text-sm text-gray-500">Menghitung tarif saat ini tanpa membuat reservasi atau menahan slot.</p>
      <form className="flex flex-wrap items-end gap-3" onChange={() => { setPreview(null); setPreviewError(null); }} onSubmit={(event) => {
        event.preventDefault(); const data = new FormData(event.currentTarget); setPreview(null); setPreviewError(null);
        startPreview(async () => { try { const result = await previewPrice(idUnit, String(data.get("checkin")), String(data.get("checkout"))); if (result.ok) setPreview(result.price); else setPreviewError(result.message); } catch { setPreviewError("Tidak dapat menghitung harga. Silakan coba lagi."); } });
      }}>
        <label className="space-y-1 text-sm">Check-in<Input type="date" name="checkin" required disabled={previewPending} /></label>
        <label className="space-y-1 text-sm">Check-out<Input type="date" name="checkout" required disabled={previewPending} /></label>
        <Button disabled={previewPending}>{previewPending ? "Menghitung..." : "Hitung harga"}</Button>
      </form>
      {previewError && <p role="alert" className="text-sm text-red-600">{previewError}</p>}
      {preview && <BillBreakdown snapshot={preview} total={preview.total_tagihan} />}
    </section>
    <Dialog open={!!remove} onOpenChange={(open) => { if (!open && !pending) setRemove(null); }}>
      <DialogContent><DialogHeader><DialogTitle>Hapus tarif periode?</DialogTitle><DialogDescription>Tarif {remove?.nama_tarif} dihapus dari penawaran baru. Rincian pesanan yang sudah dibuat tetap tersimpan.</DialogDescription></DialogHeader>
        <DialogFooter><Button variant="outline" disabled={pending} onClick={() => setRemove(null)}>Batal</Button><Button disabled={pending} onClick={() => { if (!remove?.id_tarif) return; const id = remove.id_tarif; startTransition(async () => { try { const result = await deleteRate(idUnit, id); if (!result.ok) { toast.error(result.message); return; } reset(); setRemove(null); setPreview(null); router.refresh(); } catch { toast.error("Tidak dapat menghapus tarif. Silakan coba lagi."); } }); }}>{pending ? "Menghapus..." : "Hapus"}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  </div>;
}
