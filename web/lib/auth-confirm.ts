// The password-recovery link (REQ-005). Supabase's default recovery email (the free plan cannot change it without a
// custom SMTP sender) verifies the one-time token and returns the session in the URL fragment, which never reaches
// the server. /auth/confirm reads it in the browser, stores the session cookie, and always sends the person to the
// change-password page. Only the "recovery" type is accepted and the landing page is fixed: no open redirect.
export const RECOVERY_LANDING = "/account/password";

// /api/revalidate (ADR-0104): called by the workflows, which have no session — it checks its own bearer secret and
// only marks cache tags stale.
const PUBLIC_PATHS = new Set(["/login", "/auth/confirm", "/api/revalidate"]);

export function isPublicPath(pathname: string): boolean {
  // the trial of PLAN-0018 T0 (web/api/valuation_proof.py), on a preview only: it has no session and refuses every request
  // the site's server did not sign
  if (pathname === "/api/valuation_proof") return process.env.VERCEL_ENV === "preview";
  return PUBLIC_PATHS.has(pathname);
}

export function readRecoveryHash(hash: string): { access_token: string; refresh_token: string } | null {
  const params = new URLSearchParams(hash.startsWith("#") ? hash.slice(1) : hash);
  const accessToken = params.get("access_token");
  const refreshToken = params.get("refresh_token");
  if (params.get("type") !== "recovery" || params.has("error") || !accessToken || !refreshToken) return null;
  return { access_token: accessToken, refresh_token: refreshToken };
}
