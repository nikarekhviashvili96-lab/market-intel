// The formula of a ratio as a drawing (the owner's order of 2026-12-31, "every ratio shows its formula"; PICTURES ONLY, D-762: nothing
// here is merged). It reads the `expression` of the measure's own definition, the text the job calculates with
// (ingest/companies/measures.json), and fills it with the stored rows of one fiscal year: a line is the figure the measure rests on,
// another measure is its own stored value. Nothing is typed here but the two names the expression's language has for a measure
// (CALLS). What it cannot draw yet it says in a sentence, and never guesses.
import { formatDate } from "@/lib/format";
import type { FigureRow, MeasureRow, Stored } from "./load";
import { long, percent, type Unit } from "./words";

export type Op = "+" | "-" | "*" | "/";
export type Node = { is: "number"; value: number } | { is: "name"; name: string } | { is: "call"; fn: string; args: Node[] } | { is: "op"; op: Op; left: Node; right: Node };

/** The expression's language as ingest/companies/measures.py reads it: names, numbers, + - * /, brackets and calls. */
export function parseExpression(text: string): Node {
  const tokens = [...text.matchAll(/\s*([A-Za-z_][A-Za-z0-9_]*|\d+(?:\.\d+)?|[-+*/(),])/gy)].map((m) => m[1]);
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
    if (token === "-") return { is: "op", op: "-", left: { is: "number", value: 0 }, right: one() }; // a minus before a name
    if (/^\d/.test(token)) return { is: "number", value: Number(token) };
    if (!/^[A-Za-z_]/.test(token)) throw new Error("a sign where a name should stand");
    if (tokens[at] !== "(") return { is: "name", name: token };
    take("(");
    const args: Node[] = [];
    while (tokens[at] !== ")") {
      args.push(sum());
      if (tokens[at] === ",") take(",");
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

/** One figure of the formula: a line of a report, or another measure's stored value. */
export type Part = {
  label: string;
  /** As the page writes it, with its unit. */
  text: string;
  value: number;
  period: string;
  kind: "line" | "measure";
  /** A line: the source's own name of the figure in the company's file. */
  place: string | null;
  /** A measure: its definition's words. */
  how: string | null;
  /** The reports it stands in, by id. */
  documents: string[];
};
export type Drawn =
  | { is: "number"; value: number }
  | { is: "part"; part: number }
  | { is: "op"; op: Op; left: Drawn; right: Drawn }
  /** The mean of the opening and the closing value; `label` is the name of what is averaged. */
  | { is: "average"; label: string; opening: number; closing: number };
export type Formula = {
  id: string;
  label: string;
  /** The definition's own words. */
  words: string;
  better: "high" | "low" | "none";
  period: string;
  /** The stored value, as the page writes it. */
  result: string;
  value: number;
  tree: Drawn;
  parts: Part[];
  /** The same measure over the last five fiscal years; null: no value in that year. */
  history: { head: string; text: string | null; value: number | null }[];
};

/** The calls of the expression's language that stand for a stored measure. */
const CALLS: Record<string, string> = { tax_rate: "tax_rate_used" };
const day = (text: string): string => new Date(Date.parse(`${text}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

/** `expressions`: "id version" → the definition's expression. A text in place of a formula: why it cannot be drawn. */
export function buildFormula(stored: Stored, expressions: ReadonlyMap<string, string>, id: string, year?: number): Formula | string {
  const whole = stored.measures.filter((m) => m.segment === null && m.basis === "fiscal year" && m.fiscal_year !== null && m.period_end !== null);
  const of = (measure: string, fiscal: number): MeasureRow | undefined => whole.find((m) => m.measure_id === measure && m.fiscal_year === fiscal);
  const fiscal = year ?? Math.max(...whole.filter((m) => m.measure_id === id).map((m) => m.fiscal_year!));
  const row = of(id, fiscal);
  if (!row || row.value === null) return "No value is stored for this year, so there is nothing to put into the formula.";
  const definition = stored.definitions.find((d) => d.id === id && d.version === row.measure_version);
  const expression = expressions.get(`${id} ${row.measure_version}`);
  if (!definition || !expression) return "The stored definition does not hold the formula yet.";
  const figures = new Map(stored.figures.map((f) => [f.id, f]));
  const rests = (m: MeasureRow): FigureRow[] => (stored.rests.get(m.id) ?? []).flatMap((n) => figures.get(n) ?? []);
  const lines = new Map([...stored.lines].sort((a, b) => a.version - b.version).map((l) => [l.id, l]));
  const labelOf = (measure: string): string => stored.definitions.filter((d) => d.id === measure).sort((a, b) => b.version - a.version)[0]?.label ?? measure;
  const parts: Part[] = [];
  const put = (part: Part): number => parts.push(part) - 1;
  const write = (value: number, unit: Unit, currency: string | null): string => (unit === "percent" || unit === "rate" ? percent(value) : long(value, unit, currency));

  const measurePart = (measure: string, at: number, when?: string): number | null => {
    const m = of(measure, at);
    if (!m || m.value === null) return null;
    const words = stored.definitions.find((d) => d.id === measure && d.version === m.measure_version)?.words ?? null;
    return put({ label: when ? `${labelOf(measure)}, ${when}` : labelOf(measure), text: write(m.value, m.unit, m.currency), value: m.value, period: `Fiscal ${at}, ended ${formatDate(m.period_end!)}`, kind: "measure", place: null, how: words, documents: [...new Set(rests(m).map((f) => f.document_id))] });
  };
  const linePart = (line: string, start: string | null, end: string, when?: string): number | null => {
    const about = lines.get(line);
    const f = rests(row).find((one) => one.line_id === line && one.segment === null && one.period_end === end && (about?.period !== "flow" || one.period_start === start));
    if (!about || !f) return null;
    const period = about.period === "flow" && f.period_start ? `${formatDate(f.period_start)} to ${formatDate(f.period_end)}` : formatDate(f.period_end);
    return put({ label: when ? `${about.name}, ${when}` : about.name, text: write(f.value, f.unit, f.currency), value: f.value, period, kind: "line", place: f.place, how: null, documents: [f.document_id] });
  };
  const named = (name: string, at: number, when?: string): number | null => {
    // a line of the year itself, or what stood on the day before the year began
    if (lines.has(name)) return at === fiscal ? linePart(name, row.period_start, row.period_end!, when) : linePart(name, null, day(row.period_start!), when);
    return measurePart(name, at, when);
  };

  let why: string | null = null;
  const fail = (text: string): Drawn => {
    why ??= text;
    return { is: "number", value: Number.NaN };
  };
  const draw = (node: Node): Drawn => {
    if (node.is === "number") return node;
    if (node.is === "op") return { is: "op", op: node.op, left: draw(node.left), right: draw(node.right) };
    if (node.is === "name") {
      const part = named(node.name, fiscal);
      return part === null ? fail(`“${node.name}” has no stored figure for this year.`) : { is: "part", part };
    }
    if (CALLS[node.fn] && node.args.length === 0) {
      const part = measurePart(CALLS[node.fn], fiscal);
      return part === null ? fail(`“${labelOf(CALLS[node.fn])}” has no stored value for this year.`) : { is: "part", part };
    }
    if (node.fn === "average" && node.args.length === 1 && node.args[0].is === "name") {
      const name = node.args[0].name;
      const [opening, closing] = [named(name, fiscal - 1, "opening"), named(name, fiscal, "closing")];
      const label = lines.get(name)?.name ?? labelOf(name);
      return opening === null || closing === null ? fail(`“${label}” has no stored opening or closing value for this year.`) : { is: "average", label, opening, closing };
    }
    return fail(`The formula uses “${node.fn}(…)”, which this drawing cannot show yet.`);
  };
  let tree: Drawn;
  try {
    tree = draw(parseExpression(expression));
  } catch {
    return "The stored formula could not be read.";
  }
  if (why) return why;
  const years = [...new Set(whole.filter((m) => m.measure_id === id).map((m) => m.fiscal_year!))].sort((a, b) => a - b).slice(-5);
  return {
    id, label: definition.label, words: definition.words, better: definition.better, period: `Fiscal ${fiscal}, ended ${formatDate(row.period_end!)}`,
    result: write(row.value, row.unit, row.currency), value: row.value, tree, parts,
    history: years.map((y) => {
      const value = of(id, y)?.value ?? null;
      return { head: String(y), text: value === null ? null : write(value, row.unit, row.currency), value };
    }),
  };
}

/** The formula worked out with these values of its parts. */
export function evaluate(tree: Drawn, values: readonly number[]): number {
  if (tree.is === "number") return tree.value;
  if (tree.is === "part") return values[tree.part];
  if (tree.is === "average") return (values[tree.opening] + values[tree.closing]) / 2;
  const [a, b] = [evaluate(tree.left, values), evaluate(tree.right, values)];
  return tree.op === "+" ? a + b : tree.op === "-" ? a - b : tree.op === "*" ? a * b : a / b;
}

const SIZES: Record<string, number> = { trillion: 1e12, billion: 1e9, million: 1e6 };
/** A figure read back from the text the panel shows: "$128.53 billion", "−$720 million", "17.6%", "2.10 times". */
export function shownNumber(text: string): number {
  const found = /^(−?)[^\d−]*([\d,]+(?:\.\d+)?)(%)?(?: (trillion|billion|million))?/.exec(text.replace(/^(\D*?)−/, "−$1"));
  if (!found) return Number.NaN;
  const size = found[3] ? 0.01 : (SIZES[found[4] ?? ""] ?? 1);
  return (found[1] ? -1 : 1) * Number(found[2].replace(/,/g, "")) * size;
}
