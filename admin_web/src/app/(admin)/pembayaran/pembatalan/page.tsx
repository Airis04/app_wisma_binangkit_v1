import Link from "next/link";
import { redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { AdminFlowNav } from "@/components/admin-flow-nav";
import { isCurrentAdmin } from "@/lib/admin-access";
import { cancellationLabel } from "@/lib/cancellation-service";
import { cancellationPolicy } from "@/lib/refund-policy";
import { formatRupiah } from "@/lib/format";
import prisma from "@/lib/prisma";
import { CancellationControl } from "./controls";
import { RefundDestinationPanel } from "./refund-destination-panel";

const date = (value: Date) => new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeZone: "UTC" }).format(value);
const wib = (value: Date) => new Intl.DateTimeFormat("id-ID", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta",
}).format(value) + " WIB";
const PAGE_SIZE = 24;

export default async function PembatalanPage({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  if (!await isCurrentAdmin()) redirect("/login");
  const { page: rawPage } = await searchParams;
  const page = /^\d{1,5}$/.test(rawPage ?? "") ? Math.max(1, Number(rawPage)) : 1;
  const policy = await cancellationPolicy(prisma);
  const requests = await prisma.cancellationRequest.findMany({
    orderBy: [{ created_at: "desc" }, { id_request: "desc" }],
    skip: (page - 1) * PAGE_SIZE,
    take: PAGE_SIZE + 1,
    include: {
      refund: true,
      refund_destination: { select: { account_last4: true } },
      reservation: { select: {
        tgl_checkin: true, tgl_checkout: true, status_pesanan: true,
        user: { select: { nama_lengkap: true } },
        unit: { select: { nama_unit: true } },
        payment: { select: { channel: true, status: true, needs_review: true, confirmed_at: true } },
      } },
    },
  });
  return (
    <div className="space-y-5">
      <header>
        <h1 className="text-2xl font-bold">Pembatalan dan refund</h1>
        <p className="mt-1 max-w-3xl text-sm text-slate-600">Tinjau pengajuan terlebih dahulu. Jika disetujui, tanggal dilepas. Kembalikan dana sesuai nominal di luar aplikasi, lalu catat hasilnya di sini.</p>
      </header>
      <AdminFlowNav group="payments" current="/pembayaran/pembatalan" />
      {policy.state !== "active" && <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-950">
        {policy.state === "invalid" ? "Pengaturan pembatalan perlu diperbaiki." : "Kebijakan pembatalan belum aktif di database ini."}{" "}
        Tinjau pengaturannya melalui <Link className="underline" href="/kebijakan">Kebijakan</Link>.
      </p>}
      {requests.length === 0 && <p className="rounded-lg border bg-white p-4">Belum ada pengajuan di halaman ini.</p>}
      {requests.slice(0, PAGE_SIZE).map(item => {
        const order = item.reservation;
        const refund = item.refund;
        const payment = order.payment;
        const stay = `${date(order.tgl_checkin)} – ${date(order.tgl_checkout)}`;
        return (
          <article key={item.id_request} className="space-y-4 rounded-xl border bg-white p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="font-semibold">{item.id_reservasi} · {order.unit.nama_unit}</h2>
                <p className="text-sm text-gray-600">{order.user.nama_lengkap} · {stay}</p>
                <p className="text-sm text-gray-600">Reservasi {order.status_pesanan === "Selesai" ? "terkonfirmasi" : order.status_pesanan.toLowerCase()}</p>
              </div>
              <span className={item.status === "PENDING" || refund?.status === "PROCESSING" ? "rounded-md bg-amber-100 px-2.5 py-1 text-sm font-medium text-amber-950" : "rounded-md bg-slate-100 px-2.5 py-1 text-sm font-medium text-slate-900"}>{cancellationLabel(item)}</span>
            </div>
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              <div><dt className="font-medium">Alasan tamu</dt><dd className="whitespace-pre-wrap break-words">{item.guest_reason}</dd></div>
              <div><dt className="font-medium">Jadwal pengajuan</dt><dd>Masuk {wib(item.created_at)}<br />Check-in {wib(item.checkin_at)}</dd></div>
              <div><dt className="font-medium">Pembayaran terverifikasi saat pengajuan</dt>
                <dd>{formatRupiah(item.paid_amount)} · {payment?.channel === "MIDTRANS" ? "Midtrans" : "Transfer manual"}</dd>
                {(!payment?.confirmed_at || payment.status !== "PAID" || payment.needs_review) &&
                  <dd className="text-amber-900">Status pembayaran terkini perlu diperiksa.</dd>}
              </div>
              <div><dt className="font-medium">Estimasi refund</dt>
                <dd>{formatRupiah(item.estimated_refund)} · {item.refund_bps / 100}% dari biaya menginap {formatRupiah(item.lodging_amount)}</dd>
                <dd>{item.policy} · periode mendadak {item.window_hours} jam.</dd>
              </div>
              {item.decision_reason && <div><dt className="font-medium">Keputusan {item.decided_at && wib(item.decided_at)}</dt>
                <dd>{item.status === "APPROVED" ? "Disetujui" : "Ditolak"} oleh {item.decided_by}</dd>
                <dd className="whitespace-pre-wrap break-words">{item.decision_reason}</dd></div>}
              {refund && <div><dt className="font-medium">Catatan refund · {formatRupiah(refund.amount)}</dt>
                {refund.completed_at && <dd className="break-words">Dicatat {wib(refund.completed_at)} oleh {refund.completed_by}. Referensi {refund.external_reference}.</dd>}
                {refund.failed_at && <dd className="break-words">Kegagalan terakhir {wib(refund.failed_at)} oleh {refund.failed_by}. {refund.failure_reason}</dd>}
              </div>}
            </dl>
            {item.estimated_refund > 0 && (item.status === "PENDING" || refund) && (
              <RefundDestinationPanel id={item.id_request}
                last4={item.refund_destination?.account_last4 ?? null}
                canReveal={refund?.status === "PROCESSING" || refund?.status === "FAILED"} />
            )}
            {item.status === "PENDING" && <div className="grid items-start gap-3 md:grid-cols-2">
              <CancellationControl id={item.id_request} operation="approve" reservation={item.id_reservasi}
                unit={order.unit.nama_unit} stay={stay} refund={item.estimated_refund} />
              <CancellationControl id={item.id_request} operation="reject" />
            </div>}
            {refund && refund.status !== "COMPLETED" && <div className="grid gap-3 md:grid-cols-2">
              <CancellationControl id={item.id_request} operation="complete" />
              <CancellationControl id={item.id_request} operation="failed" />
            </div>}
          </article>
        );
      })}
      <nav aria-label="Halaman pengajuan" className="flex gap-2">
        {page > 1 && <Button variant="outline" asChild><Link href={`?page=${page - 1}`}>Sebelumnya</Link></Button>}
        {requests.length > PAGE_SIZE && <Button variant="outline" asChild><Link href={`?page=${page + 1}`}>Berikutnya</Link></Button>}
      </nav>
    </div>
  );
}
