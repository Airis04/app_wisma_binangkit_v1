import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import prisma from "@/lib/prisma";
import { currentAdminId } from "@/lib/admin-access";
import { defaultReportFilter, getStageReport, ongoingExportJobs, readReportFilter } from "@/lib/stage2-reports";
import { formatReportPeriod, ReportFilterForm, ReportMetrics } from "@/components/stage-report-view";
import { StageForm } from "@/components/stage-form";
import { requestExport } from "./actions";

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ dari?: string; sampai?: string; unit?: string }> }) {
  const admin = await currentAdminId();
  if (!admin) redirect("/login");
  const params = await searchParams;
  const initial = defaultReportFilter();
  const selection = readReportFilter({ ...initial, ...params, unit: params.unit || undefined });
  const filter = selection?.filter ?? initial;
  const [report, units, exports] = await Promise.all([
    getStageReport(filter),
    prisma.unit.findMany({ select: { id_unit: true, nama_unit: true }, orderBy: { nama_unit: "asc" } }),
    prisma.reportExport.findMany({ where: { admin_id: admin }, orderBy: { created_at: "desc" }, take: 20,
      select: { id: true, format: true, filter: true, status: true, created_at: true } }),
  ]);
  const jobs = await ongoingExportJobs(exports.filter(row => row.status === "QUEUED").map(row => row.id));
  const checkedAt = new Date();
  return <div className="space-y-4">
    <header className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold sm:text-3xl">Laporan reservasi dan keuangan</h1>
        <p className="mt-1 text-sm text-slate-600">{formatReportPeriod(filter)} · {report.unitLabel}</p>
      </div>
      <div className="rounded-xl border border-slate-200 bg-white p-4"><ReportFilterForm filter={filter} units={units} /></div>
      {!selection && <p role="alert" className="mt-2 text-sm text-red-800">Filter tidak valid. Menampilkan periode bulan ini.</p>}
    </header>
    <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50 p-4">
      <div>
        <h2 className="font-semibold text-blue-950">Ekspor laporan</h2>
        <p className="mt-1 text-sm text-slate-700">PDF dan Excel mengikuti periode dan unit di atas.</p>
        {exports.length > 0 && <a href="#riwayat-ekspor" className="inline-flex min-h-9 items-center text-sm font-medium text-blue-900 underline">Lihat riwayat ekspor</a>}
      </div>
      <div className="flex flex-wrap gap-3">
        {(["PDF", "XLSX"] as const).map(format => <StageForm action={requestExport} label={format === "XLSX" ? "Buat Excel" : "Buat PDF"} key={format}>
          <input type="hidden" name="id" value={randomUUID()} /><input type="hidden" name="format" value={format} />
          <input type="hidden" name="dari" value={filter.dari} /><input type="hidden" name="sampai" value={filter.sampai} />
          <input type="hidden" name="unit" value={filter.unit ?? ""} />
        </StageForm>)}
      </div>
    </section>
    <ReportMetrics report={report} />
    <section id="riwayat-ekspor" className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
      <h2 className="font-semibold">Riwayat ekspor</h2>
      <form method="GET">
        <input type="hidden" name="dari" value={filter.dari} /><input type="hidden" name="sampai" value={filter.sampai} />
        {filter.unit && <input type="hidden" name="unit" value={filter.unit} />}
        <button type="submit" className="rounded-md border px-3 py-2 text-sm">Muat ulang status ekspor</button>
      </form>
      {exports.length === 0 && <p className="text-sm">Belum ada ekspor.</p>}
      {exports.map(row => {
        const saved = readReportFilter(row.filter)?.filter;
        const job = jobs.get(row.id);
        const progress = row.status === "FAILED" ? "Gagal dibuat"
          : job?.lease_until && job.lease_until > checkedAt ? "Sedang diproses"
          : job && job.attempts > 0 && job.available_at > checkedAt ? "Dalam antrean · menunggu percobaan ulang"
          : "Dalam antrean";
        const unitLabel = saved?.unit ? (units.find(unit => unit.id_unit === saved.unit)?.nama_unit ?? saved.unit) : "Semua unit";
        const formatLabel = row.format === "XLSX" ? "Excel" : row.format;
        return <div key={row.id} className="flex flex-wrap items-center justify-between gap-2 border-t py-2 text-sm">
          <span><strong>{formatLabel}</strong> · {saved ? formatReportPeriod(saved) : "Periode tidak tersedia"} · {unitLabel}</span>
          {row.status === "READY" ? <a className="inline-flex min-h-10 items-center font-medium text-blue-900 underline" href={`/api/admin/reports/${row.id}`}>Unduh {formatLabel}</a> :
            <span className={row.status === "FAILED" ? "rounded-md bg-red-50 px-2 py-1 text-red-900" : "rounded-md bg-slate-100 px-2 py-1 text-slate-700"}>{progress}</span>}
        </div>;
      })}
    </section>
  </div>;
}
