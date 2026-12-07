import { Prisma } from "@prisma/client";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { DAY_MS, parseDateOnly, toDateOnly } from "./reservation-dates";
import { getPaymentTotals } from "./payment-ledger";

export const reportFields = z.object({
  dari: z.string().length(10), sampai: z.string().length(10),
  unit: z.string().regex(/^[A-Za-z0-9_-]{1,10}$/).optional(),
});
export type ReportFilter = z.infer<typeof reportFields>;

export function readReportFilter(input: unknown) {
  const parsed = reportFields.safeParse(input);
  if (!parsed.success) return null;
  const from = parseDateOnly(parsed.data.dari), last = parseDateOnly(parsed.data.sampai);
  if (!from || !last || last < from || +last - +from >= 366 * DAY_MS) return null;
  return { filter: parsed.data, from, end: new Date(+last + DAY_MS) };
}

export function defaultReportFilter(): ReportFilter {
  const today = toDateOnly(new Date(Date.now() + 7 * 3600000));
  return { dari: `${today.slice(0, 7)}-01`, sampai: today };
}

export const reportNotes = [
  "Satu malam unit dihitung sampai sehari sebelum checkout. Blok pemeliharaan mengurangi kapasitas.",
  "Jumlah reservasi mencakup pesanan terkonfirmasi yang beririsan dengan periode terpilih. Tren harian memakai tanggal check-in terjadwal.",
  "Pemasukan dikelompokkan menurut checkout terjadwal. Pengembalian selesai mengikuti tanggal pencatatan selesai dalam WIB.",
  "Pengembalian diproses mengikuti tanggal kewajiban dibuat. Nilai ini belum dikurangkan dari pemasukan.",
  "Biaya operasional berlaku untuk properti dan tidak dialokasikan pada filter satu unit.",
];

export function occupancyRate(occupied: number, capacity: number) {
  return capacity ? occupied * 100 / capacity : null;
}

export async function getStageReport(filter: ReportFilter) {
  const period = readReportFilter(filter);
  if (!period) throw new Error("Periode laporan tidak valid.");
  const { from, end } = period;
  const unit = filter.unit ? Prisma.sql`WHERE id_unit = ${filter.unit}` : Prisma.empty;
  const last = toDateOnly(end);
  return prisma.$transaction(async tx => {
    const generatedAt = new Date().toISOString();
    const ledger = await getPaymentTotals(from, end, filter.unit, tx);
    const rows = await tx.$queryRaw<{ day: string | null; unit_id: string | null; unit_name: string | null;
      capacity: number; occupied: number; arrivals: number; reservations: number }[]>`
      WITH dates AS (
        SELECT value::date AS day FROM generate_series(${filter.dari}::date, ${last}::date - 1, interval '1 day') AS value
      ), selected AS (
        SELECT id_unit, nama_unit FROM units ${unit}
      ), bookings AS (
        SELECT r.id_unit, r.tgl_checkin, r.tgl_checkout
        FROM reservations r JOIN selected u ON u.id_unit = r.id_unit
        WHERE r.status_pesanan = 'Selesai' AND r.tgl_checkin < ${last}::date AND r.tgl_checkout > ${filter.dari}::date
      ), counts AS (
        SELECT id_unit, COUNT(*)::int AS reservations FROM bookings GROUP BY id_unit
      ), arrivals AS (
        SELECT id_unit, tgl_checkin, COUNT(*)::int AS total FROM bookings GROUP BY id_unit, tgl_checkin
      ), nights AS (
        SELECT d.day, u.id_unit, COALESCE(a.total, 0) AS arrivals,
          EXISTS (SELECT FROM unit_blocks b WHERE b.id_unit = u.id_unit AND b.starts_on <= d.day AND b.ends_on > d.day
            AND (b.released_at IS NULL OR (b.released_at AT TIME ZONE 'Asia/Jakarta')::date > d.day)) AS blocked,
          EXISTS (SELECT FROM bookings r WHERE r.id_unit = u.id_unit AND r.tgl_checkin <= d.day AND r.tgl_checkout > d.day) AS booked
        FROM dates d CROSS JOIN selected u
          LEFT JOIN arrivals a ON a.id_unit = u.id_unit AND a.tgl_checkin = d.day
      )
      SELECT to_char(d.day, 'YYYY-MM-DD') AS day, NULL::text AS unit_id, NULL::text AS unit_name,
        COUNT(*) FILTER (WHERE NOT n.blocked)::int AS capacity,
        COUNT(*) FILTER (WHERE n.booked AND NOT n.blocked)::int AS occupied,
        COALESCE(SUM(n.arrivals), 0)::int AS arrivals, 0::int AS reservations
      FROM dates d LEFT JOIN nights n ON n.day = d.day GROUP BY d.day
      UNION ALL
      SELECT NULL::text, u.id_unit::text, u.nama_unit,
        COUNT(*) FILTER (WHERE NOT n.blocked)::int, COUNT(*) FILTER (WHERE n.booked AND NOT n.blocked)::int,
        COALESCE(SUM(n.arrivals), 0)::int, COALESCE(c.reservations, 0)
      FROM selected u LEFT JOIN nights n ON n.id_unit = u.id_unit LEFT JOIN counts c ON c.id_unit = u.id_unit
      GROUP BY u.id_unit, u.nama_unit, c.reservations`;
    const daily = rows.flatMap(row => row.day ? [{
      day: row.day, capacity: row.capacity, occupied: row.occupied, arrivals: row.arrivals,
      occupancy: occupancyRate(row.occupied, row.capacity),
    }] : []).sort((a, b) => a.day.localeCompare(b.day));
    const units = rows.flatMap(row => row.unit_id ? [{
      id: row.unit_id, name: row.unit_name ?? row.unit_id, reservations: row.reservations,
      capacity: row.capacity, occupied: row.occupied, occupancy: occupancyRate(row.occupied, row.capacity),
    }] : []).sort((a, b) => b.reservations - a.reservations || b.occupied - a.occupied || a.id.localeCompare(b.id));
    const capacity = daily.reduce((sum, day) => sum + day.capacity, 0);
    const occupied = daily.reduce((sum, day) => sum + day.occupied, 0);
    const arrivals = daily.reduce((sum, day) => sum + day.arrivals, 0);
    const reservations = units.reduce((sum, row) => sum + row.reservations, 0);
    const finance = {
      recognized: [
        { label: "Pembayaran awal", amount: ledger.initial },
        { label: "Tambahan perubahan jadwal", amount: ledger.topups },
        { label: "Refund pembatalan selesai", amount: ledger.cancellationRefunds },
        { label: "Pengembalian selisih selesai", amount: ledger.scheduleCredits },
        { label: "Pemasukan setelah pengembalian", amount: ledger.net },
      ],
      pending: [
        { label: "Refund pembatalan diproses", amount: ledger.pendingCancellationRefunds },
        { label: "Pengembalian selisih diproses", amount: ledger.pendingScheduleCredits },
      ],
    };
    return { filter, unitLabel: filter.unit ? units[0]?.name ?? filter.unit : "Semua unit", generatedAt,
      ledger, finance, notes: reportNotes, daily, units, occupied, capacity, arrivals, reservations, occupancy: occupancyRate(occupied, capacity) };
  }, { isolationLevel: "RepeatableRead" });
}
export type StageReport = Awaited<ReturnType<typeof getStageReport>>;

export async function ongoingExportJobs(ids: string[]) {
  if (!ids.length) return new Map();
  const jobs = await prisma.$queryRaw<{ export_id: string; lease_until: Date | null; available_at: Date; attempts: number }[]>`
    SELECT DISTINCT ON (payload->>'exportId') payload->>'exportId' AS export_id, lease_until, available_at, attempts
    FROM outbox_jobs WHERE kind = 'REPORT' AND done_at IS NULL AND failed_at IS NULL
      AND payload->>'exportId' IN (${Prisma.join(ids)})
    ORDER BY payload->>'exportId', id DESC`;
  return new Map(jobs.map(job => [job.export_id, job]));
}
