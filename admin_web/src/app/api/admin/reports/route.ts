import { isCurrentAdmin } from "@/lib/admin-access";
import { defaultReportFilter, getStageReport, readReportFilter } from "@/lib/stage2-reports";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store", Vary: "Cookie" };
export async function GET(request: Request) {
  if (!await isCurrentAdmin()) return Response.json({ ok: false }, { status: 401, headers });
  const params = new URL(request.url).searchParams;
  const defaults = defaultReportFilter();
  const result = readReportFilter({ dari: params.get("dari") ?? defaults.dari, sampai: params.get("sampai") ?? defaults.sampai,
    unit: params.get("unit") || undefined });
  if (!result) return Response.json({ ok: false, message: "Filter laporan tidak valid." }, { status: 400, headers });
  return Response.json({ ok: true, data: await getStageReport(result.filter) }, { headers });
}
