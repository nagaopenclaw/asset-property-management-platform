import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { getToken } from "next-auth/jwt";

export async function middleware(request: NextRequest) {
  const { nextUrl } = request;

  const isAuthApi = nextUrl.pathname.startsWith("/api/auth");
  const isGhostCallback = nextUrl.pathname === "/api/ghost-callback";
  const isLoginPage = nextUrl.pathname === "/login";

  // Always allow auth API and ghost callback through
  if (isAuthApi || isGhostCallback) return NextResponse.next();

  // Check JWT session via next-auth v4 getToken
  const token = await getToken({
    req: request,
    secret: process.env.AUTH_SECRET,
  });

  // Login page: redirect to dashboard if already authenticated
  if (isLoginPage) {
    if (token) return NextResponse.redirect(new URL("/", request.url));
    return NextResponse.next();
  }

  // No token = unauthenticated
  if (!token) {
    if (nextUrl.pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("callbackUrl", nextUrl.pathname);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon\\.ico|robots\\.txt|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|woff2?)$).*)",
  ],
};
