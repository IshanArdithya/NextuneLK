import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { PUBLIC_PAGES_ENABLED } from "@/lib/site";

// Hides the admin area behind its secret path and, while the public pages
// are off, sends every other page to /usage. Who is signed in is checked by
// the dashboard against the API, which enforces it on every request anyway.
export function proxy(request: NextRequest) {
  const secretPath = process.env.NEXT_PUBLIC_ADMIN_URI_PATH || "admin";
  const [first, second] = request.nextUrl.pathname.split("/").filter(Boolean);

  if (first === secretPath || first === "usage") {
    return NextResponse.next();
  }

  if (!PUBLIC_PAGES_ENABLED || second === "admin") {
    return NextResponse.redirect(new URL("/usage", request.url));
  }

  return NextResponse.next();
}

export const config = {
  // Skip the API, Next's assets and files from public/ (anything with a dot).
  matcher: ["/((?!api/|_next/|.*\\..*).*)"],
};
