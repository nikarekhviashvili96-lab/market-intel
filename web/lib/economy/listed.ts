// "Three figures or no page" (SPEC-0018 REQ-1803, REQ-1806; PLAN-0010 T8): the countries of a group that a reader has —
// those with at least three key figures stored and visible to that reader, in the list's order. Worked out from one
// read of the group's key figures through the same kept reader the pages use (lib/cached.ts, one entry per role), so
// a second visit asks the database for nothing more. Who may see a source is the database's answer, never a list here.
import type { SupabaseClient } from "@supabase/supabase-js";
import { cachedMany } from "@/lib/cached";
import type { SeriesData } from "@/lib/load-many";
import { monthsBefore } from "@/lib/transforms";
import { COUNTRIES, type Country, type CountryGroup } from "./countries";

export const MIN_KEY_FIGURES = 3;

// A policy rate (SPEC-0018 REQ-1820) is not one of the three: it is the owner's alone and this read never asks for it,
// so who has which page stays what it was before the rate joined (PLAN-0012, deviations).
const keyIds = (entry: Country): string[] => entry.keyFigures.tiles.flatMap((t) => (t.kind === "series" ? [t.base] : []));

/** One read of every key figure of these countries, each over the window its own page reads it, so that a figure
 *  counted here is a figure the page draws. */
export function keyWindowsOf(entries: readonly Country[], today: string): { ids: string[]; since: string }[] {
  const bySince = new Map<string, string[]>();
  for (const entry of entries) {
    const keys = new Set(keyIds(entry));
    for (const read of entry.reads) {
      const since = "months" in read ? monthsBefore(today, read.months) : read.since;
      const ids = read.ids.filter((id) => keys.has(id));
      if (ids.length) bySince.set(since, [...(bySince.get(since) ?? []), ...ids]);
    }
  }
  return [...bySince].map(([since, ids]) => ({ ids, since }));
}

/** The countries this reader has, from what was read for them. */
export function listedOf(entries: readonly Country[], series: Map<string, SeriesData>, role: "owner" | "viewer"): Country[] {
  const visible = (id: string) => {
    const s = series.get(id);
    return Boolean(s && s.points.length > 0 && (role === "owner" || s.shareable));
  };
  return entries.filter((entry) => keyIds(entry).filter(visible).length >= MIN_KEY_FIGURES);
}

export type Listed = { kind: "no-role" } | { kind: "readable"; countries: Country[] };

/** The countries of a group that the signed-in reader has. */
export async function listedCountries(supabase: SupabaseClient, group: CountryGroup, now: Date): Promise<Listed> {
  const entries = COUNTRIES.filter((c) => c.group === group);
  const loaded = await cachedMany(supabase, keyWindowsOf(entries, now.toISOString().slice(0, 10)));
  return loaded.kind === "no-role" ? loaded : { kind: "readable", countries: listedOf(entries, loaded.series, loaded.role) };
}
