import { CalendarDays, CheckCircle2, Home, Search } from "lucide-react";
import { activeScheduleHold } from "@/lib/schedule-slots";

import prisma from "@/lib/prisma";
import { readStoredPrice } from "@/lib/price-breakdown";
import { formatRupiah } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { AdminFlowNav } from "@/components/admin-flow-nav";
import PemesananView from "./_components/pemesanan-view";

type PemesananPageProps = {
  searchParams: Promise<{
    dari?: string;
    sampai?: string;
    kategori?: string;
  }>;
};

const KATEGORI_FILTER = ["Semua", "Rumah Utama", "Kamar Luar"] as const;

function toInputDate(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function parseInputDate(value: string | undefined, fallback: Date) {
  if (!value) return fallback;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return fallback;

  const [, year, month, day] = match;
  const parsed = new Date(Number(year), Number(month) - 1, Number(day));
  if (Number.isNaN(parsed.getTime())) return fallback;
  return parsed;
}

function startOfNextDay(date: Date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + 1);
}

function formatTanggalIndonesia(date: Date) {
  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(date);
}

export default async function PemesananPage({
  searchParams,
}: PemesananPageProps) {
  const params = await searchParams;
  const today = new Date();
  const defaultDari = new Date(today.getFullYear(), today.getMonth(), 1);
  const defaultSampai = new Date(today.getFullYear(), today.getMonth() + 1, 0);
  let dari = parseInputDate(params.dari, defaultDari);
  let sampai = parseInputDate(params.sampai, defaultSampai);

  if (dari > sampai) {
    [dari, sampai] = [sampai, dari];
  }

  const selectedKategori = KATEGORI_FILTER.includes(
    params.kategori as (typeof KATEGORI_FILTER)[number]
  )
    ? params.kategori
    : "Semua";

  const [units, reservations, holds, blocks] = await Promise.all([
    prisma.unit.findMany({
      where:
        selectedKategori === "Semua"
          ? undefined
          : { kategori: selectedKategori },
      orderBy: { id_unit: "asc" },
      select: { id_unit: true, nama_unit: true, kategori: true },
    }),
    prisma.reservation.findMany({
      where: {
        status_pesanan: "Selesai",
        tgl_checkin: { lt: startOfNextDay(sampai) },
        tgl_checkout: { gt: dari },
        unit:
          selectedKategori === "Semua"
            ? undefined
            : { kategori: selectedKategori },
      },
      orderBy: { tgl_checkin: "asc" },
      include: {
        user: { select: { nama_lengkap: true, no_telepon: true } },
        unit: { select: { nama_unit: true } },
      },
    }),
    prisma.scheduleChange.findMany({
      where: {
        ...activeScheduleHold(), new_checkin: { lt: startOfNextDay(sampai) }, new_checkout: { gt: dari },
        reservation: { status_pesanan: "Selesai", ...(selectedKategori === "Semua" ? {} : { unit: { kategori: selectedKategori } }) },
      },
      include: { reservation: { include: { user: { select: { nama_lengkap: true, no_telepon: true } }, unit: { select: { nama_unit: true } } } } },
    }),
    prisma.unitBlock.findMany({
      where: {
        released_at: null, starts_on: { lt: startOfNextDay(sampai) }, ends_on: { gt: dari },
        ...(selectedKategori === "Semua" ? {} : { unit: { kategori: selectedKategori } }),
      }, include: { unit: { select: { nama_unit: true } } },
    }),
  ]);

  const events = reservations.map((r) => ({
    id_reservasi: r.id_reservasi,
    id_unit: r.id_unit,
    nama_unit: r.unit.nama_unit,
    nama_tamu: r.user.nama_lengkap,
    no_telepon: r.user.no_telepon,
    tgl_checkin: r.tgl_checkin,
    tgl_checkout: r.tgl_checkout,
    total_tagihan: r.total_tagihan,
    rincian_harga: readStoredPrice(r.rincian_harga),
    status_pesanan: r.status_pesanan,
    source: r.source,
    note: r.operational_note,
    stay: r.checkout_actual ? "Selesai menginap" : r.checkin_actual ? "Sedang menginap" : null,
  }));
  for (const hold of holds) {
    events.push({
      id_reservasi: hold.id_reservasi, id_unit: hold.reservation.id_unit,
      nama_unit: hold.reservation.unit.nama_unit, nama_tamu: hold.reservation.user.nama_lengkap,
      no_telepon: hold.reservation.user.no_telepon, tgl_checkin: hold.new_checkin, tgl_checkout: hold.new_checkout,
      total_tagihan: hold.new_total, rincian_harga: readStoredPrice(hold.new_price), status_pesanan: "Ditahan untuk perubahan",
      source: "HOLD", note: null, stay: null,
    });
  }
  for (const block of blocks) {
    events.push({ id_reservasi: block.id, id_unit: block.id_unit, nama_unit: block.unit.nama_unit,
      nama_tamu: "Pemeliharaan", no_telepon: "", tgl_checkin: block.starts_on, tgl_checkout: block.ends_on,
      total_tagihan: 0, rincian_harga: null, status_pesanan: "Blok pemeliharaan", source: "BLOCK", note: block.reason, stay: null });
  }

  const totalPendapatan = reservations.reduce(
    (sum, reservation) => sum + reservation.total_tagihan,
    0
  );
  const unitTerpakai = new Set(reservations.map((r) => r.id_unit)).size;

  const summaryItems = [
    {
      label: "Reservasi Terkonfirmasi",
      value: reservations.length,
      icon: CheckCircle2,
      helper: "Masuk kalender",
      className: "bg-[#10B981]/10 text-[#10B981] border-[#10B981]/20",
    },
    {
      label: "Unit Terpakai",
      value: unitTerpakai,
      icon: Home,
      helper: `Dari ${units.length} unit`,
      className: "bg-[#1E3A8A]/5 text-[#1E3A8A] border-[#1E3A8A]/20",
    },
    {
      label: "Nilai tagihan reservasi",
      value: formatRupiah(totalPendapatan),
      icon: CalendarDays,
      helper: "Tagihan tercatat pada kalender",
      className: "bg-[#3B82F6]/10 text-[#3B82F6] border-[#3B82F6]/20",
    },
  ];

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-slate-950 sm:text-3xl">Pemesanan</h1>
      <AdminFlowNav group="reservations" current="/pemesanan" />
      <div className="rounded-xl border border-slate-200 bg-white p-4">

        <details>
          <summary className="cursor-pointer py-1 text-sm font-semibold text-blue-950">Ubah rentang tanggal atau kategori</summary>
        <form
          method="GET"
          className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto]"
        >
          <label className="space-y-1.5">
            <span className="text-sm font-medium text-gray-700">
              Dari Tanggal
            </span>
            <input
              type="date"
              name="dari"
              defaultValue={toInputDate(dari)}
              className="h-10 w-full rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-900 outline-none transition-colors focus:border-[#1E3A8A] focus:ring-3 focus:ring-[#1E3A8A]/10"
            />
          </label>

          <label className="space-y-1.5">
            <span className="text-sm font-medium text-gray-700">
              Sampai Tanggal
            </span>
            <input
              type="date"
              name="sampai"
              defaultValue={toInputDate(sampai)}
              className="h-10 w-full rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-900 outline-none transition-colors focus:border-[#1E3A8A] focus:ring-3 focus:ring-[#1E3A8A]/10"
            />
          </label>

          <label className="space-y-1.5">
            <span className="text-sm font-medium text-gray-700">
              Kategori Unit
            </span>
            <select
              name="kategori"
              defaultValue={selectedKategori}
              className="h-10 w-full rounded-lg border border-gray-200 bg-white px-3 text-sm text-gray-900 outline-none transition-colors focus:border-[#1E3A8A] focus:ring-3 focus:ring-[#1E3A8A]/10"
            >
              {KATEGORI_FILTER.map((kategori) => (
                <option key={kategori} value={kategori}>
                  {kategori}
                </option>
              ))}
            </select>
          </label>

          <div className="flex items-end">
            <Button
              type="submit"
              className="w-full bg-[#1E3A8A] text-white hover:bg-[#162d6e] lg:w-auto"
            >
              <Search size={16} className="mr-2" />
              Tampilkan
            </Button>
          </div>
        </form>
        </details>

        <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-gray-600">
          <CalendarDays size={16} className="text-[#1E3A8A]" />
          <span>
            Periode kalender{" "}
            <strong className="text-gray-900">
              {formatTanggalIndonesia(dari)}
            </strong>{" "}
            s/d{" "}
            <strong className="text-gray-900">
              {formatTanggalIndonesia(sampai)}
            </strong>
            {selectedKategori !== "Semua" ? (
              <>
                {" "}
                | Kategori:{" "}
                <strong className="text-gray-900">{selectedKategori}</strong>
              </>
            ) : null}
          </span>
        </div>

      </div>

      <PemesananView units={units} events={events} />

      <div className="grid gap-3 md:grid-cols-3">
          {summaryItems.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.label}
                className="rounded-xl border border-slate-200 bg-white p-4"
              >
                <div
                  className={`mb-3 flex h-10 w-10 items-center justify-center rounded-lg border ${item.className}`}
                >
                  <Icon size={18} />
                </div>
                <p className="text-lg font-bold text-gray-900">{item.value}</p>
                <p className="text-sm text-gray-600">{item.label}</p>
                <p className="text-xs text-gray-500">{item.helper}</p>
              </div>
            );
          })}
      </div>
    </div>
  );
}
