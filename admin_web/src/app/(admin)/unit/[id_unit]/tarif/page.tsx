import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import prisma from "@/lib/prisma";
import { isCurrentAdmin } from "@/lib/admin-access";
import { toDateOnly } from "@/lib/reservation-dates";
import { formatRupiah } from "@/lib/format";
import RateManager from "./rate-manager";

export default async function UnitRatesPage({ params }: { params: Promise<{ id_unit: string }> }) {
  if (!await isCurrentAdmin()) redirect("/login");
  const { id_unit } = await params;
  const unit = await prisma.unit.findUnique({ where: { id_unit }, include: { tarif_periode: { orderBy: [{ prioritas: "desc" }, { tgl_mulai: "asc" }] } } });
  if (!unit) notFound();
  const rules = unit.tarif_periode.map((rule) => ({
    id_tarif: rule.id_tarif, id_unit: rule.id_unit, nama_tarif: rule.nama_tarif,
    tgl_mulai: toDateOnly(rule.tgl_mulai), tgl_selesai: toDateOnly(rule.tgl_selesai),
    harga_per_malam: rule.harga_per_malam, prioritas: rule.prioritas, aktif: rule.aktif,
  }));
  return <div className="space-y-6">
    <Link href="/unit" className="text-sm text-[#1E3A8A] underline">Kembali ke Manajemen Unit</Link>
    <div className="space-y-3 rounded-xl border border-gray-200 bg-white p-5">
      <h1 className="text-2xl font-bold">Tarif Periode · {unit.nama_unit}</h1>
      <p>Tarif dasar: <strong>{formatRupiah(unit.harga_per_malam)} / malam</strong>. Ubah tarif dasar melalui Edit Unit.</p>
      <ul className="list-disc space-y-1 pl-5 text-sm text-gray-600">
        <li>Tanggal awal dan akhir tarif termasuk malam yang dikenai tarif khusus.</li>
        <li>Angka prioritas lebih besar didahulukan. Aturan aktif dengan prioritas sama tidak boleh bertumpuk.</li>
        <li>Tanpa aturan khusus, termasuk weekend biasa, tarif dasar berlaku. Tanggal checkout tidak ditagih.</li>
        <li>Perubahan tarif hanya berlaku untuk pesanan baru; tagihan pesanan yang sudah dibuat tetap.</li>
      </ul>
    </div>
    <RateManager idUnit={id_unit} rules={rules} />
  </div>;
}
