// SPEC-0005 REQ-505 — lot and portfolio-name input; and the backfill call never runs without its token.
import { afterEach, describe, expect, it, vi } from "vitest";
import { backfillMessage, startBackfill } from "@/lib/dispatch";
import { checkLot, checkPortfolioName } from "@/lib/lot-input";
import { signedMoney, signedPct } from "@/lib/money-format";

const TODAY = "2026-11-30";

describe("checkLot", () => {
  it("accepts numbers with thousands separators and a past date", () => {
    expect(checkLot("1,000", "$412.50", "2024-03-15", TODAY)).toEqual({
      ok: true,
      value: { quantity: 1000, buyPrice: 412.5, buyDate: "2024-03-15" },
    });
    expect(checkLot("0.5", "1", TODAY, TODAY).ok).toBe(true);
  });

  it.each([
    ["0", "10", "2024-01-02", "Quantity must be a number above 0."],
    ["-3", "10", "2024-01-02", "Quantity must be a number above 0."],
    ["abc", "10", "2024-01-02", "Quantity must be a number above 0."],
    ["10", "", "2024-01-02", "Buy price must be a number above 0."],
    ["10", "1e13", "2024-01-02", "Buy price is too large."],
    ["10", "10", "2024-02-30", "Buy date must be a date (YYYY-MM-DD)."],
    ["10", "10", "02/01/2024", "Buy date must be a date (YYYY-MM-DD)."],
    ["10", "10", "2026-12-01", "Buy date cannot be in the future."],
    ["10", "10", "1969-12-31", "Buy date is too early."],
  ])("%s × %s on %s → %s", (q, p, d, message) => {
    expect(checkLot(q, p, d, TODAY)).toEqual({ ok: false, message });
  });
});

describe("checkPortfolioName", () => {
  it("trims and collapses spaces; refuses empty and long names", () => {
    expect(checkPortfolioName("  Core   holdings ")).toEqual({ ok: true, value: "Core holdings" });
    expect(checkPortfolioName("   ").ok).toBe(false);
    expect(checkPortfolioName("x".repeat(61)).ok).toBe(false);
  });
});

describe("money formats", () => {
  it("signs, and never a negative zero", () => {
    expect(signedMoney(12.3)).toBe("+$12.30");
    expect(signedMoney(-4)).toBe("−$4.00");
    expect(signedMoney(-0.001)).toBe("$0.00");
    expect(signedPct(-0.004)).toBe("0.00%");
    expect(signedPct(1.234)).toBe("+1.23%");
  });
});

describe("startBackfill", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("without the token it calls nothing", async () => {
    vi.stubEnv("GITHUB_DISPATCH_TOKEN", "");
    const fake = vi.fn();
    expect(await startBackfill(fake)).toBe("no-token");
    expect(fake).not.toHaveBeenCalled();
    expect(backfillMessage("MSFT", "no-token")).toContain("next daily update");
  });

  it("starts the backfill on main and sends no ticker, quantity or price (REQ-508: public Actions logs)", async () => {
    vi.stubEnv("GITHUB_DISPATCH_TOKEN", "test-token-not-real");
    const fake = vi.fn(async () => ({ status: 204 }));
    expect(await startBackfill(fake)).toBe("started");
    const [url, init] = fake.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.github.com/repos/nikarekhviashvili96-lab/market-intel/actions/workflows/ingest.yml/dispatches");
    expect(JSON.parse(String(init.body))).toEqual({ ref: "main", inputs: { backfill: "true" } });
  });

  it("a refusal or a network error is 'failed', never a throw", async () => {
    vi.stubEnv("GITHUB_DISPATCH_TOKEN", "test-token-not-real");
    expect(await startBackfill(async () => ({ status: 403 }))).toBe("failed");
    expect(await startBackfill(async () => { throw new TypeError("offline"); })).toBe("failed");
  });
});
