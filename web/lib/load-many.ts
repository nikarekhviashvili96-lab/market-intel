// Reads several series at once for the logged-in user through row-level security (SPEC-0002 REQ-104 — REQ-106):
// the role, the registry rows, each source's sharing flag, and the newest value per date since a given date.
// A viewer gets no rows for a non-shareable source (RLS), so its series simply come back empty.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Point } from "./observations";
import { chunked, readAllRows } from "./paged";
import { roleAnswer as askRole, sourcesAnswer as askSources } from "./role";
import type { AppRole, SeriesRow } from "./series-data";

export type SeriesData = { row: SeriesRow; shareable: boolean; points: Point[]; lastUpdate: string | null };
export type Loaded =
  | { kind: "no-role" }
  | { kind: "readable"; role: Exclude<AppRole, null>; series: Map<string, SeriesData> };

function fail(what: string, error: { message: string } | null): never {
  throw new Error(`could not read ${what}: ${error?.message ?? "no data"}`);
}

/** `windows`: each group of series ids with the first observation date it needs. */
export async function loadMany(supabase: SupabaseClient, windows: { ids: string[]; since: string }[]): Promise<Loaded> {
  const core = supabase.schema("core");
  const ids = windows.flatMap((w) => w.ids);
  // all at once (SPEC-0008 REQ-815): the role is asked beside the reads, not before them — row-level security already
  // returns nothing to an account without a role, and the answer is thrown away then
  const [roleAnswer, seriesAnswer, sourcesAnswer, ...observations] = await Promise.all([
    askRole(supabase),
    core.from("series").select("*").in("id", ids),
    askSources(supabase),
    ...windows.map((w) => readObservations(supabase, w.ids, w.since)),
  ]);
  if (roleAnswer.error) fail("the role", roleAnswer.error);
  const role = roleAnswer.data as AppRole;
  if (role !== "owner" && role !== "viewer") return { kind: "no-role" };
  if (seriesAnswer.error) fail("the registry", seriesAnswer.error);
  if (sourcesAnswer.error) fail("the sources", sourcesAnswer.error);
  const shareable = new Map((sourcesAnswer.data as { id: string; shareable: boolean }[]).map((s) => [s.id, s.shareable]));

  const series = new Map<string, SeriesData>();
  for (const row of seriesAnswer.data as SeriesRow[]) {
    series.set(row.id, { row, shareable: Boolean(shareable.get(row.source_id)), points: [], lastUpdate: null });
  }
  for (const rows of observations) {
    for (const o of rows) {
      const s = series.get(o.series_id);
      if (!s) continue;
      s.points.push({ date: o.observation_date, value: Number(o.value) });
      if (s.lastUpdate === null || o.as_of > s.lastUpdate) s.lastUpdate = o.as_of;
    }
  }
  return { kind: "readable", role, series };
}

export type ObservationRow = { series_id: string; observation_date: string; value: number | string; as_of: string };
type Row = ObservationRow;

// One read may span about this many rows (a deep page makes the database skip every row before it) and this many
// series (they travel in the request's address).
const ROWS_PER_READ = 10_000;
const IDS_PER_READ = 100;

/** How many series one read takes for a window that starts at `since`: a daily series has a row per weekday at most
 *  (a guess that only sizes the groups — a series with more rows is still read to its last row). */
export function idsPerRead(since: string, now: Date = new Date()): number {
  const days = Math.max(0, Math.ceil((now.getTime() - Date.parse(`${since}T00:00:00Z`)) / 86_400_000));
  const perSeries = Math.ceil((days * 5) / 7) + 1;
  return Math.min(IDS_PER_READ, Math.max(1, Math.floor(ROWS_PER_READ / perSeries)));
}

/** All these series in one read (D-084; one read per series before), a long window in a few groups of series, the
 *  groups at the same time. A read of more than one page asks its remaining pages side by side (lib/paged.ts), so no
 *  row is lost to the data API's row limit. Rows come back by series, then date, as before. */
export async function readObservations(supabase: SupabaseClient, ids: readonly string[], since: string): Promise<Row[]> {
  const unique = [...new Set(ids)].sort();
  const groups = await Promise.all(
    chunked(unique, idsPerRead(since)).map((group) =>
      readAllRows<Row>(
        (from, to, counted) =>
          supabase
            .schema("markets")
            .from("observations_latest")
            .select("series_id, observation_date, value, as_of", counted ? { count: "exact" } : undefined)
            .in("series_id", group)
            .gte("observation_date", since)
            .order("series_id", { ascending: true })
            .order("observation_date", { ascending: true })
            .range(from, to),
        "the observations",
      ),
    ),
  );
  const bySeries = new Map<string, Row[]>(unique.map((id) => [id, []]));
  for (const rows of groups) for (const row of rows) bySeries.get(row.series_id)?.push(row);
  return unique.flatMap((id) => bySeries.get(id) ?? []);
}
