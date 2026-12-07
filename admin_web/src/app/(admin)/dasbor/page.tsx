import { ArrowDownToLine, Clock3, ReceiptText, RotateCcw, Wallet } from "lucide-react";
import Link from "next/link";

import DasborAutoRefresh from "./_components/dasbor-auto-refresh";
import FinancialSummaryCard from "@/components/financial-summary-card";
import TrenLabaChart from "./_components/tren-laba-chart";
import TabelVerifikasiPembayaran from "./_components/tabel-verifikasi-pembayaran";
import {
  getTrenLaba,
  getReservasiPending,
} from "./_lib/queries";
import { Button } from "@/components/ui/button";
import { ReportFilterForm, ReservationMetrics, formatReportPeriod } from "@/components/stage-report-view";
import { defaultReportFilter, getStageReport, readReportFilter } from "@/lib/stage2-reports";
import prisma from "@/lib/prisma";
import { cn } from "@/lib/utils";

type DasborPageProps = {
  searchParams: Promise<{
    dari?: string;
    sampai?: string;
    unit?: string;
  }>;
};

export default async function DasborPage({ searchParams }: DasborPageProps) {
  const params = await searchParams;
  const initial = defaultReportFilter();
  const selection = readReportFilter({ ...initial, ...params, unit: params.unit || undefined });
  const { filter, from, end } = selection ?? readReportFilter(initial)!;
  const [report, units, costs, trenLaba, reservasiPending] = await Promise.all([
    getStageReport(filter),
    prisma.unit.findMany({ select: { id_unit: true, nama_unit: true }, orderBy: { nama_unit: "asc" } }),
    filter.unit ? null : prisma.operationalCost.aggregate({ _sum: { total_pengeluaran: true }, where: { tanggal_pencatatan: { gte: from, lt: end } } }),
    filter.unit ? [] : getTrenLaba(),
    getReservasiPending(filter.unit),
  ]);
  const { income, refunds } = report.ledger;
  const expenses = costs?._sum.total_pengeluaran ?? 0;
  const query = new URLSearchParams({ dari: filter.dari, sampai: filter.sampai, ...(filter.unit ? { unit: filter.unit } : {}) });

  return (
    <div className="space-y-6">
      <DasborAutoRefresh />

      <header className="space-y-3">
        <h1 className="text-2xl font-bold text-slate-950 sm:text-3xl">Dasbor</h1>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant={reservasiPending.length ? "default" : "outline"} className="min-h-11">
            <a href="#verifikasi-pembayaran"><Clock3 aria-hidden /> {reservasiPending.length} menunggu verifikasi</a>
          </Button>
          <Button asChild variant="outline" className="min-h-11">
            <Link href="/pembayaran/pembatalan">Pengajuan pembatalan</Link>
          </Button>
        </div>
      </header>

      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-slate-950">Ringkasan keuangan</h2>
            <p className="mt-1 text-sm text-slate-600">{formatReportPeriod(filter)} · {report.unitLabel}</p>
          </div>
          <Button asChild variant="outline" className="min-h-11">
            <Link href={`/laporan?${query}`}>Laporan dan ekspor</Link>
          </Button>
        </div>
      <dl className={cn("grid gap-3 grid-cols-[repeat(auto-fit,minmax(min(100%,10rem),1fr))] sm:grid-cols-2 xl:grid-cols-4", filter.unit && "xl:grid-cols-3")}>
        <FinancialSummaryCard
          label="Pemasukan Periode"
          value={income}
          description="Pembayaran tervalidasi, termasuk dana yang perlu diperiksa"
          icon={ArrowDownToLine}
          tone="income"
        />
        {!filter.unit && <FinancialSummaryCard
          label="Pengeluaran Periode"
          value={expenses}
          description="Akumulasi biaya pada rentang tanggal"
          icon={ReceiptText}
          tone="expense"
        />}
        <FinancialSummaryCard
          label="Refund Selesai"
          value={refunds}
          description="Dana dikembalikan pada periode WIB"
          icon={RotateCcw}
          tone="refund"
        />
        <FinancialSummaryCard
          label={filter.unit ? "Pemasukan setelah refund" : "Laba Bersih"}
          value={income - refunds - expenses}
          description={filter.unit ? "Pemasukan unit dikurangi pengembalian dana" : "Pemasukan dikurangi pengeluaran dan refund selesai"}
          icon={Wallet}
          tone="net"
        />
      </dl>
      <details open={!selection || undefined} className="rounded-xl border border-slate-200 bg-white px-4 py-2">
        <summary className="cursor-pointer py-2 text-sm font-semibold text-blue-950">Ubah periode atau unit</summary>
        <div className="pb-2 pt-2"><ReportFilterForm filter={filter} units={units} /></div>
        {!selection && <p role="alert" className="mt-2 text-sm text-red-800">Filter tidak valid. Menampilkan periode bulan ini.</p>}
      </details>
      </section>

      <ReservationMetrics report={report} compact />
      <TabelVerifikasiPembayaran data={reservasiPending} unitLabel={report.unitLabel} />
      {!filter.unit && <TrenLabaChart data={trenLaba} />}

    </div>
  );
}
