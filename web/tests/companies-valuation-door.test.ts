// What stands at the address of a company's valuation for the owner (his order of 2027-01-01): the lab, or one plain sentence, never an
// empty page and never "not found" (lib/companies/valuation-door.ts). Every kind of company, on INVENTED rows.
import { describe, expect, it } from "vitest";
import type { CompanyRow, Found } from "@/lib/companies/load";
import { mineOf } from "@/lib/companies/list";
import { doorOf, OFF } from "@/lib/companies/valuation-door";

const row = (over: Partial<CompanyRow>): CompanyRow => ({ id: "00000000-0000-4000-8000-0000d0000001", name: "Invented Forge", legal: "INVENTED FORGE INC", ticker: "ZZFORG", kind: "ordinary", accounting_rules: "us_gaap", ...over }) as CompanyRow;
const company = (over: Partial<CompanyRow> = {}): Found => ({ is: "company", stored: { company: row(over), measures: [] }, peers: null }) as unknown as Found;
const all = () => true;
const only = (...names: string[]) => (ticker: string | null) => ticker !== null && names.includes(ticker);

describe("the door of a company's valuation", () => {
  it("an ordinary company with figures opens the lab, and so does a bank, whose lab says that its method comes later", () => {
    expect(doorOf(company(), "ZZFORG", all, true)).toMatchObject({ is: "lab", bank: false });
    expect(doorOf(company({ kind: "financial", ticker: "ZZBANK", name: "Invented Bank" }), "ZZBANK", all, true)).toMatchObject({ is: "lab", bank: true });
  });

  it("a company that files under other rules says why there is no valuation", () => {
    const door = doorOf(company({ accounting_rules: "ifrs", name: "Invented Vale" }), "ZZVALE", all, true);
    expect(door).toMatchObject({ is: "words", state: "no-figures", name: "Invented Vale" });
    expect(door.is === "words" && door.words).toBe("Not covered yet: this company does not report under US accounting rules, so no figure of it is stored. A valuation starts from those figures, so there is none of Invented Vale.");
  });

  it("a company the switch does not name says that it is not switched on for it; with the switch off, that it is off for the site", () => {
    const named = doorOf(company({ ticker: "ZZTOOL", name: "Invented Tools" }), "ZZTOOL", only("ZZFORG"), true);
    expect(named).toMatchObject({ is: "words", state: "switched-off", name: "Invented Tools" });
    expect(named.is === "words" && named.words).toContain("The valuation is not switched on for Invented Tools.");
    const off = doorOf(company(), "ZZFORG", () => false, false);
    expect(off.is === "words" && off.words).toBe(OFF);
    // a company without a ticker is named by no list of tickers, and is there with "all"
    expect(doorOf(company({ ticker: null }), "this address", only("ZZFORG"), true)).toMatchObject({ state: "switched-off" });
    expect(doorOf(company({ ticker: null }), "this address", all, true)).toMatchObject({ is: "lab" });
  });

  it("a company asked for and not read yet, one that is not on the site, and rows that could not be read: each says so", () => {
    const waiting = doorOf({ is: "waiting", ticker: "ZZNEW", asked: "2026-12-30T10:00:00Z", reading: null }, "ZZNEW", all, true);
    expect(waiting).toMatchObject({ is: "words", state: "not-read", name: "ZZNEW" });
    expect(waiting.is === "words" && waiting.words).toBe("There is no valuation of ZZNEW yet, because its reports are not read. Waiting to be read. Asked for on Dec 30, 2026. A valuation needs the figures of those reports.");
    const failed = doorOf({ is: "waiting", ticker: "ZZNEW", asked: "2026-12-30T10:00:00Z", reading: { addition_id: "a", company_id: null, ended_at: "2026-12-30T10:05:00Z", outcome: "failed", detail: "The SEC did not answer." } }, "ZZNEW", all, true);
    expect(failed.is === "words" && failed.words).toContain("The SEC did not answer. Asked for on");
    const nothing = doorOf({ is: "nothing" }, "ZZNONE", all, true);
    expect(nothing).toMatchObject({ is: "words", state: "not-on-site", name: "ZZNONE" });
    expect(nothing.is === "words" && nothing.words).toContain("No company on the site is called ZZNONE");
    expect(doorOf({ is: "unread" }, "ZZFORG", all, true)).toMatchObject({ is: "words", state: "unread" });
  });

  it("no sentence names an identifier of the code, and each ends with a full stop", () => {
    const doors = [doorOf({ is: "nothing" }, "ZZNONE", all, true), doorOf({ is: "unread" }, "ZZFORG", all, true), doorOf(company({ accounting_rules: "ifrs" }), "ZZVALE", all, true), doorOf({ is: "waiting", ticker: "ZZNEW", asked: "2026-12-30T10:00:00Z", reading: null }, "ZZNEW", all, true)];
    for (const door of doors) expect(door.is === "words" && /^[A-Z].*\.$/.test(door.words) && !/\b[a-z]+_[a-z_]+\b|undefined|null/.test(door.words), JSON.stringify(door)).toBe(true);
  });
});

describe("the companies offered for a valuation", () => {
  it("are those of his list, each named as its page's address names it", () => {
    expect(mineOf([row({}), row({ id: "00000000-0000-4000-8000-0000d0000009", ticker: null, name: "Invented Private" })]).map(({ symbol, site }) => [symbol, site?.href])).toEqual([["ZZFORG", "/companies/ZZFORG"], ["00000000-0000-4000-8000-0000d0000009", "/companies/00000000-0000-4000-8000-0000d0000009"]]);
  });
});
