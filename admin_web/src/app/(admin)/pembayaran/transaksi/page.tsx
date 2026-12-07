import Link from "next/link";
import { redirect } from "next/navigation";
import { isCurrentAdmin } from "@/lib/admin-access";
import { getPaymentMonitor } from "@/lib/payment-monitor";
import { paymentLabel } from "@/lib/payment-ledger";
import { midtransConfig } from "@/lib/midtrans";
import { formatRupiah } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { AdminFlowNav } from "@/components/admin-flow-nav";
import { periksaPembayaran } from "./actions";

const wib = (date: Date | null) => date ? new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" }).format(date) + " WIB" : "Belum tersedia";
const methodLabels: Record<string, string> = { bank_transfer: "Virtual account", transfer_manual: "Transfer rekening", credit_card: "Kartu" };
const reasons: Record<string, string> = {
  SLOT_REALLOCATED: "Unit sudah dialokasikan kepada pesanan lain. Dana tercatat; jangan menggeser pesanan tersebut.",
  PAID_AFTER_HOLD_OR_TIME_UNKNOWN: "Pembayaran melewati tenggat atau waktu bayar belum dapat dibuktikan.",
  PAID_TIME_INVALID: "Waktu pembayaran provider tidak konsisten dan memerlukan pemeriksaan.",
  CHECKOUT_REFERENCE_MISSING: "Provider sudah mengenali transaksi, tetapi referensi checkout belum tersimpan. Periksa transaksi yang sama; jangan membuat tagihan lain.",
  UNRESOLVED_AT_EXPIRY: "Hold berakhir sebelum status pembayaran dapat dipastikan.",
  UNIT_UNAVAILABLE: "Dana masuk, tetapi unit tidak tersedia.",
  PROVIDER_STATE_REQUIRES_REVIEW: "Status atau pemeriksaan risiko provider memerlukan peninjauan.",
  PROVIDER_REVERSAL_REQUIRES_REVIEW: "Provider melaporkan perubahan dana. Proses refund otomatis belum tersedia.",
};
type Payment = Awaited<ReturnType<typeof getPaymentMonitor>>[number];

function PaymentAction({ payment }: { payment: Payment }) {
  return payment.channel === "MIDTRANS" ?
    <form action={periksaPembayaran}>
      <input type="hidden" name="id_reservasi" value={payment.id_reservasi} />
      <Button variant="outline" className="min-h-10" type="submit" aria-label={`Periksa pembayaran ${payment.id_reservasi}`}>Periksa status</Button>
    </form> :
    <Button variant="outline" asChild className="min-h-10"><Link href="/dasbor#verifikasi-pembayaran">Lihat antrean bukti</Link></Button>;
}

function reviewMessage(payment: Payment) {
  return reasons[payment.review_reason ?? ""] ?? "Periksa transaksi pada dasbor Midtrans sebelum mengambil keputusan.";
}

export default async function TransaksiPage({ searchParams }: { searchParams: Promise<{ review?: string; hasil?: string }> }) {
  if (!await isCurrentAdmin()) redirect("/login");
  const params = await searchParams;
  const rows = await getPaymentMonitor(params.review === "1");
  return <div className="space-y-6">
    <header className="space-y-3">
      <h1 className="text-2xl font-bold text-gray-900">Transaksi pembayaran</h1>
      <p className="max-w-3xl text-sm text-slate-600">Lihat dana yang tercatat dan transaksi yang perlu diperiksa. Untuk mencatat kedatangan atau kepulangan tamu, buka Operasional menginap.</p>
    </header>
    <AdminFlowNav group="payments" current="/pembayaran/transaksi" />
    <section className="space-y-3" aria-label="Daftar transaksi">
      <nav className="flex flex-wrap gap-3" aria-label="Filter transaksi">
        <Button variant={params.review === "1" ? "outline" : "default"} asChild><Link aria-current={params.review !== "1" ? "page" : undefined} href="/pembayaran/transaksi">Semua transaksi</Link></Button>
        <Button variant={params.review === "1" ? "default" : "outline"} asChild><Link aria-current={params.review === "1" ? "page" : undefined} href="/pembayaran/transaksi?review=1">Perlu pemeriksaan</Link></Button>
        <Button variant="outline" asChild><Link href="/dasbor#verifikasi-pembayaran">Verifikasi bukti transfer</Link></Button>
      </nav>
      {!midtransConfig().enabled && <p className="text-sm text-gray-700">Pembuatan pembayaran Midtrans sandbox belum aktif. Pembayaran manual tetap tersedia.</p>}
      {params.hasil && <p role="status" className="text-sm text-gray-700">{params.hasil === "belum-terhubung" ? "Provider belum dapat dihubungi. Data yang tersimpan tetap dipertahankan; coba kembali nanti." : "Status terbaru yang tersedia sudah dibaca. Pemeriksaan berulang dibatasi agar tidak bertumpuk."}</p>}
    </section>
    <div className="space-y-3 lg:hidden">
      {rows.length === 0 && <p className="rounded-xl border bg-white p-4 text-sm text-slate-600">Belum ada transaksi untuk filter ini.</p>}
      {rows.map(payment => <article key={payment.id_payment} className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div><h2 className="font-semibold">{payment.id_reservasi}</h2><p className="text-sm text-slate-600">{payment.reservation.unit.nama_unit}</p></div>
          <p className="font-bold tabular-nums">{formatRupiah(payment.expected_amount)}</p>
        </div>
        <div>
          <p className="font-medium">{paymentLabel(payment)}</p>
          <p className="text-sm text-slate-600">{payment.channel === "MANUAL" ? "Transfer manual" : "Midtrans"} · {payment.reservation.status_pesanan === "Selesai" ? "Reservasi terkonfirmasi" : payment.reservation.status_pesanan}</p>
          {payment.needs_review && <p className="mt-2 rounded-md bg-amber-50 p-2 text-sm text-amber-950">{reviewMessage(payment)}</p>}
        </div>
        <PaymentAction payment={payment} />
        <details className="text-sm text-slate-700">
          <summary className="cursor-pointer py-2 font-medium text-blue-900">Waktu dan referensi transaksi</summary>
          <dl className="space-y-2 break-all">
            <div><dt className="font-medium">Metode</dt><dd>{payment.payment_method ? methodLabels[payment.payment_method] ?? payment.payment_method : "Belum dipilih"}</dd></div>
            <div><dt className="font-medium">Waktu pembayaran</dt><dd>{payment.legacy && !payment.paid_at ? "Waktu historis tidak tersedia" : wib(payment.paid_at)}</dd></div>
            <div><dt className="font-medium">Terakhir diperiksa</dt><dd>{wib(payment.last_checked_at)}</dd></div>
            {payment.provider_order_id && <div><dt className="font-medium">Nomor pesanan provider</dt><dd>{payment.provider_order_id}</dd></div>}
            {payment.provider_transaction_id && <div><dt className="font-medium">Identitas transaksi provider</dt><dd>{payment.provider_transaction_id}</dd></div>}
          </dl>
        </details>
      </article>)}
    </div>
    <div role="region" aria-label="Tabel transaksi pembayaran" tabIndex={0} className="hidden overflow-x-auto rounded-xl border border-gray-200 bg-white lg:block">
      <table className="w-full min-w-[900px] text-left text-sm">
        <caption className="sr-only">Seratus transaksi terbaru, termasuk pembayaran yang memerlukan pemeriksaan</caption>
        <thead className="border-b bg-gray-50 text-gray-700"><tr>{["Reservasi", "Jalur / metode", "Nominal", "Identitas provider", "Pembayaran / reservasi", "Waktu", "Tindakan"].map((title) => <th key={title} scope="col" className="p-4 font-semibold">{title}</th>)}</tr></thead>
        <tbody>{rows.map((p) => <tr key={p.id_payment} className="border-b align-top last:border-0">
          <th scope="row" className="p-4 font-medium"><span className="whitespace-nowrap">{p.id_reservasi}</span><p className="mt-1 font-normal text-gray-600">{p.reservation.unit.nama_unit}</p></th>
          <td className="p-4">{p.channel === "MANUAL" ? "Transfer manual" : "Midtrans sandbox"}<p className="mt-1 text-gray-600">{p.payment_method ? methodLabels[p.payment_method] ?? p.payment_method : "Metode belum dipilih"}</p></td>
          <td className="p-4 font-semibold whitespace-nowrap">{formatRupiah(p.expected_amount)}</td>
          <td className="max-w-60 p-4"><p className="break-all">{p.provider_order_id ?? "—"}</p><p className={`mt-2 text-gray-600 ${p.provider_transaction_id ? "break-all" : ""}`}>{p.provider_transaction_id ?? "Transaksi provider belum tersedia"}</p></td>
          <td className="max-w-80 p-4"><p className="font-semibold">{paymentLabel(p)}</p><p className="mt-1">{p.reservation.status_pesanan === "Selesai" ? "Reservasi terkonfirmasi" : p.reservation.status_pesanan}</p>
            {p.needs_review && <p className="mt-2 text-amber-900">{reviewMessage(p)}</p>}
          </td>
          <td className="p-4"><p>{p.channel === "MANUAL" ? "Disetujui" : "Dibayar"}: {p.legacy && !p.paid_at ? "Waktu historis tidak tersedia" : wib(p.paid_at)}</p><p className="mt-2 text-gray-600">Terakhir diperiksa: {wib(p.last_checked_at)}</p></td>
          <td className="p-4"><PaymentAction payment={p} /></td>
        </tr>)}{rows.length === 0 && <tr><td colSpan={7} className="p-8 text-center text-gray-600">Belum ada transaksi untuk filter ini.</td></tr>}</tbody>
      </table>
    </div>
    <p className="text-sm text-gray-600">Menampilkan maksimal 100 transaksi terbaru. Pemasukan mencatat dana yang tervalidasi sekali per reservasi, termasuk dana yang perlu diperiksa. Periode laporan tetap mengikuti tanggal checkout; biaya provider belum diperhitungkan.</p>
  </div>;
}
