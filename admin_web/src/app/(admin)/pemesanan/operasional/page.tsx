import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import prisma from "@/lib/prisma";
import { isCurrentAdmin } from "@/lib/admin-access";
import { StageForm } from "@/components/stage-form";
import { AdminFlowNav } from "@/components/admin-flow-nav";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { toDateOnly } from "@/lib/reservation-dates";
import { calendarAction } from "./actions";

const wib = new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" });
const wibDay = new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeZone: "UTC" });
const wibDateKey = new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Jakarta", year: "numeric", month: "2-digit", day: "2-digit" });
export default async function OperationsPage({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  if (!await isCurrentAdmin()) redirect("/login");
  const { id } = await searchParams;
  const today = wibDateKey.format(new Date());
  const [units, blocks, orders, guests] = await Promise.all([
    prisma.unit.findMany({ orderBy: { nama_unit: "asc" }, select: { id_unit: true, nama_unit: true } }),
    prisma.unitBlock.findMany({ where: { released_at: null }, include: { unit: { select: { nama_unit: true } } },
      orderBy: { starts_on: "asc" }, take: 100 }),
    prisma.reservation.findMany({ where: { status_pesanan: "Selesai", ...(id ? { id_reservasi: id.slice(0, 10) } : { checkout_actual: null }) },
      include: { unit: { select: { nama_unit: true } }, user: { select: { nama_lengkap: true } },
        payment: { select: { status: true, needs_review: true, confirmed_at: true } } }, orderBy: { tgl_checkin: "asc" }, take: 50 }),
    prisma.user.findMany({ where: { role: "tamu" }, orderBy: { nama_lengkap: "asc" }, take: 100, select: { id_user: true, nama_lengkap: true } }),
  ]);
  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-2xl font-bold">Operasional menginap</h1>
        <p className="mt-1 text-sm text-slate-600">Cari reservasi, periksa status menginap, lalu catat kedatangan atau kepulangan tamu.</p>
      </header>
      <AdminFlowNav group="reservations" current="/pemesanan/operasional" />
      <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-lg font-semibold">Check-in dan check-out</h2>
        <form method="GET" className="flex flex-wrap items-end gap-2"><label className="grid min-w-0 gap-1 text-sm">Nomor reservasi <Input name="id" defaultValue={id ?? ""} placeholder="RES-000123" maxLength={10} /></label><Button type="submit" variant="outline">Cari reservasi</Button></form>
        {orders.length === 0 && <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">{id ? "Nomor reservasi terkonfirmasi tidak ditemukan." : "Belum ada reservasi terkonfirmasi yang perlu dicatat."}</p>}
        {orders.map(order => {
          const blocked = order.checkin_actual ? null : today < toDateOnly(order.tgl_checkin) ? "Check-in belum dibuka."
            : today >= toDateOnly(order.tgl_checkout) ? "Tanggal menginap sudah lewat."
            : order.source === "APP" && order.payment?.needs_review ? "Periksa transaksi sebelum mencatat check-in." : null;
          return <article key={order.id_reservasi} className="flex flex-wrap items-start justify-between gap-3 border-t py-3">
          <div className="min-w-0 space-y-1 text-sm">
            <h3 className="font-semibold break-words">{order.id_reservasi} · {order.unit.nama_unit} · {order.user.nama_lengkap}</h3>
            <p>Jadwal {wibDay.format(order.tgl_checkin)} – {wibDay.format(order.tgl_checkout)}</p>
            <p><span className="inline-block rounded-md bg-blue-50 px-2 py-1 font-medium text-blue-950">{order.checkout_actual ? "Selesai menginap" : order.checkin_actual ? "Sedang menginap" : "Menunggu kedatangan"}</span></p>
            <p className="text-slate-600">{order.source === "EXTERNAL" ? "Pesanan luar aplikasi · pembayaran belum tercatat" :
              order.payment?.status === "PAID" && order.payment.confirmed_at && !order.payment.needs_review ? "Pembayaran terverifikasi" : "Cek status pembayaran di Transaksi pembayaran"}</p>
            {order.checkin_actual && <p>Check-in tercatat {wib.format(order.checkin_actual)} WIB · {order.checkin_by}</p>}
            {order.checkout_actual && <p>Check-out tercatat {wib.format(order.checkout_actual)} WIB · {order.checkout_by}</p>}
            {order.operational_note && <p className="break-words">{order.operational_note}</p>}
          </div>
          {!order.checkout_actual && (blocked ? <p className="rounded-md bg-slate-100 px-2.5 py-1.5 text-sm text-slate-700">{blocked}</p> : <StageForm action={calendarAction} label={order.checkin_actual ? "Catat check-out" : "Catat check-in"}>
            <input type="hidden" name="operation" value={order.checkin_actual ? "out" : "in"} />
            <input type="hidden" name="id" value={order.id_reservasi} />
          </StageForm>)}
        </article>;
        })}
      </section>
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Kelola ketersediaan</h2>
        <div className="grid gap-3 xl:grid-cols-2">
        {(["block", "external"] as const).map(operation => (
          <details className="rounded-xl border bg-white p-4" key={operation}>
            <summary className="cursor-pointer font-semibold">{operation === "block" ? "Blokir tanggal pemeliharaan" : "Catat pesanan luar aplikasi"}</summary>
            <p className="mt-2 text-sm text-slate-600">{operation === "block" ? "Unit tidak bisa dipesan selama tanggal yang diblokir." : "Untuk pesanan dari telepon atau kanal lain. Gunakan ID akun tamu terdaftar. Pembayaran tidak otomatis tercatat."}</p>
            <StageForm className="mt-4 space-y-3" action={calendarAction} label={operation === "block" ? "Simpan blok" : "Catat pesanan"}>
              <input type="hidden" name="operation" value={operation} />
              <input type="hidden" name="key" value={randomUUID()} />
              <label className="block text-sm">Unit
                <select name="unit" required className="block w-full rounded-md border p-2">
                  <option value="">Pilih unit</option>
                  {units.map(unit => <option key={unit.id_unit} value={unit.id_unit}>{unit.nama_unit}</option>)}
                </select>
              </label>
              {operation === "external" && <label className="grid gap-1 text-sm">Akun tamu terdaftar
                <Input name="guest" list="guest-accounts" required maxLength={10} autoComplete="off" />
                <datalist id="guest-accounts">{guests.map(guest => <option key={guest.id_user} value={guest.id_user}>{guest.nama_lengkap}</option>)}</datalist>
                <span className="text-slate-600">Pilih dari saran nama atau masukkan ID akun tamu.</span>
              </label>}
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="grid min-w-0 gap-1 text-sm">{operation === "block" ? "Mulai diblokir" : "Tanggal check-in"} <Input name="tgl_checkin" type="date" required /></label>
                <label className="grid min-w-0 gap-1 text-sm">{operation === "block" ? "Tersedia kembali pada" : "Tanggal check-out"} <Input name="tgl_checkout" type="date" required /></label>
              </div>
              <label className="block text-sm">{operation === "block" ? "Alasan pemeliharaan" : "Catatan sumber pesanan"}
                <Textarea name="note" minLength={3} maxLength={500} required rows={2} />
              </label>
            </StageForm>
          </details>
        ))}
        </div>
      </section>
      <section className="space-y-3 rounded-xl border bg-white p-4">
        <h2 className="font-semibold">Blok unit aktif</h2>
        {blocks.length === 0 && <p className="text-sm">Belum ada blok.</p>}
        {blocks.map(block => <div key={block.id} className="flex flex-wrap items-center justify-between gap-3 border-t py-3">
          <p className="break-words">{block.unit.nama_unit} · {toDateOnly(block.starts_on)} – {toDateOnly(block.ends_on)} · {block.reason}</p>
          <StageForm action={calendarAction} label="Lepas blok"><input type="hidden" name="operation" value="release" /><input type="hidden" name="id" value={block.id} /></StageForm>
        </div>)}
      </section>
    </div>
  );
}
