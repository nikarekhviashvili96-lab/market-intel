// The Radar's filters (SPEC-0013 REQ-1302–REQ-1306, REQ-1314): institutions and themes (each multi-select), type, date
// range, sort and page — all in the address, so a filtered view is a link. Each filter's counts are taken over the items
// that pass every OTHER filter (so a button says how many it would add), and the list and its counts use every
// matching item; only the list is cut into pages.
import { PAGE_SIZE, pageCount, pageOf, pageSlice } from "./pager";
import { RADAR_IDS } from "./radar-institutions";
import { THEME_NAMES, themeOf, themeStyle, type ThemeName } from "./radar-theme";

export const RANGES = [
  { id: "7d", label: "7 days", days: 7 },
  { id: "30d", label: "30 days", days: 30 },
  { id: "90d", label: "90 days", days: 90 },
  { id: "all", label: "All", days: null },
] as const;
export type RangeId = (typeof RANGES)[number]["id"];
export const DEFAULT_RANGE: RangeId = "all";

export const TYPES = ["Press release", "Speech", "Publication", "Letter", "Statement", "News"] as const;
export type ItemType = (typeof TYPES)[number];

export type RadarState = {
  inst: string[];
  themes: ThemeName[];
  type: ItemType | null;
  range: RangeId;
  byInstitution: boolean;
  page: number;
};

type Params = Record<string, string | string[] | undefined>;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** A theme's address word: its short name ("economy", "ai", "other"). */
export const themeSlug = (t: ThemeName) => slug(themeStyle(t).short);
export const typeSlug = (t: ItemType) => slug(t.split(" ")[0]);

/** What kind of publication a stored category is: the feeds' own labels ("Press release", "Speech", "Letter"), and the
 *  Fed's feed, whose category names a topic, counts as press releases (ingest/feeds.py). FINMA's speeches are its
 *  "Addresses and specialist articles". */
export function typeOf(sourceId: string, category: string): ItemType {
  if (sourceId === "fed") return "Press release";
  if (/speech|testimony|remarks|interview|addresses/i.test(category)) return "Speech";
  if (/press/i.test(category)) return "Press release";
  if (/letter/i.test(category)) return "Letter";
  if (/statement/i.test(category)) return "Statement";
  if (/publication|report|paper|review|bulletin/i.test(category)) return "Publication";
  return "News";
}

export function parseRadar(params: Params): Omit<RadarState, "page"> & { asked: string } {
  const list = (v: string | string[] | undefined) => one(v).split(",").map((s) => s.trim()).filter(Boolean);
  const inst = RADAR_IDS.filter((id) => list(params.i).includes(id));
  const themes = THEME_NAMES.filter((t) => list(params.t).includes(themeSlug(t)));
  const type = TYPES.find((t) => typeSlug(t) === one(params.type)) ?? null;
  const range = RANGES.find((r) => r.id === one(params.range))?.id ?? DEFAULT_RANGE;
  return { inst, themes, type, range, byInstitution: one(params.sort) === "institution", asked: one(params.page) };
}

export function radarHref(s: Omit<RadarState, "page"> & { page?: number }): string {
  const q = new URLSearchParams();
  // one address per view: the lists in the page's own order, whatever order they were clicked in
  const inst = RADAR_IDS.filter((id) => s.inst.includes(id));
  const themes = THEME_NAMES.filter((t) => s.themes.includes(t));
  if (inst.length) q.set("i", inst.join(","));
  if (themes.length) q.set("t", themes.map(themeSlug).join(","));
  if (s.type) q.set("type", typeSlug(s.type));
  if (s.range !== DEFAULT_RANGE) q.set("range", s.range);
  if (s.byInstitution) q.set("sort", "institution");
  if (s.page && s.page > 1) q.set("page", String(s.page));
  const qs = q.toString().replace(/%2C/g, ",");
  return qs ? `/regulatory/radar?${qs}` : "/regulatory/radar";
}

/** Adds the value to the list, or takes it out if it is there (a multi-select button). */
export function toggle<T>(list: readonly T[], value: T): T[] {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

export type RadarItem = { source_id: string; title: string; category: string; published_at: string; link?: string };
export type Labeled<T> = T & { theme: ThemeName; type: ItemType };

export function applyRadar<T extends RadarItem>(items: readonly T[], s: Omit<RadarState, "page">, asked: string, now: Date) {
  const days = RANGES.find((r) => r.id === s.range)?.days ?? null;
  const since = days === null ? null : new Date(now.getTime() - days * 86_400_000).toISOString();
  const all: Labeled<T>[] = items.map((it) => ({ ...it, theme: themeOf(it.title), type: typeOf(it.source_id, it.category) }));
  const pass = {
    inst: (it: Labeled<T>) => !s.inst.length || s.inst.includes(it.source_id),
    theme: (it: Labeled<T>) => !s.themes.length || s.themes.includes(it.theme),
    type: (it: Labeled<T>) => !s.type || it.type === s.type,
    range: (it: Labeled<T>) => since === null || it.published_at >= since,
  };
  const but = (skip: keyof typeof pass) =>
    all.filter((it) => (Object.keys(pass) as (keyof typeof pass)[]).every((k) => k === skip || pass[k](it)));
  const count = <K extends string>(rows: Labeled<T>[], key: (it: Labeled<T>) => K) => {
    const m = new Map<K, number>();
    for (const it of rows) m.set(key(it), (m.get(key(it)) ?? 0) + 1);
    return m;
  };
  const order = new Map(RADAR_IDS.map((id, i) => [id, i]));
  // items of the same moment stand by their address, so the Radar and Today's three newest never differ
  const newest = (a: RadarItem, b: RadarItem) =>
    b.published_at.localeCompare(a.published_at) || (a.link ?? "").localeCompare(b.link ?? "");
  const matching = but("none" as keyof typeof pass).sort((a, b) =>
    s.byInstitution ? (order.get(a.source_id) ?? 99) - (order.get(b.source_id) ?? 99) || newest(a, b) : newest(a, b),
  );
  const pages = pageCount(matching.length);
  const page = pageOf(asked, pages);
  return {
    matching,
    shown: pageSlice(matching, page),
    page,
    pages,
    byInstitution: count(but("inst"), (it) => it.source_id),
    byTheme: count(but("theme"), (it) => it.theme),
    byType: count(but("type"), (it) => it.type),
    pageSize: PAGE_SIZE,
  };
}
