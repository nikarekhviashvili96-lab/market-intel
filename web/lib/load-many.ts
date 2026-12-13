// Reads several series at once for the logged-in user through row-level security (SPEC-0002 REQ-104 — REQ-106):
// the role, the registry rows, each source's sharing flag, and the newest value per date since a given date.
// A viewer gets no rows for a non-shareable source (RLS), so its series simply come back empty.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Point } from "./observations";
import { roleAnswer as askRole } from "./role";
import type { AppRole, SeriesRow } from "./series-data";

const PAGE = 1000; // the data API's default row limit per request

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
    core.from("sources").select("id, shareable"),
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

/** Every series in its own request, all at the same time (REQ-815): a year of daily rows for a dozen series used to
 *  come back in pages of 1000, one page after another. Rows come back by series, then date, as before. */
export async function readObservations(supabase: SupabaseClient, ids: string[], since: string): Promise<Row[]> {
  const perSeries = await Promise.all([...new Set(ids)].sort().map((id) => readPaged(supabase, [id], since)));
  return perSeries.flat();
}

async function readPaged(supabase: SupabaseClient, ids: string[], since: string): Promise<Row[]> {
  const out: Row[] = [];
  for (let from = 0; ; from += PAGE) {
    const page = await supabase
      .schema("markets")
      .from("observations_latest")
      .select("series_id, observation_date, value, as_of")
      .in("series_id", ids)
      .gte("observation_date", since)
      .order("series_id", { ascending: true })
      .order("observation_date", { ascending: true })
      .range(from, from + PAGE - 1);
    if (page.error) fail("the observations", page.error);
    out.push(...(page.data as Row[]));
    if (page.data.length < PAGE) return out;
  }
}
