import type { PriceSnapshot } from "@/lib/price-breakdown";
import { formatRupiah } from "@/lib/format";

export default function BillBreakdown({ snapshot, total }: { snapshot: PriceSnapshot | null; total: number }) {
  return (
    <div className="space-y-3 text-sm">
      {snapshot ? <>
        <p className="font-medium">{snapshot.jumlah_malam} malam · checkout tidak dihitung</p>
        <div className="max-h-64 overflow-auto rounded-lg border border-gray-200">
          <table className="w-full text-left">
            <thead className="sticky top-0 bg-gray-50"><tr><th className="p-2">Malam</th><th className="p-2">Tarif</th><th className="p-2 text-right">Subtotal</th></tr></thead>
            <tbody>{snapshot.rincian_malam.map((line) => <tr key={line.tanggal} className="border-t border-gray-100">
              <td className="p-2 whitespace-nowrap">{line.tanggal.split("-").reverse().join("/")}</td>
              <td className="p-2">{formatRupiah(line.tarif)}<span className="block text-xs text-gray-500">{line.nama_tarif}</span></td>
              <td className="p-2 text-right">{formatRupiah(line.subtotal)}</td>
            </tr>)}</tbody>
          </table>
        </div>
        <div className="flex justify-between"><span>Subtotal</span><span>{formatRupiah(snapshot.subtotal)}</span></div>
        {snapshot.diskon ? <div className="flex justify-between"><span>Potongan kupon</span><span>−{formatRupiah(snapshot.diskon)}</span></div> : null}
      </> : <p className="text-gray-500">Rincian tarif per malam tidak tersedia untuk pesanan lama. Total mengikuti tagihan saat pemesanan.</p>}
      <div className="flex justify-between gap-3 border-t border-gray-200 pt-2 font-bold"><span>Total tagihan</span><span>{formatRupiah(total)}</span></div>
    </div>
  );
}
