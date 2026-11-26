import { NextResponse } from "next/server";
import { isCurrentAdmin } from "@/lib/admin-access";
import { adminReturnPath } from "@/lib/admin-login";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  let destination: string;
  try {
    destination = await isCurrentAdmin() ? adminReturnPath(url.searchParams.get("callbackUrl")) : "/login?error=SessionNotSaved";
  } catch {
    destination = "/login?error=LoginFailed";
  }
  // Location relatif mempertahankan hostname browser (localhost/IP) agar cookie
  // sesi tidak hilang ketika Next.js memakai origin internal yang berbeda.
  return new NextResponse(null, { status: 303, headers: {
    Location: destination,
    "Cache-Control": "private, no-store",
  } });
}
