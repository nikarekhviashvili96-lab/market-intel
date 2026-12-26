// "Policy rates and inflation" on the page Today (SPEC-0023 REQ-2309): which stored series each of the three charts
// draws, under which exact name. Pure. The targets and the measures they are set on, each with its source:
// docs/domain/georgia-sources.md "NBG — the inflation target" (3 %, consumer prices) and docs/domain/fred.md "SPEC-0023
// series" (2 %, the PCE price index — so never drawn against the US CPI).
import { easternDate, isStale } from "./business-days";
import { monthsBefore } from "./company/ranges";
import { formatValue } from "./format";
import type { SeriesData } from "./load-many";
import type { Point } from "./observations";
import { rowsByDate, yoy, type ChartRow } from "./transforms";

export const RATE_IDS = ["NBGPOLICYRATE", "GEOSTATCPIYOY", "DFEDTARU", "DFF", "PCEPI", "CPIAUCSL"] as const;
const MONTHS_SHOWN = 60;
/** Before the chart's first day: the year a change on a year needs, and the last rate decision. */
const MONTHS_BEFORE = 14;

export type RateLine = { key: string; name: string; color: string; dashed?: boolean; step?: boolean; digits?: number };
export type RateChart = {
  id: "rates" | "georgia" | "us";
  title: string;
  lines: RateLine[];
  rows: ChartRow[];
  /** Each stored line's newest value, in the lines' order. */
  latest: { name: string; value: string; date: string; stale: boolean }[];
  note: string | null;
};

/** The first day the block's series are read from. */
export const ratesSince = (now: Date): string => monthsBefore(now.toISOString().slice(0, 10), MONTHS_SHOWN + MONTHS_BEFORE);

/** A rate as steps: from the chart's first day with the rate then in force, only the days it changed, and its last. */
function steps(points: readonly Point[], from: string): Point[] {
  const before = points.findLast((p) => p.date <= from);
  const all = [...(before ? [{ date: from, value: before.value }] : []), ...points.filter((p) => p.date > from)];
  return all.filter((p, i) => i === 0 || i === all.length - 1 || p.value !== all[i - 1].value);
}

/** What a viewer sees of this block: Georgia's inflation, as on /economy/georgia (REQ-2311(a)). Row-level security alone
 *  would also show the two series of the shared FRED source. */
/** FRED's two sources in the registry: "fred" (shared) and "fred-third-party" (not shared). */
const FRED_SOURCE = /^fred(-|$)/;
const FOR_A_VIEWER: ReadonlySet<string> = new Set(["GEOSTATCPIYOY"]);

export function policyRates(series: ReadonlyMap<string, SeriesData>, now: Date, role: "owner" | "viewer"): { charts: RateChart[]; credits: string[]; fred: boolean } {
  const from = monthsBefore(now.toISOString().slice(0, 10), MONTHS_SHOWN);
  const today = easternDate(now);
  const used: SeriesData[] = [];
  const has = (id: string) => ((role === "owner" || FOR_A_VIEWER.has(id)) && series.get(id)?.points.length ? series.get(id)! : null);
  const latest = (s: SeriesData, name: string, points: readonly Point[], digits: number) => {
    used.push(s);
    const { date, value } = points.at(-1)!;
    return { name, value: formatValue(value, "%", digits), date, stale: isStale(date, today, s.row.stale_after_business_days) };
  };
  const charts: RateChart[] = [];

  const georgia = has("NBGPOLICYRATE");
  const us = has("DFEDTARU") ?? has("DFF");
  if (georgia || us) {
    const drawn = {
      ...(georgia ? { georgia: steps(georgia.points, from) } : {}),
      ...(us ? { us: steps(us.points, from) } : {}),
    } as Record<string, Point[]>;
    // a decision holds until the next one: the National Bank's rate is drawn to the chart's last day
    const end = Object.values(drawn).map((p) => p.at(-1)!.date).reduce((a, b) => (b > a ? b : a));
    if (georgia && drawn.georgia.at(-1)!.date < end) drawn.georgia.push({ date: end, value: drawn.georgia.at(-1)!.value });
    const lines: RateLine[] = [];
    if (georgia) lines.push({ key: "georgia", name: "Georgia: National Bank's policy rate", color: "var(--line-a)", step: true });
    if (us) {
      const name = us.row.id === "DFF" ? "United States: effective federal funds rate" : "United States: federal funds target rate, upper limit";
      lines.push({ key: "us", name, color: "var(--line-b)", dashed: true, step: true });
    }
    const stored = [georgia, us].filter((s) => s !== null);
    charts.push({
      id: "rates", title: "Policy rates", lines, rows: rowsByDate(drawn, from),
      latest: stored.map((s, i) => latest(s, lines[i].name, s.points, 2)), note: null,
    });
  }

  const inflation = (id: "georgia" | "us", title: string, s: SeriesData | null, points: Point[], name: string, goal: [string, number] | null, note: string | null) => {
    const shown = points.filter((p) => p.date >= from);
    if (!s || !shown.length) return;
    const lines: RateLine[] = [{ key: "inflation", name, color: "var(--line-a)", digits: 1 }];
    if (goal) lines.push({ key: "goal", name: goal[0], color: "var(--line-c)", dashed: true, digits: 0 });
    charts.push({
      id, title, lines, rows: shown.map((p) => ({ date: p.date, inflation: p.value, ...(goal ? { goal: goal[1] } : {}) })),
      latest: [latest(s, name, shown, 1)], note,
    });
  };
  const cpi = has("GEOSTATCPIYOY");
  inflation("georgia", "Inflation in Georgia", cpi, cpi?.points ?? [], "Consumer prices (CPI), year on year", ["NBG's inflation target, 3 %", 3], null);
  const pce = yoy(has("PCEPI")?.points ?? []);
  if (pce.length) {
    inflation("us", "Inflation in the United States", has("PCEPI"), pce, "PCE price index, year on year", ["Federal Reserve's goal, 2 %", 2], null);
  } else {
    const usCpi = has("CPIAUCSL");
    inflation("us", "Inflation in the United States", usCpi, yoy(usCpi?.points ?? []), "Consumer prices, all items (CPI), year on year", null,
      "The Federal Reserve's 2 % goal is set on another measure, the PCE price index, so it is not drawn here.");
  }
  // `fred`: a series of one of FRED's two sources is drawn, so the page owes FRED's notice and terms (docs/domain/fred.md)
  return { charts, credits: [...new Set(used.map((s) => s.row.credit_line))], fred: used.some((s) => FRED_SOURCE.test(s.row.source_id ?? "")) };
}
