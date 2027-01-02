// The formula of a measure as a drawing, filled with a company's own figures (the owner's order of 2026-12-31, D-762: "the formula and the
// figures come from the same definition the program calculates with"). It reads the stored `expression` of the measure's definition, the
// text ingest/companies/measures.py calculates, and puts the stored rows into it: a line is a figure the value rests on, another measure
// its own stored value. No formula is written here. Before a formula is shown it is worked out once with the unrounded figures and must give
// the stored value; what cannot be drawn, or does not give it, says so in a sentence (`why`) and is never guessed.
import { formatDate } from "@/lib/format";
import type { Definition, FigureRow, MeasureRow, QuarterRow, Stored } from "./load";
import type { Shown } from "./periods";
import { NET_CASH, reportOrder, wordsBelowZero, type Period } from "./view";
import { long, percent, plainDays, short, upper, type Unit } from "./words";

export type Op = "+" | "-" | "*" | "/";
export type Node = { is: "number"; value: number } | { is: "name"; name: string } | { is: "call"; fn: string; args: Node[] } | { is: "minus"; of: Node } | { is: "op"; op: Op; left: Node; right: Node };

/** The expression's language as ingest/companies/registry.py `expression` allows it: names, whole numbers, + - * /, brackets and calls. */
export function parseExpression(text: string): Node {
  const tokens = [...text.matchAll(/\s*([A-Za-z_][A-Za-z0-9_]*|\d+|[-+*/(),])/gy)].map((m) => m[1]);
  if (tokens.join("") !== text.replace(/\s+/g, "")) throw new Error("a sign the formula's language does not have");
  let at = 0;
  const take = (wanted?: string): string => {
    if (at >= tokens.length || (wanted !== undefined && tokens[at] !== wanted)) throw new Error("the formula ends where it should go on");
    return tokens[at++];
  };
  const one = (): Node => {
    const token = take();
    if (token === "(") {
      const inside = sum();
      take(")");
      return inside;
    }
    if (token === "-") return { is: "minus", of: one() };
    if (/^\d/.test(token)) return { is: "number", value: Number(token) };
    if (!/^[A-Za-z_]/.test(token)) throw new Error("a sign where a name should stand");
    if (tokens[at] !== "(") return { is: "name", name: token };
    take("(");
    const args: Node[] = [];
    while (tokens[at] !== ")") {
      args.push(sum());
      if (tokens[at] !== ")") take(",");
    }
    take(")");
    return { is: "call", fn: token, args };
  };
  const chain = (next: () => Node, ops: string[]) => (): Node => {
    let left = next();
    while (ops.includes(tokens[at])) left = { is: "op", op: take() as Op, left, right: next() };
    return left;
  };
  const product = chain(one, ["*", "/"]);
  const sum: () => Node = chain(product, ["+", "-"]);
  const whole = sum();
  if (at !== tokens.length) throw new Error("the formula goes on where it should end");
  return whole;
}

/** The drawing: `part` is a place in the list of the parts, the same in every period. */
export type Drawn =
  | { is: "number"; value: number }
  | { is: "part"; part: number }
  | { is: "op"; op: Op; left: Drawn; right: Drawn }
  /** The mean of the opening and the closing value; `what` names what is averaged. */
  | { is: "average"; what: string; opening: Drawn; closing: Drawn }
  /** The root of so many yearly steps. */
  | { is: "root"; of: Drawn; steps: number };
/** One figure of the formula: its everyday name; its exact one, where it is another; for a measure its definition's words. */
export type Part = { label: string; exact: string | null; how: string | null };
/** One part in one period. */
export type Filled = {
  text: string;
  period: string;
  /** The source's own name of the figure; null for what is calculated. */
  place: string | null;
  /** How it was made, where it is no single figure of a report. */
  made: string | null;
  /** The reports it stands in, by their place in the page's list. */
  reports: number[];
};
export type InPeriod = { result: string; /** The page's words beside a multiple below zero: "More cash than debt". */ said?: string; parts: Filled[] } | { why: string };
export type Formula = {
  id: string;
  /** The everyday name, and the exact one of the registry. */
  short: string;
  label: string;
  words: string;
  tells: string | null;
  better: Definition["better"];
  tree: Drawn | null;
  parts: Part[];
  /** By the period's name, as the details of a row have it. */
  at: Record<string, InPeriod>;
  /** The same measure over the periods of the screen, the oldest first; empty for one period alone, and for what rests on the stored
   *  close: an older period keeps the close it was calculated with. */
  history: { name: string; head: string; text: string | null; value: number | null }[];
};

/** Whether an expression calculates something: a line shown as it is, or with a minus, has no formula to draw. */
export const isCalculated = (node: Node): boolean => node.is === "op" || (node.is === "call" && node.fn !== "if_filed") || (node.is === "minus" && isCalculated(node.of));
/** A name inside a sentence: its first letter is small, unless it is a short form such as EBITDA. */
export const lowered = (name: string): string => (/^[A-Z][a-z]/.test(name) ? name.charAt(0).toLowerCase() + name.slice(1) : name);

const DAY = 86_400_000;
const time = (day: string): number => Date.parse(`${day}T00:00:00Z`);
const moved = (day: string, by: number): string => new Date(time(day) + by * DAY).toISOString().slice(0, 10);
const daysOf = (start: string, end: string): number => (time(end) - time(start)) / DAY;
/** How far the end of a year may lie from the same day of another one (years of 52 and 53 weeks). */
const ABOUT = 12;

/** One value of a measure with all it rests on: a row of the years, of the last twelve months or of a quarter. */
type Standing = { version: number; unit: Unit; value: number | null; currency: string | null; start: string | null; end: string | null; figures: FigureRow[]; notes: string[]; close: { day: string; price: number } | null };
type Value = { value: number; text: string; period: string; place: string | null; made: string | null; documents: string[] };
/** Which value of a part is meant: so many years back, and the one its period opened with. */
type When = { back: number; opening: boolean };
type Leaf = { name: string; kind: "line" | "measure" | "tax" | "close"; /** The filing may have no line for it. */ perhaps: boolean; /** The last one known. */ latest: boolean; when: When };
/** Why a formula is not drawn, in the words the reader sees. */
class Why extends Error {}

const write = (value: number, unit: Unit, currency: string | null): string => (unit === "percent" || unit === "rate" ? percent(value) : long(value, unit, currency));
const papers = (used: readonly FigureRow[]): string[] => [...new Set(used.map((f) => f.document_id))];
const span = (start: string, end: string): string => `${formatDate(start)} to ${formatDate(end)}`;

/** An amount over a period from the figures a value rests on: the figure itself; a year to date less the part of it before, which makes a
 *  quarter; or the year, the months since and the same months of the year before, which make the last twelve. */
function flow(used: readonly FigureRow[], end: string, start: string | null, length: number): { value: number; from: FigureRow[]; made: string | null } | null {
  const fits = (from: string): boolean => (start ? from === start : Math.abs(daysOf(from, end) - length) <= ABOUT);
  const its = used.filter((f) => f.period_start !== null);
  const whole = its.find((f) => f.period_end === end && fits(f.period_start!));
  if (whole) return { value: whole.value, from: [whole], made: null };
  for (const later of its.filter((f) => f.period_end === end)) {
    const before = its.find((f) => f.period_start === later.period_start && f.period_end < end && fits(moved(f.period_end, 1)));
    if (before) return { value: later.value - before.value, from: [later, before], made: "The year to date, less the part of it before this quarter." };
    const year = its.find((f) => f.period_end === moved(later.period_start!, -1));
    const same = year && its.find((f) => f !== year && f.period_start === year.period_start && fits(moved(f.period_end, 1)));
    if (year && same) return { value: year.value + later.value - same.value, from: [year, later, same], made: "The fiscal year, plus the months since, less the same months of the year before." };
  }
  return null;
}

type View = "year" | "quarter" | "twelve";
/** Whether a formula worked out again gives the stored value: the one tolerance of this file. */
const gives = (again: number, value: number): boolean => Math.abs(again - value) <= 1e-6 * Math.max(Math.abs(value), Math.abs(again), 1e-3);

/** What reads a stored expression and fills it with a company's stored rows: shared by the drawing and by `reckoner`. */
function machinery(stored: Stored, view: View) {
  const placeOf = new Map(reportOrder(stored).map((d, i) => [d.id, i]));
  const figures = new Map(stored.figures.map((f) => [f.id, f]));
  const lines = new Map([...stored.lines].sort((a, b) => a.version - b.version).map((l) => [l.id, l]));
  const newest = new Map([...stored.definitions].sort((a, b) => a.version - b.version).map((d) => [d.id, d]));
  const everyday = (d: Definition): string => d.short ?? d.label;

  const all = (ids: readonly number[]): FigureRow[] => ids.flatMap((n) => figures.get(n) ?? []);
  const closeOf = ({ close_day: day, close_price: price }: MeasureRow | QuarterRow): Standing["close"] => (day && price !== null ? { day, price } : null);
  const ofMeasure = (m: MeasureRow): Standing => ({ ...m, version: m.measure_version, start: m.period_start, end: m.period_end, figures: all(stored.rests.get(m.id) ?? []), close: closeOf(m) });
  const ofQuarter = (q: QuarterRow): Standing => ({ ...q, version: q.item_version, start: q.period_start, end: q.period_end, figures: all(q.figure_ids), close: closeOf(q) });
  const rows = new Map(stored.measures.filter((m) => m.segment === null).map((m) => [`${m.measure_id}|${m.basis === "fiscal year" ? m.fiscal_year : "twelve"}`, m]));
  const quarters = new Map((view === "quarter" ? (stored.quarters ?? []) : []).map((q) => [`${q.kind}|${q.item_id}|${q.quarter_end}`, q]));
  /** A measure's own row in a period of the screen, or so many years before it. */
  const standing = (id: string, period: Period, back = 0): Standing | null => {
    if (view === "quarter") {
      const q = back ? undefined : quarters.get(`measure|${id}|${period.end}`);
      return q ? ofQuarter(q) : null;
    }
    const m = period.year !== null ? rows.get(`${id}|${period.year - back}`) : back ? undefined : rows.get(`${id}|twelve`);
    return m ? ofMeasure(m) : null;
  };

  // ── the drawing: one for each definition, without any figure ──
  const nameOf = ({ name, kind }: Pick<Leaf, "name" | "kind">): string => {
    const measure = newest.get(name);
    return kind === "close" ? "Last closing price" : kind === "line" ? (lines.get(name)?.name ?? name) : measure ? everyday(measure) : name;
  };
  function draw(expression: string): { tree: Drawn; leaves: Leaf[] } {
    const leaves: Leaf[] = [];
    const leaf = (name: string, kind: Leaf["kind"], when: When, more: Partial<Leaf> = {}): Drawn => {
      const there = leaves.findIndex((o) => o.name === name && o.when.back === when.back && o.when.opening === when.opening);
      return { is: "part", part: there >= 0 ? there : leaves.push({ name, kind, when, perhaps: false, latest: false, ...more }) - 1 };
    };
    const kindOf = (name: string): "line" | "measure" => {
      if (lines.has(name)) return "line";
      if (newest.has(name)) return "measure";
      throw new Why("The formula names something that is not stored.");
    };
    const inWords = (node: Node): string => {
      if (node.is === "name") return nameOf({ name: node.name, kind: kindOf(node.name) });
      if (node.is === "op") return `${inWords(node.left)} ${{ "+": "plus", "-": "less", "*": "times", "/": "over" }[node.op]} ${lowered(inWords(node.right))}`;
      throw new Why("The formula averages something this drawing does not know.");
    };
    const go = (node: Node, when: When): Drawn => {
      if (node.is === "number") return node;
      if (node.is === "minus") return { is: "op", op: "-", left: { is: "number", value: 0 }, right: go(node.of, when) };
      if (node.is === "op") return { is: "op", op: node.op, left: go(node.left, when), right: go(node.right, when) };
      if (node.is === "name") return leaf(node.name, kindOf(node.name), when);
      const [first, second] = node.args;
      switch (node.fn) {
        case "tax_rate": return leaf("tax_rate_used", "tax", when);
        case "close": return leaf("close", "close", when);
        case "opening": return go(first, { ...when, opening: true });
        case "prior": return go(first, { ...when, back: when.back + 1 });
        case "average": return { is: "average", what: inWords(first), opening: go(first, { ...when, opening: true }), closing: go(first, when) };
        case "if_filed": if (first.is === "name") return leaf(first.name, kindOf(first.name), when, { perhaps: true }); break;
        case "latest": if (first.is === "name") return leaf(first.name, kindOf(first.name), when, { latest: true }); break;
        case "average_growth": if (second.is === "number") {
          const ratio: Drawn = { is: "op", op: "/", left: go(first, when), right: go(first, { ...when, back: when.back + second.value }) };
          return { is: "op", op: "-", left: { is: "root", of: ratio, steps: second.value }, right: { is: "number", value: 1 } };
        }
      }
      throw new Why("The formula uses a step this drawing does not know.");
    };
    const node = parseExpression(expression);
    if (node.is === "call" && node.fn === "tax_rate") throw new Why("This rate follows a rule with several cases, so it cannot be drawn as one formula.");
    return { tree: go(node, { back: 0, opening: false }), leaves };
  }

  // ── the figures of one period ──
  const missing = (leaf: Pick<Leaf, "name" | "kind">): Why => new Why(`We do not have “${nameOf(leaf)}” for one of the periods this formula needs.`);
  function lineValue(name: string, stand: Standing, when: When, period: Period): Value | null {
    const line = lines.get(name)!;
    const used = stand.figures.filter((f) => f.line_id === name && f.segment === null);
    let end: string | undefined = stand.end!;
    if (when.back) {
      const wanted = time(end) - when.back * 365.25 * DAY;
      const apart = (day: string): number => Math.abs(time(day) - wanted);
      end = used.map((f) => f.period_end).filter((day) => apart(day) <= ABOUT * DAY).sort((a, b) => apart(a) - apart(b))[0];
    }
    if (when.opening) end = when.back || !stand.start ? undefined : moved(stand.start, -1);
    if (!end) return null;
    if (line.period === "date") {
      const f = used.find((one) => one.period_end === end);
      return f ? { value: f.value, text: write(f.value, f.unit, f.currency), period: formatDate(end), place: f.place, made: null, documents: [f.document_id] } : null;
    }
    const found = stand.start ? flow(used, end, when.back ? null : stand.start, daysOf(stand.start, stand.end!)) : null;
    if (found) {
      const [first] = found.from;
      return {
        value: found.value, text: write(found.value, first.unit, first.currency), made: found.made, place: found.made ? null : first.place, documents: papers(found.from),
        period: when.back && found.made ? `To ${formatDate(end)}` : span(when.back ? first.period_start! : stand.start!, end),
      };
    }
    // a line of the quarter that the job made in another way: its own stored row
    const q = when.back ? undefined : quarters.get(`line|${name}|${period.end}`);
    if (!q || q.value === null || q.period_start !== stand.start || q.period_end !== end) return null;
    return { value: q.value, text: write(q.value, q.unit, q.currency), period: span(q.period_start!, end), place: null, made: q.calculated ? `${plainDays(q.calculated)}.` : null, documents: papers(all(q.figure_ids)) };
  }
  /** Another measure: its own stored value in that period, or its own definition worked out with the figures this value rests on. */
  function measureValue(leaf: Leaf, stand: Standing, when: When, period: Period, above: readonly string[]): Value {
    const definition = newest.get(leaf.name)!;
    // what stood when the year began is what stood when the year before ended
    const its = when.back && when.opening ? null : standing(leaf.name, period, when.back || Number(when.opening));
    const day = when.opening && stand.start ? moved(stand.start, -1) : null;
    const fits = its && its.version === definition.version && (when.back ? true : day ? its.end === day : its.start === stand.start && its.end === stand.end);
    const overTime = its?.figures.some((f) => f.period_start !== null);
    if (fits && its.value !== null) return { value: its.value, text: write(its.value, its.unit, its.currency), period: overTime ? span(its.start!, its.end!) : formatDate(its.end!), place: null, made: null, documents: papers(its.figures) };
    if (above.includes(leaf.name) || !definition.expression) throw missing(leaf);
    const inner = draw(definition.expression);
    const values = inner.leaves.map((one) => leafValue(one, stand, { back: one.when.back + when.back, opening: one.when.opening || when.opening }, period, [...above, leaf.name]));
    const value = evaluate(inner.tree, values.map((v) => v.value));
    return { value, text: write(value, definition.unit, stand.figures.find((f) => f.currency)?.currency ?? null), period: values[0].period, place: null, made: null, documents: [...new Set(values.flatMap((v) => v.documents))] };
  }
  function taxValue(leaf: Leaf, stand: Standing, when: When, period: Period): Value {
    const when_ = span(stand.start!, stand.end!);
    const its = standing(leaf.name, period);
    if (its && its.value !== null && its.start === stand.start && its.end === stand.end) return { value: its.value, text: percent(its.value), period: when_, place: null, made: null, documents: papers(its.figures) };
    // over the last twelve months to a quarter's end the rate has no row of its own: the job's note says when it is the statutory one
    const statutory = stand.notes.map((note) => /^US statutory tax rate of ([\d.]+)% used/.exec(note)?.[1]).find(Boolean);
    if (statutory) return { value: Number(statutory) / 100, text: percent(Number(statutory) / 100), period: when_, place: null, made: "The US statutory rate, for the reason in the notes.", documents: [] };
    const [tax, before] = [lineValue("income_tax", stand, when, period), lineValue("pretax_income", stand, when, period)];
    if (!tax || !before) throw missing(leaf);
    return { value: tax.value / before.value, text: percent(tax.value / before.value), period: when_, place: null, made: null, documents: [...new Set([...tax.documents, ...before.documents])] };
  }
  function leafValue(leaf: Leaf, stand: Standing, when: When, period: Period, above: readonly string[] = []): Value {
    if (leaf.kind === "tax") return taxValue(leaf, stand, when, period);
    if (leaf.kind === "measure") return measureValue(leaf, stand, when, period, above);
    if (leaf.kind === "close") {
      if (!stand.close) throw missing(leaf);
      return { value: stand.close.price, text: `$${stand.close.price.toFixed(2)}`, period: formatDate(stand.close.day), place: null, made: "The last closing price the site has stored.", documents: [] };
    }
    if (leaf.latest) {
      const f = stand.figures.filter((one) => one.line_id === leaf.name).sort((a, b) => b.period_end.localeCompare(a.period_end))[0];
      if (!f) throw missing(leaf);
      return { value: f.value, text: write(f.value, f.unit, f.currency), period: formatDate(f.period_end), place: f.place, made: null, documents: [f.document_id] };
    }
    const found = lineValue(leaf.name, stand, when, period);
    if (found) return found;
    if (leaf.perhaps && !stand.figures.some((f) => f.line_id === leaf.name)) return { value: 0, text: "none", period: formatDate(stand.end!), place: null, made: "The report has no line for it, so it counts as none.", documents: [] };
    throw missing(leaf);
  }
  return { placeOf, newest, everyday, standing, nameOf, draw, leafValue };
}

/** A measure's stored expression worked out from the stored figures of one period: with the close its row was made with, or with another
 *  close in its place (the owner's order of 2027-01-01, D-783: the newest stored close, ./reprice). No formula is written here: it is the
 *  definition's own. null: no row with a value, a definition other than the one the row was made with, a part that is missing, or no
 *  number. `own`: whether the row's own close gives its stored value, the proof that the figures here are those the job calculated with. */
export function reckoner(stored: Stored, view: View): (id: string, period: Period, close?: { day: string; price: number }) => { value: number; own: boolean } | null {
  const { newest, standing, draw, leafValue } = machinery(stored, view);
  return (id, period, close) => {
    const stand = standing(id, period);
    const expression = newest.get(id)?.expression;
    if (!stand || stand.value === null || !expression || stored.definitions.find((d) => d.id === id && d.version === stand.version)?.expression !== expression) return null;
    try {
      const { tree, leaves } = draw(expression);
      const worked = (its: Standing): number => evaluate(tree, leaves.map((leaf) => leafValue(leaf, its, leaf.when, period).value));
      const value = worked(close ? { ...stand, close } : stand);
      return Number.isFinite(value) ? { value, own: gives(worked(stand), stand.value) } : null;
    } catch (error) {
      if (error instanceof Why) return null;
      throw error;
    }
  };
}

/** The formula of every calculated measure of the page over these periods. */
export function buildFormulas(stored: Stored, periods: readonly Period[], view: View): Record<string, Formula> {
  const { placeOf, newest, everyday, standing, nameOf, draw, leafValue } = machinery(stored, view);

  // ── every calculated measure ──
  const found: Record<string, Formula> = {};
  for (const definition of newest.values()) {
    const { id, expression } = definition;
    const stands = periods.map((p) => standing(id, p));
    if (!expression || !stands.some((s) => s && s.value !== null)) continue;
    let drawing: ReturnType<typeof draw> | null = null;
    let never = "The stored formula could not be read.";
    try {
      if (!isCalculated(parseExpression(expression))) continue;
      drawing = draw(expression);
    } catch (error) {
      if (error instanceof Why) never = error.message;
    }
    const below = (value: number, period: Period) => wordsBelowZero(id, value, standing(id.replace("_to_ebitda", ""), period)?.value);
    const fill = (stand: Standing, value: number, period: Period): InPeriod => {
      if (!drawing) return { why: never };
      const its = stored.definitions.find((d) => d.id === id && d.version === stand.version);
      if (its?.expression !== expression) return { why: "This figure was made with an earlier definition than the one of today." };
      try {
        const values = drawing.leaves.map((leaf) => leafValue(leaf, stand, leaf.when, period));
        const again = evaluate(drawing.tree, values.map((v) => v.value));
        const turned = stand.notes.filter((note) => /^1 ADS = | US dollars for 1 /.test(note)); // a company from abroad (ingest/companies/measures.py, PriceOf)
        if (!gives(again, value) && turned.length) return { why: `No formula is drawn: the stored price was first set against one ordinary share and the currency of the reports (${plainDays(turned.join("; "))}).` };
        if (!gives(again, value)) return { why: "Our figures do not add up to exactly this result, so no formula is shown." };
        const said = below(value, period);
        return { result: write(value, stand.unit, stand.currency), ...(said ? { said: upper(said) } : {}), parts: values.map(({ text, period, place, made, documents }) => ({ text, period, place, made, reports: documents.flatMap((d) => placeOf.get(d) ?? []).sort((a, b) => a - b) })) };
      } catch (error) {
        if (error instanceof Why) return { why: error.message };
        throw error;
      }
    };
    const leaves = drawing?.leaves ?? [];
    const labelled = (leaf: Leaf): string => {
      const { back, opening } = leaf.when;
      const when = opening ? "opening" : leaves.some((o) => o.name === leaf.name && o.when.opening) ? "closing" : back === 1 ? "one year before" : back ? `${back} years before` : null;
      return when ? `${nameOf(leaf)}, ${when}` : nameOf(leaf);
    };
    found[id] = {
      id, short: everyday(definition), label: definition.label, words: definition.words, tells: definition.tells ?? null, better: definition.better, tree: drawing?.tree ?? null,
      parts: leaves.map((leaf): Part => {
        const its = leaf.kind === "measure" || leaf.kind === "tax" ? newest.get(leaf.name) : undefined;
        return { label: labelled(leaf), exact: its && everyday(its) !== its.label ? its.label : null, how: its?.words ?? null };
      }),
      // an empty cell has a reason of its own, and today's window says it
      at: Object.fromEntries(stands.flatMap((stand, i) => (stand && stand.value !== null ? [[periods[i].name, fill(stand, stand.value, periods[i])] as const] : []))),
      history: periods.length < 2 || stands.some((s) => s?.close) ? [] : periods.map((p, i) => {
        const [stand, { name, head }] = [stands[i], p];
        if (!stand || stand.value === null) return { name, head, value: null, text: null };
        // as in the row: a multiple below zero is told in words, and one that means nothing has no point
        const said = below(stand.value, p);
        return { name, head, value: said && said !== NET_CASH ? null : stand.value, text: said ? (said === NET_CASH ? "net cash" : "no meaning") : short(stand.value, stand.unit) };
      }),
    };
  }
  return found;
}

/** The formulas of what a company's page shows. */
export function formulasOf(stored: Stored, { page, view, sheet }: Shown): Record<string, Formula> {
  return buildFormulas(stored, view === "year" ? page.years : sheet && typeof sheet !== "string" ? sheet.periods : [], view);
}

/** The formula worked out with these values of its parts. */
export function evaluate(tree: Drawn, values: readonly number[]): number {
  if (tree.is === "number") return tree.value;
  if (tree.is === "part") return values[tree.part];
  if (tree.is === "average") return (evaluate(tree.opening, values) + evaluate(tree.closing, values)) / 2;
  if (tree.is === "root") return evaluate(tree.of, values) ** (1 / tree.steps);
  const [a, b] = [evaluate(tree.left, values), evaluate(tree.right, values)];
  return tree.op === "+" ? a + b : tree.op === "-" ? a - b : tree.op === "*" ? a * b : a / b;
}
