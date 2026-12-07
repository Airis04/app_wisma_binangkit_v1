import Link from "next/link";
import { redirect } from "next/navigation";
import { isCurrentAdmin } from "@/lib/admin-access";
import prisma from "@/lib/prisma";
import { formatRupiah } from "@/lib/format";
import { readStoredPrice } from "@/lib/price-breakdown";
import { scheduleLabel, scheduleStatus } from "@/lib/schedule-service";
import BillBreakdown from "@/components/bill-breakdown";
import { AdminFlowNav } from "@/components/admin-flow-nav";
import { Button } from "@/components/ui/button";
import { ScheduleControl } from "./control";
import { schedulePolicy } from "@/lib/stage2-policies";

const date = new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeZone: "UTC" });
const wib = new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" });
const perPage = 24;

export default async function SchedulePage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  if (!await isCurrentAdmin()) redirect("/login");
  const rawPage = (await searchParams).page ?? "";
  const page = /^\d{1,5}$/.test(rawPage) ? Math.max(1, Number(rawPage)) : 1;
  const policy = await schedulePolicy(prisma);
  const changes = await prisma.scheduleChange.findMany({
    orderBy: [{ created_at: "desc" }, { id: "desc" }], skip: (page - 1) * perPage, take: perPage + 1,
    include: { reservation: { include: { user: { select: { nama_lengkap: true } }, unit: { select: { nama_unit: true } },
      payment: { select: { status: true, channel: true, needs_review: true, confirmed_at: true } } } },
      decision_events: { orderBy: { id: "desc" }, take: 15, select: { id: true, status: true, actor_id: true, reason: true, total: true, created_at: true } },
    },
  });
  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-bold">Perubahan jadwal</h1>
        <p className="mt-1 max-w-3xl text-sm text-slate-600">Bandingkan jadwal dan tarif, lalu setujui atau tolak pengajuan tamu. Jika perlu bayar selisih, jadwal lama berlaku sampai pembayaran terverifikasi.</p>
      </header>
      <AdminFlowNav group="reservations" current="/pemesanan/perubahan-jadwal" />
      {!policy && <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-950">
        Kebijakan perubahan jadwal belum aktif di database ini. Tinjau pengaturannya melalui <Link className="underline" href="/kebijakan">Kebijakan</Link>.
      </p>}
      {changes.length === 0 && <p className="rounded-xl border bg-white p-5 text-slate-600">Pengajuan tamu akan muncul di sini setelah dikirim dari Detail Pesanan.</p>}
      {changes.slice(0, perPage).map(change => {
        const diff = change.new_total - change.old_total;
        const state = scheduleStatus(change);
        const payment = change.reservation.payment;
        return (
          <article key={change.id} className="space-y-4 rounded-xl border bg-white p-4 sm:p-5">
            <header className="flex flex-wrap items-start justify-between gap-2">
              <div><h2 className="font-semibold">{change.id_reservasi} · {change.reservation.unit.nama_unit}</h2>
                <p className="text-sm text-gray-600">{change.reservation.user.nama_lengkap}</p></div>
              <span className={state === "PENDING" || state === "AWAITING_PAYMENT" ? "rounded-md bg-amber-100 px-2 py-1 text-sm font-medium text-amber-950" : "rounded-md bg-slate-100 px-2 py-1 text-sm font-medium"}>{scheduleLabel(change)}</span>
            </header>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="min-w-0 rounded-lg bg-slate-50 p-3"><h3 className="font-semibold">Jadwal lama</h3><p>{date.format(change.old_checkin)} – {date.format(change.old_checkout)}</p>
                <BillBreakdown snapshot={readStoredPrice(change.old_price)} total={change.old_total} /></div>
              <div className="min-w-0 rounded-lg bg-blue-50 p-3"><h3 className="font-semibold">Jadwal diajukan</h3><p>{date.format(change.new_checkin)} – {date.format(change.new_checkout)}</p>
                <BillBreakdown snapshot={readStoredPrice(change.new_price)} total={change.new_total} /></div>
            </div>
            {change.decision_events.length > 0 && <details className="text-sm">
              <summary className="cursor-pointer font-medium">Riwayat keputusan dan tarif</summary>
              <ul className="mt-2 space-y-1">
                {change.decision_events.map(event => <li key={event.id.toString()} className="break-words">
                  {wib.format(event.created_at)} WIB · {event.status} · {formatRupiah(event.total)}
                  {event.actor_id && ` · ${event.actor_id}`}{event.reason && ` · ${event.reason}`}
                </li>)}
              </ul>
            </details>}
            <div className="space-y-1 text-sm">
              <p>Pembayaran awal {payment?.status === "PAID" && payment.confirmed_at && !payment.needs_review ? "terverifikasi" : "perlu diperiksa"} · {payment?.channel === "MIDTRANS" ? "Midtrans" : "transfer manual"}</p>
              <p className="font-semibold text-blue-950">{diff === 0 ? "Tarif sama · tanpa biaya tambahan" : diff < 0 ? `Tarif turun ${formatRupiah(-diff)}` : `Tagihan selisih ${formatRupiah(diff)}`}</p>
              {state === "PENDING" && <p className="text-slate-600">Periksa kedua jadwal sebelum memutuskan pengajuan.</p>}
              {diff < 0 && !change.credit_amount && <p className="text-amber-900">
                {policy?.lowerPrice === "REFUND_DIFFERENCE" ? "Persetujuan membuat catatan pengembalian selisih." : "Menunggu kebijakan pengembalian selisih dari pemilik."}
              </p>}
              {change.credit_amount && <p>Pengembalian selisih {formatRupiah(change.credit_amount)} · {change.credit_completed_at
                ? `dicatat ${wib.format(change.credit_completed_at)} WIB oleh ${change.credit_by}, referensi ${change.credit_reference}` : "diproses"}</p>}
              {change.deadline && <p>Tenggat pembayaran selisih {wib.format(change.deadline)} WIB</p>}
              {change.provider_order_id && <p className="break-all">Referensi Midtrans {change.provider_order_id}</p>}
              {change.received_at && <p>Dana diterima {wib.format(change.received_at)} WIB{change.review_reason ? " · perlu pemeriksaan admin" : ""}</p>}
              {change.decision_reason && <p className="break-words">Keputusan oleh {change.decided_by} · {change.decision_reason}</p>}
            </div>
            {["PENDING", "REQUOTE", "AWAITING_PAYMENT"].includes(state) && <div className="grid gap-4 sm:grid-cols-2">
              {state === "PENDING" && <ScheduleControl id={change.id} reservation={change.id_reservasi} action="approve" />}
              <ScheduleControl id={change.id} reservation={change.id_reservasi} action="reject" />
            </div>}
            {change.provider_order_id && !change.received_at && <ScheduleControl id={change.id} reservation={change.id_reservasi} action="check" />}
            {change.credit_amount && !change.credit_completed_at && <ScheduleControl id={change.id} reservation={change.id_reservasi} action="credit" />}
          </article>
        );
      })}
      <nav aria-label="Halaman perubahan jadwal" className="flex gap-2">
        {page > 1 && <Button asChild variant="outline"><Link href={`?page=${page - 1}`}>Sebelumnya</Link></Button>}
        {changes.length > perPage && <Button asChild variant="outline"><Link href={`?page=${page + 1}`}>Berikutnya</Link></Button>}
      </nav>
    </div>
  );
}
