// Reads one series for the logged-in user through row-level security (PLAN-0001 T7; ADR-0101): the role, the
// registry row and its source's sharing flag, the newest value per date (`markets.observations_latest`) and, for
// the stale badge, the source's last run (`core.run_status`).
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Point } from "./observations";
import { roleAnswer as askRole } from "./role";
import type { AppRole, SeriesRow } from "./series-data";

const PAGE = 1000; // the data API's default row limit per request

export type LoadedSeries =
  | { kind: "no-role" }
  | { kind: "not-found" }
  | {
      kind: "readable";
      role: Exclude<AppRole, null>;
      row: SeriesRow;
      shareable: boolean;
      points: Point[];
      lastUpdate: string | null;
      lastRunFailed: boolean;
    };

function fail(what: string, error: { message: string } | null): never {
  throw new Error(`could not read ${what}: ${error?.message ?? "no data"}`);
}

export async function loadSeries(supabase: SupabaseClient, seriesId: string): Promise<LoadedSeries> {
  const core = supabase.schema("core");
  // the role, the registry row and the observations at the same time (SPEC-0008 REQ-815), then the source's two facts
  const [roleAnswer, seriesAnswer, observations] = await Promise.all([
    askRole(supabase),
    core.from("series").select("*").eq("id", seriesId).maybeSingle(),
    readAll(supabase, seriesId),
  ]);
  if (roleAnswer.error) fail("the role", roleAnswer.error);
  const role = roleAnswer.data as AppRole;
  if (role !== "owner" && role !== "viewer") return { kind: "no-role" };
  if (seriesAnswer.error) fail("the registry", seriesAnswer.error);
  if (seriesAnswer.data === null) return { kind: "not-found" };
  const row = seriesAnswer.data as SeriesRow;

  const [sourceAnswer, runAnswer] = await Promise.all([
    core.from("sources").select("shareable").eq("id", row.source_id).single(),
    core.from("run_status").select("result").eq("source_id", row.source_id).maybeSingle(),
  ]);
  if (sourceAnswer.error) fail("the source", sourceAnswer.error);
  if (runAnswer.error) fail("the run status", runAnswer.error);

  const points: Point[] = [];
  let lastUpdate: string | null = null;
  for (const o of observations) {
    points.push({ date: o.observation_date, value: Number(o.value) });
    if (lastUpdate === null || o.as_of > lastUpdate) lastUpdate = o.as_of;
  }

  return {
    kind: "readable",
    role,
    row,
    shareable: Boolean((sourceAnswer.data as { shareable: boolean }).shareable),
    points,
    lastUpdate,
    lastRunFailed: (runAnswer.data as { result: string } | null)?.result === "failed",
  };
}

type ObservationRow = { observation_date: string; value: number | string; as_of: string };

async function readAll(supabase: SupabaseClient, seriesId: string): Promise<ObservationRow[]> {
  const out: ObservationRow[] = [];
  for (let from = 0; ; from += PAGE) {
    const page = await supabase
      .schema("markets")
      .from("observations_latest")
      .select("observation_date, value, as_of")
      .eq("series_id", seriesId)
      .order("observation_date", { ascending: true })
      .range(from, from + PAGE - 1);
    if (page.error) fail("the observations", page.error);
    out.push(...(page.data as ObservationRow[]));
    if (page.data.length < PAGE) return out;
  }
}
