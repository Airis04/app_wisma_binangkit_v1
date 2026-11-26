import NextAuth from "next-auth";
import { authConfig } from "@/auth.config";
import { NextResponse } from "next/server";

export default NextAuth(authConfig).auth((request) => {
  const pathname = request.nextUrl.pathname;
  if (pathname === "/login" && (request.nextUrl.searchParams.has("password") || request.nextUrl.searchParams.has("email"))) {
    const clean = request.nextUrl.clone();
    clean.search = "";
    clean.searchParams.set("error", "UnsafeLoginRequest");
    const response = NextResponse.redirect(clean);
    response.headers.set("Referrer-Policy", "no-referrer");
    return response;
  }
  if (pathname.startsWith("/uploads/payments/") || pathname.startsWith("/private/")) return new NextResponse("Not found", { status: 404 });
  return NextResponse.next();
});

export const config = {
  matcher: ["/uploads/payments/:path*", "/private/:path*", "/((?!api|_next/static|_next/image|favicon.ico|.*\\.png$).*)"],
};
