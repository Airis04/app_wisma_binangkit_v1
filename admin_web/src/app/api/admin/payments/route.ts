import { isCurrentAdmin } from "@/lib/admin-access";
import { getPaymentMonitor } from "@/lib/payment-monitor";
import { getPaymentIncome } from "@/lib/payment-ledger";
import { parseDateOnly } from "@/lib/reservation-dates";
export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  if (!await isCurrentAdmin()) return Response.json({ ok: false }, { status: 401 });
  const params = new URL(request.url).searchParams;
  const start = parseDateOnly(params.get("from") ?? "") ?? new Date(Date.UTC(new Date().getUTCFullYear(), 0, 1));
  const end = parseDateOnly(params.get("to") ?? "") ?? new Date(Date.UTC(new Date().getUTCFullYear() + 1, 0, 1));
  if (end <= start) return Response.json({ ok: false }, { status: 400 });
  const [payments, income] = await Promise.all([getPaymentMonitor(params.get("review") === "1"), getPaymentIncome(start, end)]);
  return Response.json({ ok: true, data: { payments, income, period_basis: "checkout_exclusive_end" } }, { headers: { "Cache-Control": "private, no-store", Vary: "Cookie" } });
}
