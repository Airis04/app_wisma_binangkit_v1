import prisma from "@/lib/prisma";
import { requireMobileUser } from "@/lib/mobile/auth";
import { jsonOk } from "@/lib/mobile/api-response";
import { issueCoupons, loyaltyView } from "@/lib/loyalty";

export const dynamic = "force-dynamic";
export async function GET(request: Request) {
  const auth = await requireMobileUser(request);
  if (!auth.ok) return auth.response;
  await prisma.$transaction((tx) => issueCoupons(tx, auth.user.id_user)); // terbitkan hak kupon yang belum dibuat; aman diulang
  return jsonOk(await loyaltyView(prisma, auth.user.id_user), { headers: { "Cache-Control": "private, no-store" } });
}
