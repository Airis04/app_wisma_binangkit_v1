import { z } from "zod";
import { requireMobileUser } from "@/lib/mobile/auth";
import { jsonError, jsonOk } from "@/lib/mobile/api-response";
import { markNoticeRead, noticeInbox } from "@/lib/notices";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store", Vary: "Authorization" };
const noticeId = z.string().regex(/^\d{1,18}$/);
export async function GET(request: Request) {
  const user = await requireMobileUser(request);
  if (!user.ok) return user.response;
  const cursor = new URL(request.url).searchParams.get("before");
  if (cursor && !noticeId.safeParse(cursor).success) return jsonError("Halaman tidak valid.", 400);
  const data = await noticeInbox(user.user.id_user, cursor ? BigInt(cursor) : undefined);
  return jsonOk(data.rows.map(row => ({
    id: row.id, title: row.title, reservation_id: row.reservation_id, read_at: row.read_at, created_at: row.created_at, sender: row.sender,
    target: row.admin_path?.startsWith("/aduan") ? "TICKET" : row.reservation_id ? "RESERVATION" : "LOYALTY",
  })), { headers: { ...headers, "X-Notice-Unread": String(data.unread) } });
}
export async function POST(request: Request) {
  const user = await requireMobileUser(request);
  if (!user.ok) return user.response;
  const data = z.object({ id: noticeId }).safeParse(await request.json().catch(() => null));
  if (!data.success) return jsonError("Notifikasi tidak valid.", 400);
  await markNoticeRead(user.user.id_user, BigInt(data.data.id));
  return jsonOk({}, { headers });
}
