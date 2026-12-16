// REQ-005 (T7): the password-recovery link. Supabase's default recovery email returns the session in the URL
// fragment; only a recovery fragment with both tokens is accepted, and it always lands on the change-password page.
// The paths reachable without a session are exactly the login page and this link.
import { describe, expect, it } from "vitest";
import { isPublicPath, readRecoveryHash, RECOVERY_LANDING } from "@/lib/auth-confirm";

describe("recovery link", () => {
  it("accepts a recovery fragment with both tokens", () => {
    expect(readRecoveryHash("#access_token=aaa&expires_in=3600&refresh_token=bbb&token_type=bearer&type=recovery")).toEqual({
      access_token: "aaa",
      refresh_token: "bbb",
    });
  });
  it("refuses any other type, so the page cannot be used as a general login link", () => {
    for (const type of ["signup", "invite", "magiclink", "email_change", ""]) {
      expect(readRecoveryHash(`#access_token=aaa&refresh_token=bbb&type=${type}`)).toBeNull();
    }
  });
  it("refuses a fragment without both tokens, or an error fragment", () => {
    expect(readRecoveryHash("#access_token=aaa&type=recovery")).toBeNull();
    expect(readRecoveryHash("#refresh_token=bbb&type=recovery")).toBeNull();
    expect(readRecoveryHash("#error=access_denied&error_code=otp_expired&type=recovery")).toBeNull();
    expect(readRecoveryHash("")).toBeNull();
  });
  it("always lands on the change-password page", () => {
    expect(RECOVERY_LANDING).toBe("/account/password");
  });
});

describe("paths open without a session", () => {
  it("are the login page, the recovery link and the cache's revalidate endpoint (its own bearer secret, ADR-0104) only", () => {
    expect(isPublicPath("/login")).toBe(true);
    expect(isPublicPath("/auth/confirm")).toBe(true);
    expect(isPublicPath("/api/revalidate")).toBe(true);
    for (const path of ["/", "/account/password", "/auth", "/auth/confirm/x", "/login/x", "/auth/callback", "/api", "/api/revalidate/x", "/api/ticker-search", "/api/digest/regenerate"]) {
      expect(isPublicPath(path)).toBe(false);
    }
  });
});
