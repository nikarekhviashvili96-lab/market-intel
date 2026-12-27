// SPEC-0018 REQ-1803, REQ-1806 / PLAN-0010 T8 — "three figures or no page": which countries of a group a reader has.
import { describe, expect, it } from "vitest";
import { countryOf, COUNTRIES, type Country } from "@/lib/economy/countries";
import { keyWindowsOf, listedOf, MIN_KEY_FIGURES } from "@/lib/economy/listed";
import { windowsOf } from "@/app/economy/CountryView";
import type { SeriesData } from "@/lib/load-many";

const TODAY = "2026-12-21";
const FIVE = COUNTRIES.filter((c) => c.group);
// (the policy rate, the fourth key figure since PLAN-0012 T5, is the owner's alone and is not counted: see the last case)
const idsOf = (c: Country) => c.keyFigures.tiles.flatMap((t) => (t.kind === "series" ? [t.base] : []));
const policyIdsOf = (c: Country) => c.keyFigures.tiles.flatMap((t) => (t.kind === "policy-rate" ? [t.base] : []));
const HIDDEN = new Set(["CBUUZSUSD", "NBKRKGSUSD", "CBAAMDUSD", "CBARAZNUSD"]); // sources that are not shareable

/** What a role reads: every key figure's registry row; values of a source that is not shareable for the owner only. */
function read(role: "owner" | "viewer", without: string[] = []): Map<string, SeriesData> {
  return new Map(
    FIVE.flatMap(idsOf).map((id) => {
      const shareable = !HIDDEN.has(id);
      const empty = without.includes(id) || (role === "viewer" && !shareable);
      return [id, { row: { id }, shareable, points: empty ? [] : [{ date: "2026-12-01", value: 1 }], lastUpdate: null } as unknown as SeriesData];
    }),
  );
}
const slugs = (list: readonly Country[]) => list.map((c) => c.slug);

describe("three figures or no page", () => {
  it("the owner has the countries with three stored key figures, in the list's order; one with two has no page", () => {
    expect(MIN_KEY_FIGURES).toBe(3);
    expect(slugs(listedOf(FIVE, read("owner"), "owner"))).toEqual(["kazakhstan", "uzbekistan", "kyrgyzstan", "armenia", "azerbaijan"]);
    expect(slugs(listedOf(FIVE, read("owner", ["CBARAZNUSD"]), "owner")), "a figure not stored").toEqual(["kazakhstan", "uzbekistan", "kyrgyzstan", "armenia"]);
    // Armenia before its central bank's rate is stored (live until the first run after the migration 20261226002300)
    expect(slugs(listedOf(FIVE, read("owner", ["CBAAMDUSD"]), "owner")), "the dram's rate not stored yet").toEqual(["kazakhstan", "uzbekistan", "kyrgyzstan", "azerbaijan"]);
    expect(listedOf(FIVE, new Map(), "owner"), "nothing in the registry yet").toEqual([]);
  });

  it("a viewer has only the countries whose three key figures are theirs to see", () => {
    expect(slugs(listedOf(FIVE, read("viewer"), "viewer"))).toEqual(["kazakhstan"]);
    // the sharing flag decides on its own: values that should not have reached this read do not list a country
    expect(slugs(listedOf(FIVE, read("owner"), "viewer"))).toEqual(["kazakhstan"]);
    expect(listedOf(FIVE, read("viewer", ["NBKKZTUSD"]), "viewer")).toEqual([]);
  });

  it("asks for the group's key figures only, each over the window its own page reads", () => {
    const windows = keyWindowsOf(FIVE, TODAY);
    expect(windows.flatMap((w) => w.ids).sort()).toEqual(FIVE.flatMap(idsOf).sort());
    expect(new Set(windows.map((w) => w.since)).size, "one window per first day").toBe(windows.length);
    const kz = countryOf("kazakhstan")!;
    for (const id of idsOf(kz)) {
      const page = windowsOf(kz, TODAY).find((w) => w.ids.includes(id))!.since;
      expect(windows.find((w) => w.ids.includes(id))!.since, id).toBe(page);
    }
  });

  // PLAN-0012 T5: the policy rate changes nothing in who has which page, and the group's read never names it.
  it("the policy rate is not asked for by the group's read and is not one of the three: a viewer's list and the owner's are as before", () => {
    const policy = FIVE.flatMap(policyIdsOf);
    expect(policy.length).toBe(5);
    const asked = keyWindowsOf(FIVE, TODAY).flatMap((w) => w.ids);
    for (const id of policy) expect(asked, id).not.toContain(id);
    // even with its rows in what was read, marked shareable: two figures and a policy rate are no page, for either role
    const withPolicy = (role: "owner" | "viewer", without: string[]) =>
      new Map([...read(role, without), ...policy.map((id) => [id, { row: { id }, shareable: true, points: [{ date: "2026-12-01", value: 1 }], lastUpdate: null } as unknown as SeriesData] as const)]);
    expect(slugs(listedOf(FIVE, withPolicy("owner", ["NBKKZTUSD"]), "owner"))).toEqual(["uzbekistan", "kyrgyzstan", "armenia", "azerbaijan"]);
    expect(listedOf(FIVE, withPolicy("viewer", ["NBKKZTUSD"]), "viewer")).toEqual([]);
  });
});
