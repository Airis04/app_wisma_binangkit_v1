import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatRupiah } from "@/lib/format";
import type { ReportFilter, StageReport } from "@/lib/stage2-reports";

const shortDate = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", timeZone: "UTC" });
const longDate = new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeZone: "UTC" });
const number = new Intl.NumberFormat("id-ID");
const percent = (value: number | null) => value == null ? "Tidak ada kapasitas" :
  `${value.toLocaleString("id-ID", { maximumFractionDigits: 1 })}%`;

export function formatReportPeriod(filter: ReportFilter) {
  return `${longDate.format(new Date(filter.dari))} – ${longDate.format(new Date(filter.sampai))} WIB`;
}

export function ReportFilterForm({ filter, units }: { filter: ReportFilter; units: { id_unit: string; nama_unit: string }[] }) {
  return <form method="GET" className="grid items-end gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto]">
    <label className="grid min-w-0 gap-1.5 text-sm font-medium">Dari tanggal WIB <Input name="dari" type="date" className="h-11 min-w-0" required defaultValue={filter.dari} /></label>
    <label className="grid min-w-0 gap-1.5 text-sm font-medium">Sampai tanggal WIB <Input name="sampai" type="date" className="h-11 min-w-0" required defaultValue={filter.sampai} /></label>
    <label className="grid min-w-0 gap-1.5 text-sm font-medium">Unit
      <select name="unit" defaultValue={filter.unit ?? ""} className="h-11 w-full min-w-0 rounded-md border bg-white px-3">
        <option value="">Semua unit</option>{units.map(unit => <option key={unit.id_unit} value={unit.id_unit}>{unit.nama_unit}</option>)}
      </select>
    </label>
    <Button type="submit" className="min-h-11">Terapkan filter</Button>
  </form>;
}

function DailyTrend({ daily }: { daily: StageReport["daily"] }) {
  const peak = Math.max(0, ...daily.map(day => day.arrivals));
  return <div className="min-w-0 space-y-3">
    <div>
      <h3 className="font-semibold text-slate-950">Tren reservasi harian</h3>
      <p className="text-sm text-slate-600">Jumlah reservasi menurut tanggal check-in terjadwal</p>
    </div>
    {peak === 0 ? <p className="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-4 py-5 text-sm text-slate-700">
      Tidak ada check-in terjadwal pada periode ini.
    </p> : <div role="region" aria-label="Grafik reservasi harian, dapat digulir" tabIndex={0} className="overflow-x-auto rounded-lg bg-slate-50 p-3 focus-visible:outline-2 focus-visible:outline-blue-800">
      <div className="flex gap-2">
        <div className="flex h-24 shrink-0 flex-col justify-between text-xs tabular-nums text-slate-600" aria-hidden>
          <span>{peak}</span><span>0</span>
        </div>
        <div className="flex flex-1">
          {daily.map(day => <div key={day.day} title={`${longDate.format(new Date(day.day))} · ${day.arrivals} reservasi`} className="flex min-w-9 flex-1 flex-col items-center gap-1.5 text-center">
            <div className="flex h-24 w-full items-end justify-center border-b border-slate-300 px-1" aria-hidden>
              <div className="w-full max-w-7 rounded-t bg-[#1E3A8A]" style={{ height: `${day.arrivals / peak * 100}%` }} />
            </div>
            <span className="px-0.5 text-[0.7rem] leading-tight text-slate-700">{shortDate.format(new Date(day.day))}</span>
          </div>)}
        </div>
      </div>
    </div>}
    <details className="rounded-md border border-slate-200 px-3 py-2 text-sm">
      <summary className="cursor-pointer py-1 font-medium text-blue-900">Lihat tabel harian</summary>
      <div role="region" aria-label="Data reservasi per hari" tabIndex={0} className="mt-2 overflow-x-auto">
        <table className="w-full min-w-86 text-left tabular-nums">
          <thead className="bg-slate-50"><tr><th className="p-2">Tanggal WIB</th><th className="p-2 text-right">Check-in</th><th className="p-2 text-right">Terisi / kapasitas</th><th className="p-2 text-right">Okupansi</th></tr></thead>
          <tbody>{daily.map(day => <tr key={day.day} className="border-t">
            <th scope="row" className="p-2 font-medium">{longDate.format(new Date(day.day))}</th>
            <td className="p-2 text-right">{day.arrivals}</td><td className="p-2 text-right">{day.occupied} / {day.capacity}</td>
            <td className="p-2 text-right">{percent(day.occupancy)}</td>
          </tr>)}</tbody>
        </table>
      </div>
    </details>
  </div>;
}

function UnitBreakdown({ units }: { units: StageReport["units"] }) {
  if (!units.length) return <p className="text-sm text-slate-600">Tidak ada unit pada filter ini.</p>;
  return <div role="region" aria-label="Data okupansi per unit" tabIndex={0} className="overflow-x-auto">
    <table className="w-full min-w-86 text-left text-sm tabular-nums">
      <thead className="bg-slate-50"><tr><th className="p-2.5">Unit</th><th className="p-2.5 text-right">Reservasi</th><th className="p-2.5 text-right">Terisi / kapasitas</th><th className="p-2.5 text-right">Okupansi</th></tr></thead>
      <tbody>{units.map(unit => <tr key={unit.id} className="border-t">
        <th scope="row" className="p-2.5 font-medium">{unit.name}</th><td className="p-2.5 text-right">{unit.reservations}</td>
        <td className="p-2.5 text-right">{unit.occupied} / {unit.capacity}</td><td className="p-2.5 text-right">{percent(unit.occupancy)}</td>
      </tr>)}</tbody>
    </table>
  </div>;
}

export function ReservationMetrics({ report, compact = false }: { report: StageReport; compact?: boolean }) {
  return <section className="min-w-0 space-y-5 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
    <div>
      <h2 className="text-lg font-bold text-slate-950">Reservasi dan okupansi</h2>
      <p className="mt-1 text-sm text-slate-600">{formatReportPeriod(report.filter)} · {report.unitLabel}</p>
    </div>
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(13rem,0.8fr)_minmax(0,2fr)]">
      <dl className="space-y-3 rounded-lg bg-blue-50/70 p-4 text-slate-900">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <dt className="text-sm font-medium">Okupansi terjadwal</dt>
          <dd className={report.occupancy == null ? "text-sm font-medium" : "text-2xl font-bold tabular-nums text-blue-950"}>{percent(report.occupancy)}</dd>
        </div>
        {report.occupancy != null && <div className="h-2 overflow-hidden rounded-full bg-blue-200" aria-hidden>
          <div className="h-full rounded-full bg-[#1E3A8A]" style={{ width: `${Math.min(100, report.occupancy)}%` }} />
        </div>}
        <div className="flex flex-wrap justify-between gap-2 text-sm">
          <dt>Malam terisi / kapasitas</dt><dd className="font-semibold tabular-nums">{number.format(report.occupied)} / {number.format(report.capacity)}</dd>
        </div>
        <div className="flex flex-wrap justify-between gap-2 border-t border-blue-200 pt-3 text-sm">
          <dt>Reservasi terkonfirmasi</dt><dd className="font-semibold tabular-nums">{number.format(report.reservations)}</dd>
        </div>
      </dl>
      <DailyTrend daily={report.daily} />
    </div>
    {compact ?
      <details className="rounded-md border border-slate-200 px-3 py-2 text-sm">
        <summary className="cursor-pointer py-1 font-medium text-blue-900">Rincian per unit</summary>
        <div className="mt-2"><UnitBreakdown units={report.units} /></div>
      </details> : <div className="space-y-2">
        <h3 className="font-semibold text-slate-950">Rincian per unit</h3>
        <UnitBreakdown units={report.units} />
      </div>}
  </section>;
}

function FinanceRows({ rows }: { rows: StageReport["finance"]["recognized"] }) {
  return <dl className="divide-y divide-slate-200">
    {rows.map(({ label, amount }) => <div key={label} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 py-2.5 text-sm">
      <dt className="text-slate-700">{label}</dt><dd className="font-semibold tabular-nums text-slate-950">{formatRupiah(amount)}</dd>
    </div>)}
  </dl>;
}

export function ReportMetrics({ report }: { report: StageReport }) {
  return <>
    <ReservationMetrics report={report} />
    <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
      <h2 className="text-lg font-bold text-slate-950">Keuangan periode</h2>
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div>
          <h3 className="font-semibold">Pembayaran dan pengembalian selesai</h3>
          <FinanceRows rows={report.finance.recognized.slice(0, -1)} />
          <div className="mt-2 rounded-lg bg-blue-50 px-3"><FinanceRows rows={report.finance.recognized.slice(-1)} /></div>
        </div>
        <div className="rounded-lg bg-amber-50/70 p-4">
          <h3 className="font-semibold text-amber-950">Pengembalian masih diproses</h3>
          <p className="mt-1 text-sm text-amber-950">Nilai ini baru mengurangi pemasukan setelah pengembalian selesai dicatat.</p>
          <FinanceRows rows={report.finance.pending} />
        </div>
      </div>
      <details className="text-sm text-slate-700">
        <summary className="cursor-pointer py-2 font-medium text-blue-900">Cara menghitung laporan</summary>
        <ul className="ml-5 list-disc space-y-1">{report.notes.map(note => <li key={note}>{note}</li>)}</ul>
      </details>
    </section>
  </>;
}
