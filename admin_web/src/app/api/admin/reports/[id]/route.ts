import { z } from "zod";
import prisma from "@/lib/prisma";
import { currentAdminId } from "@/lib/admin-access";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store", Vary: "Cookie", "X-Content-Type-Options": "nosniff" };
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const admin = await currentAdminId();
  if (!admin) return new Response(null, { status: 401, headers });
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return new Response(null, { status: 404, headers });
  const file = await prisma.reportExport.findFirst({ where: { id, admin_id: admin, status: "READY" }, select: { content: true, format: true } });
  if (!file?.content) return new Response(null, { status: 404, headers });
  return new Response(new Uint8Array(file.content), { headers: {
    ...headers,
    "Content-Type": file.format === "PDF" ? "application/pdf" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "Content-Disposition": `attachment; filename="laporan-wisma.${file.format === "PDF" ? "pdf" : "xlsx"}"`,
  } });
}
