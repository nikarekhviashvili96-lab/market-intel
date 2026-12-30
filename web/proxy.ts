// Runs before every page (Next.js 16 "proxy", formerly middleware): refreshes the Supabase session cookie and sends
// a visitor without a session to /login (REQ-005: nothing is shown without login).
import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { isPublicPath } from "@/lib/auth-confirm";
import { isCalculation } from "@/lib/companies/valuation-service";
import { oldNews } from "@/lib/redirects";
import { supabaseEnv } from "@/lib/supabase/env";

export async function proxy(request: NextRequest) {
  // the old News address, before the sign-in check as next.config.ts's redirects are (SPEC-0018 REQ-1817): a fixed page
  // on the request's own origin; it shows nothing, and the page it leads to is checked like any other
  const moved = oldNews(request.nextUrl.pathname, request.nextUrl.search);
  if (moved) {
    const to = request.nextUrl.clone();
    to.pathname = moved.pathname;
    to.search = moved.search;
    return NextResponse.redirect(to, 308);
  }
  const { url, anonKey } = supabaseEnv();
  let response = NextResponse.next({ request });
  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(list) {
        list.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        list.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user && !isPublicPath(request.nextUrl.pathname) && !isCalculation(request.nextUrl.pathname)) {
    const login = request.nextUrl.clone();
    login.pathname = "/login";
    login.search = "";
    return NextResponse.redirect(login);
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|brand/|news/small/|news/large/|country/|flags/).*)"],
};
