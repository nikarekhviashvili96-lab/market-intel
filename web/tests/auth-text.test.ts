// REQ-005, REQ-009, AC-004, AC-008 (unit side of T7): login errors and password rules in English, 12 characters.
import { describe, expect, it } from "vitest";
import { checkNewPassword, loginErrorMessage } from "@/lib/auth-text";

const NON_LATIN = /[Ⴀ-ჿᲐ-ᲿЀ-ӿͰ-Ͽ؀-ۿ一-鿿]/;

describe("login error messages", () => {
  it("say the same thing for a wrong email or a wrong password", () => {
    expect(loginErrorMessage({ code: "invalid_credentials", status: 400 })).toBe("Email or password is incorrect.");
  });
  it("explain a rate limit", () => {
    expect(loginErrorMessage({ code: "over_request_rate_limit", status: 429 })).toBe(
      "Too many attempts. Please wait a few minutes and try again.",
    );
    expect(loginErrorMessage({ status: 429 })).toBe("Too many attempts. Please wait a few minutes and try again.");
  });
  it("fall back to a plain English sentence, never the server's text", () => {
    const text = loginErrorMessage({ code: "something_new", status: 500, message: "ошибка" });
    expect(text).toBe("Login failed. Please try again.");
    expect(NON_LATIN.test(text)).toBe(false);
  });
});

describe("new password rules", () => {
  it("refuse fewer than 12 characters", () => {
    expect(checkNewPassword("short-pass1", "short-pass1")).toBe("Use at least 12 characters.");
  });
  it("refuse two different entries", () => {
    expect(checkNewPassword("a-long-password-1", "a-long-password-2")).toBe("The two passwords do not match.");
  });
  it("accept 12 or more matching characters", () => {
    expect(checkNewPassword("twelve-chars", "twelve-chars")).toBeNull();
  });
});
