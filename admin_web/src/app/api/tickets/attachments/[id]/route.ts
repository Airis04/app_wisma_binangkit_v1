import { z } from "zod";
import prisma from "@/lib/prisma";
import { isCurrentAdmin } from "@/lib/admin-access";
import { readBearerToken, requireMobileUser } from "@/lib/mobile/auth";

export const dynamic = "force-dynamic";
const headers = { "Cache-Control": "private, no-store", Vary: "Cookie, Authorization", "X-Content-Type-Options": "nosniff" };
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  let owner: string | undefined;
  if (readBearerToken(request)) {
    const user = await requireMobileUser(request);
    if (!user.ok) return user.response;
    owner = user.user.id_user;
  } else if (!await isCurrentAdmin()) {
    return new Response(null, { status: 401, headers });
  }
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return new Response(null, { status: 404, headers });
  const image = await prisma.complaintAttachment.findFirst({ where: { message_id: id,
    ...(owner ? { message: { ticket: { reservation: { id_user: owner } } } } : {}) }, select: { image: true } });
  if (!image) return new Response(null, { status: 404, headers });
  return new Response(new Uint8Array(image.image), { headers: { ...headers, "Content-Type": "image/webp",
    "Content-Disposition": 'inline; filename="lampiran-aduan.webp"' } });
}
