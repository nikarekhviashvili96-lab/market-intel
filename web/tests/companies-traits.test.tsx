// SPEC-0028 REQ-2806, REQ-2807 (PLAN-0019 T1): what a company is, as the site shows it — the seven values with their source and their mark, the list
// before and after the migration, the line of a suggestion, and the owner's word. In a browser: e2e/companies.spec.ts. Every company is INVENTED.
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ role: "owner" as string | null, user: "owner-id" as string | null, refusal: null as { code: string } | null, rows: [] as unknown[], refreshed: 0 }));
vi.mock("next/cache", () => ({ refresh: () => void db.refreshed++ }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: db.user ? { id: db.user } : null } }) },
    schema: () => ({
      rpc: async () => ({ data: db.role, error: null }),
      from: (table: string) => ({ insert: async (row: unknown) => (db.refusal ? { error: db.refusal } : (db.rows.push([table, row]), { error: null })) }),
    }),
  }),
}));

import { sayTrait } from "@/app/companies/actions";
import CompanyList from "@/app/companies/CompanyList";
import WhatItIs from "@/app/companies/WhatItIs";
import { companiesTables, withCompared } from "@/e2e/companies-sample";
import { buildOverview } from "@/lib/companies/build-overview";
import { loadTraits, type Listed } from "@/lib/companies/load";
import { choicesOf } from "@/lib/companies/overview";
import { COUNTRY_CHOICES } from "@/lib/companies/trait-countries";
import { aboutOf, cleanWord, countryTitle, KINDS, markOf, traitRows, TRAITS, type Standing, type Trait, type TraitName, type Traits } from "@/lib/companies/traits";

const ID = "00000000-0000-4000-8000-00000000000a";
const one = (trait: TraitName, value: string | null, standing: Standing = "set", source: string | null = `Where ${trait} is from.`): Trait => ({ trait, value, standing, source, created_at: "2027-01-02T00:00:00Z" });
const of = (...rows: Trait[]): Traits => Object.fromEntries(rows.map((row) => [row.trait, row]));
const ALL = of(
  one("sector", "Invented machines"), one("group", "other"), one("accounting_rules", "ifrs"), one("currency", "EUR"), one("registered_country", null, "not read", "The report's cover was not read."),
  one("main_country", "DE", "stands in", "The business address stands in."), one("kind", "bank", "proposed", "Its code says a bank, its accounts do not."),
);
const company = { id: ID, kind: "ordinary", financial_kind: null } as Parameters<typeof WhatItIs>[0]["company"];
const row = (trait: string) => within(document.querySelector<HTMLElement>(`[data-trait="${trait}"]`)!);

beforeEach(() => Object.assign(db, { role: "owner", user: "owner-id", refusal: null, rows: [], refreshed: 0 }));
afterEach(cleanup);

describe("the block on a company's page", () => {
  it("names all seven values, each with where it comes from; one that was not read says so", () => {
    render(<WhatItIs company={company} traits={ALL} open />);
    expect(document.querySelector('[data-trait="sector"]')!.textContent).toContain("The list’s sector follows the playbook, not these words.");
    expect([...document.querySelectorAll("[data-trait]")].map((el) => el.getAttribute("data-trait"))).toEqual([...TRAITS]);
    for (const { trait, source } of Object.values(ALL)) expect(row(trait).getByText(source!)).toBeTruthy();
    expect(row("registered_country").getByText("not read")).toBeTruthy();
    expect(row("main_country").getByText("Germany")).toBeTruthy();
    expect(row("currency").getByText("Euro (EUR)")).toBeTruthy();
    expect(row("accounting_rules").getByText("IFRS")).toBeTruthy();
    expect([...document.querySelectorAll('[data-testid="trait-mark"]')].map((el) => el.closest("[data-trait]")!.getAttribute("data-trait")), "only what is not settled").toEqual(["kind", "main_country"]);
  });
  it("he confirms with one press, and may say another; what the reports say he cannot", async () => {
    render(<WhatItIs company={company} traits={ALL} open />);
    for (const trait of ["group", "currency", "accounting_rules"]) expect(row(trait).queryByRole("button"), trait).toBeNull();
    expect(row("sector").queryByRole("button", { name: /^Confirm/ }), "it is settled").toBeNull();
    expect(row("registered_country").queryByRole("button", { name: /^Confirm/ }), "there is nothing to confirm").toBeNull();
    fireEvent.click(row("main_country").getByRole("button", { name: "Confirm Main country: Germany" }));
    await waitFor(() => expect(db.rows).toEqual([["traits", { company_id: ID, created_by: "owner-id", trait: "main_country", value: "DE" }]]));
    fireEvent.click(row("kind").getByRole("button", { name: "Correct Kind" }));
    fireEvent.change(row("kind").getByRole("combobox"), { target: { value: "ordinary" } });
    fireEvent.click(row("kind").getByRole("button", { name: "Save" }));
    await waitFor(() => expect(db.rows.at(-1)).toEqual(["traits", { company_id: ID, created_by: "owner-id", trait: "kind", value: "ordinary" }]));
    expect(db.refreshed).toBe(2);
  });
  it("a refusal is said beside the value", async () => {
    db.refusal = { code: "42501" };
    render(<WhatItIs company={company} traits={ALL} open />);
    fireEvent.click(row("main_country").getByRole("button", { name: /^Confirm/ }));
    expect((await row("main_country").findByRole("alert")).textContent).toContain("only the site's owner");
  });
  it("his word has no mark left; figures read for another kind say that they follow", () => {
    render(<WhatItIs company={company} traits={{ ...ALL, main_country: one("main_country", "FR", "confirmed", null) }} open />);
    expect(row("main_country").getByText("Confirmed by you.")).toBeTruthy();
    expect(row("main_country").queryByTestId("trait-mark")).toBeNull();
    expect(row("main_country").queryByRole("button", { name: /^Confirm/ })).toBeNull();
    expect(row("kind").getByText(/They follow with the next reading/)).toBeTruthy();
    cleanup();
    render(<WhatItIs company={company} traits={{ kind: one("kind", "payment_network") }} open />);
    expect(screen.queryByText(/They follow with the next reading/), "a payment network is read as an ordinary company").toBeNull();
  });
  it("nothing stored yet, and nothing that could be read, are two different sentences", () => {
    const { rerender } = render(<WhatItIs company={company} traits={{}} open={false} />);
    expect(screen.getByText(/the next reading of the company finds it/)).toBeTruthy();
    rerender(<WhatItIs company={company} traits={null} open={false} />);
    expect(screen.getByText("Could not be read just now.")).toBeTruthy();
  });
});

describe("the owner's word", () => {
  it.each([["kind", "bank"], ["main_country", "FR"], ["registered_country", "KY"], ["sector", "  Invented \n things "]])("%s: %s is stored in his name, with nothing else", async (trait, value) => {
    expect(await sayTrait(ID, trait, value)).toEqual({ ok: true });
    expect(db.rows).toEqual([["traits", { company_id: ID, created_by: "owner-id", trait, value: value.trim().replace(/\s+/g, " ") }]]);
  });
  it.each([["kind", "broker"], ["kind", "toString"], ["main_country", "France"], ["main_country", "QQ"], ["main_country", "fr"], ["sector", "  "], ["sector", "a".repeat(101)], ["currency", "EUR"], ["group", "us"], ["standing", "set"]])("%s: “%s” is refused", async (trait, value) => {
    expect(cleanWord(trait, value)).toBeNull();
    expect((await sayTrait(ID, trait, value)).ok).toBe(false);
    expect((await sayTrait("x", "kind", "bank")).ok).toBe(false);
    expect(db.rows).toEqual([]);
  });
  it("anyone else is refused before anything is sent", async () => {
    for (const change of [{ role: "viewer" }, { role: null }, { role: "owner", user: null }]) {
      Object.assign(db, change);
      expect(await sayTrait(ID, "kind", "bank")).toMatchObject({ ok: false, message: expect.stringContaining("only the site's owner") });
    }
    expect([db.rows, db.refreshed]).toEqual([[], 0]);
  });
  it("every country and kind to choose from is one that is taken", () => {
    expect(COUNTRY_CHOICES.length).toBeGreaterThan(190);
    for (const [code] of COUNTRY_CHOICES) expect(cleanWord("main_country", code), code).not.toBeNull();
    for (const kind of Object.keys(KINDS)) expect(cleanWord("kind", kind)).not.toBeNull();
  });
});

describe("the list", () => {
  const tables = withCompared(companiesTables());
  const listed = (traits?: Map<string, Traits>) => structuredClone({ companies: tables.company_list, readings: [], wishes: [], industries: [], traits }) as unknown as Listed;
  const made = (traits?: Map<string, Traits>) => buildOverview(listed(traits), { results: new Map(), definitions: [], closes: new Map() } as never, new Date("2027-01-02T12:00:00Z"));
  const id = (ticker: string) => String(tables.company_list.find((c) => c.ticker === ticker)!.id);
  it("the country is the main one, marked until he confirms it; without one it is the business address, as before", () => {
    const before = made();
    const now = made(new Map([[id("ZZTOOL"), ALL], [id("ZZMILL"), of(one("main_country", "FR", "confirmed", null))]]));
    const get = (list: typeof now, ticker: string) => list.rows.find((r) => r.ticker === ticker)!.country;
    expect(get(now, "ZZTOOL")).toMatchObject({ id: "DE", title: "Germany", mark: expect.stringContaining("not confirmed yet") });
    expect(get(now, "ZZMILL")).toMatchObject({ id: "FR", mark: null, registered: "Bermuda" });
    expect(get(before, "ZZMILL")).toMatchObject({ id: "IE", mark: null });
    render(<CompanyList overview={now} />);
    expect(document.querySelector('[data-company="ZZTOOL"] [data-column="country"]')!.textContent).toContain("not confirmed yet");
    expect(choicesOf(now.rows, "country").map((c) => c.id)).toEqual(expect.arrayContaining(["DE", "FR"]));
  });
  it("a filter with one choice is not there", () => {
    const now = made(new Map(tables.company_list.map((c) => [String(c.id), of(one("main_country", "US"))])));
    expect(choicesOf(now.rows, "country")).toEqual([]);
    render(<CompanyList overview={now} />);
    expect(screen.queryByRole("combobox", { name: "Country" })).toBeNull();
  });
});

describe("the line of a suggestion", () => {
  it("says the country, that the main one is to be confirmed, the kind, and whether structured figures exist", () => {
    expect(aboutOf({ registered_country: "JP", business_country: "JP", kind: "ordinary", annual_form: "20-F", structured: true }, undefined)).toBe("Japan, main country to be confirmed · Ordinary company (proposed) · structured figures exist");
    expect(aboutOf({ registered_country: null, business_country: "GB", kind: "bank", annual_form: "20-F", structured: false }, undefined)).toBe("United Kingdom (business address), main country to be confirmed · Bank (proposed) · no structured figures");
    expect(aboutOf({ registered_country: "US" }, undefined), "what is not known is not said").toBe("United States, main country to be confirmed");
    expect(aboutOf({}, undefined)).toBeNull();
  });
  it("of a company on the site it says what stands there", () => {
    const confirmed = of(one("main_country", "FR", "confirmed", null), one("kind", "insurer", "confirmed", null));
    expect(aboutOf({ registered_country: "US", kind: "ordinary", structured: true }, confirmed)).toBe("France · Insurer · structured figures exist");
  });
});

it("the marks: nothing beside what is set or confirmed", () => {
  for (const standing of ["set", "confirmed", "not read"] as const) expect(markOf(one("kind", "bank", standing))).toBeNull();
  expect(markOf(one("main_country", "US", "stands in", "The registered country stands in."))).toBe("registered country, main country not confirmed yet");
  expect(markOf(one("main_country", "US", "proposed"))).toBe("not confirmed yet");
  expect(countryTitle("HK")).toBe("Hong Kong");
  expect(traitRows({})).toEqual([]);
});

it("the values are read by company, and a database without the table takes nothing from the page", async () => {
  const answer = (data: unknown, error: unknown) => {
    const query: Record<string, unknown> = { then: (done: (v: unknown) => void) => done({ data, error, count: Array.isArray(data) ? data.length : null }) };
    for (const name of ["select", "in", "order", "range", "limit", "eq", "gt"]) query[name] = () => query;
    return { from: () => query } as unknown as Parameters<typeof loadTraits>[0];
  };
  const found = await loadTraits(answer([{ company_id: ID, ...one("kind", "bank") }, { company_id: ID, ...one("group", "us") }], null), [ID]);
  expect(found?.get(ID)).toEqual(of(one("kind", "bank"), one("group", "us")));
  expect(await loadTraits(answer(null, { code: "42P01", message: "secret" }))).toBeNull();
});
