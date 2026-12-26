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
export function loadMany(supabase: SupabaseClient, windows: { ids: string[]; since: string }[]): Promise<Loaded> {
  return gather(supabase, windows, readObservations);
}

/** The same through `markets.closes` (ADR-0106): one call per window whatever its length, same rights. `lastUpdate` is
 *  null — that answer carries no load time. */
export function loadManyInOneAnswer(supabase: SupabaseClient, windows: { ids: string[]; since: string }[]): Promise<Loaded> {
  return gather(supabase, windows, async (client, ids, since) =>
    [...(await readCloses(client, ids, since))].flatMap(([series_id, points]) =>
      points.map((p) => ({ series_id, observation_date: p.date, value: p.value, as_of: null })),
    ),
  );
}

type Gathered = Omit<ObservationRow, "as_of"> & { as_of: string | null };
async function gather(
  supabase: SupabaseClient,
  windows: { ids: string[]; since: string }[],
  read: (supabase: SupabaseClient, ids: readonly string[], since: string) => Promise<Gathered[]>,
): Promise<Loaded> {
  const core = supabase.schema("core");
  const ids = windows.flatMap((w) => w.ids);
  // all at once (SPEC-0008 REQ-815): the role is asked beside the reads, not before them — row-level security already
  // returns nothing to an account without a role, and the answer is thrown away then
  const [roleAnswer, seriesAnswer, sourcesAnswer, ...observations] = await Promise.all([
    askRole(supabase),
    core.from("series").select("*").in("id", ids),
    askSources(supabase),
    ...windows.map((w) => read(supabase, w.ids, w.since)),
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
      if (o.as_of !== null && (s.lastUpdate === null || o.as_of > s.lastUpdate)) s.lastUpdate = o.as_of;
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

// ---------------------------------------------------------------- closes in one answer (ADR-0106)

/** THE switch of ADR-0106. On: the portfolio pages read closes with one call to `markets.closes` per 40 series
 *  (needs the migration 20261221000100 applied). Off: the paged reads of `markets.observations_latest`, as before —
 *  nothing then calls the function. Set `CLOSES_RPC=off` in the server's environment, or change this line. */
export const CLOSES_RPC = process.env.CLOSES_RPC !== "off";

/** `markets.closes` refuses more ids than this in one call; more are sent as several calls. */
export const CLOSES_MAX_IDS = 40;

const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The function's answer `{series_id: [[date, value], …]}` as points per asked id: an id the answer lacks (no rows,
 *  or none this account may read) gets an empty list; a key that was not asked is ignored. Anything else than that
 *  shape, or dates out of order, is an error — never a quietly shorter history. */
export function parseCloses(answer: unknown, ids: readonly string[]): Map<string, Point[]> {
  const bad = (why: string): never => {
    throw new Error(`could not read the closes: ${why}`);
  };
  if (answer === null || typeof answer !== "object" || Array.isArray(answer)) bad("the answer is not an object");
  const given = answer as Record<string, unknown>;
  const out = new Map<string, Point[]>();
  for (const id of ids) {
    const pairs = Object.hasOwn(given, id) ? given[id] : [];
    if (!Array.isArray(pairs)) bad(`${id} is not a list`);
    const points: Point[] = [];
    for (const pair of pairs as unknown[]) {
      if (!Array.isArray(pair) || pair.length !== 2) bad(`${id} holds something that is not a [date, value] pair`);
      const [date, raw] = pair as [unknown, unknown];
      if (typeof date !== "string" || !DAY.test(date)) bad(`${id} holds a date that is not YYYY-MM-DD`);
      if (typeof raw !== "number" && typeof raw !== "string") bad(`${id} holds a value that is not a number`);
      const value = Number(raw);
      if (raw === "" || !Number.isFinite(value)) bad(`${id} holds a value that is not a number`);
      if (points.length && points[points.length - 1].date >= (date as string)) bad(`${id}'s dates are not ascending`);
      points.push({ date: date as string, value });
    }
    out.set(id, points);
  }
  return out;
}

/** The closes of these series since `since`, per id (every asked id is in the map), dates ascending — what the
 *  portfolio pages need: no `as_of`. One call per 40 series through `markets.closes`, which runs with this account's
 *  own rights (row-level security decides, as for the view); with `viaRpc` off, the paged reads. */
export async function readCloses(
  supabase: SupabaseClient,
  ids: readonly string[],
  since: string,
  viaRpc: boolean = CLOSES_RPC,
): Promise<Map<string, Point[]>> {
  const unique = [...new Set(ids)].sort();
  const out = new Map<string, Point[]>(unique.map((id) => [id, []]));
  if (!unique.length) return out;
  if (!viaRpc) {
    for (const o of await readObservations(supabase, unique, since)) {
      out.get(o.series_id)?.push({ date: o.observation_date, value: Number(o.value) });
    }
    return out;
  }
  const groups = await Promise.all(
    chunked(unique, CLOSES_MAX_IDS).map(async (group) => {
      const answer = await supabase.schema("markets").rpc("closes", { p_ids: group, p_since: since });
      if (answer.error) fail("the closes", answer.error);
      return parseCloses(answer.data, group);
    }),
  );
  for (const group of groups) for (const [id, points] of group) out.set(id, points);
  return out;
}
