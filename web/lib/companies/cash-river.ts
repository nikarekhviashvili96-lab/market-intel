// The cash river (SPEC-0028 REQ-2849, REQ-2850; the owner's order D-774 point 3): a flow picture whose widths are the amounts. This file
// makes the river of one year from amounts that are already stored or already calculated by the engine, proves that what flows into
// each point equals what flows out, and lays the picture out. It is the one place where the page's code adds and subtracts amounts,
// and it does so in whole units of the smallest decimal place (BigInt), never in floating point: a sum is exact or the year has no river.
// app/companies/CashRiver.tsx only draws what stands here; tests/companies-cash-river.test.tsx holds every point of every year.

export type Tone = "ink" | "a" | "b" | "c";
/** Where a point's name stands: above it, left or right of it, or left of it on its own flow ("inside": the costs, whose right side other flows cross). */
export type Side = "above" | "left" | "right" | "inside";
export type RiverNode = { id: string; label: string; amount: bigint; column: 0 | 1 | 2 | 3; side: Side; tone: Tone };
export type RiverLink = { from: string; to: string; amount: bigint };
/** `places`: how many decimal places one unit of `amount` stands for. */
export type River = { nodes: RiverNode[]; links: RiverLink[]; places: number; /** The lines without a value, each with its stored reason. */ absent: { label: string; reason: string }[]; nought: string[] };
export type Made = { is: "river"; river: River } | { is: "none"; reason: string };
/** One stored line: its name on the page and its value as stored; null: the company did not report it. */
export type Line = { label: string; value: number | string | null; /** Why there is no value, as stored. */ reason?: string | null };

/** The project is built for browsers older than BigInt literals, so nought is made once here. */
const ZERO = BigInt(0);
const DECIMAL = /^-?\d+(\.\d+)?$/;
/** Amounts as whole units of their smallest decimal place, or null when one of them is not a plain decimal number. */
export function toUnits(values: readonly (number | string)[]): { places: number; units: bigint[] } | null {
  const texts = values.map(String);
  if (!texts.every((text) => DECIMAL.test(text))) return null;
  const places = Math.max(0, ...texts.map((text) => (text.split(".")[1] ?? "").length));
  return { places, units: texts.map((text) => { const [whole, part = ""] = text.split("."); return BigInt(whole + part.padEnd(places, "0")); }) };
}
/** The amount written out again as a decimal, exactly. */
export function decimal(amount: bigint, places: number): string {
  const digits = (amount < ZERO ? -amount : amount).toString().padStart(places + 1, "0");
  const text = places ? `${digits.slice(0, -places)}.${digits.slice(-places)}`.replace(/\.?0+$/, "") : digits;
  return amount < ZERO && /[1-9]/.test(text) ? `-${text}` : text;
}

/** Where a point's flows do not add up: at each point what comes in equals its amount, and what goes out equals its amount. Empty: the river holds. */
export function unbalanced({ nodes, links }: River): string[] {
  const found: string[] = [];
  for (const node of nodes) {
    const [into, out] = [links.filter((l) => l.to === node.id), links.filter((l) => l.from === node.id)];
    const sum = (some: RiverLink[]) => some.reduce((s, l) => s + l.amount, ZERO);
    if (node.amount <= ZERO) found.push(`${node.label}: not above nought`);
    if (!into.length && !out.length) found.push(`${node.label}: no flow`);
    if (into.length && sum(into) !== node.amount) found.push(`${node.label}: comes in ${sum(into)}, is ${node.amount}`);
    if (out.length && sum(out) !== node.amount) found.push(`${node.label}: goes out ${sum(out)}, is ${node.amount}`);
  }
  for (const link of links) {
    if (link.amount <= ZERO) found.push(`${link.from} to ${link.to}: not above nought`);
    if (!nodes.some((n) => n.id === link.from) || !nodes.some((n) => n.id === link.to)) found.push(`${link.from} to ${link.to}: no such point`);
  }
  return found;
}

export const REPORTED = ["revenue", "operating", "investing", "equipment", "raised", "repaid", "shortTerm", "dividends", "buybacks", "everythingElse", "change"] as const;
export type Reported = Partial<Record<(typeof REPORTED)[number], Line>>;
export const NOT_REPORTED = "not reported by the company";
/** What the two worked-out points are, said with the table and to a screen reader. */
export const COSTS_SAID = "Costs and timing: revenue less operating cash flow: costs, interest and tax, and money not yet received or not yet paid.";
export const REST_SAID = "Other investment, net: all investing cash flow except capital expenditure, acquisitions among it.";
export const INSIDE_OTHER = "A line that is missing in this year is not drawn; any amount of it is inside \u201cOther\u201d. The table names the line.";
export const NAMES = {
  costs: "Costs and timing", pool: "Cash used", fromCash: "Taken from cash", toCash: "Added to cash", otherIn: "Other, cash in", otherOut: "Other, cash out",
  shortfall: "Paid from other cash", used: "Operating cash flow, below nought", beyond: "Cash from the business beyond revenue",
  restOut: "Other investment, net", restIn: "Other investment, net, cash came in", back: "came back", paidBack: "paid back",
};

/** A reported year (REQ-2849): revenue goes to the costs paid in cash and to operating cash flow; that, new debt and what was taken from
 *  the cash pile make up the cash used; it goes to investment, lenders, shareholders and the cash pile. Stored signs: a minus is cash
 *  that went out. What no named line explains is "Other" with its sign, never part of another flow. */
export function reportedRiver(lines: Reported): Made {
  const need = (["revenue", "operating", "change"] as const).filter((id) => lines[id]?.value == null);
  if (need.length) return { is: "none", reason: `No river for this year: ${need.map((id) => `${{ revenue: "revenue", operating: "operating cash flow", change: "the change in cash" }[id]}: ${lines[id]?.reason ?? NOT_REPORTED}`).join("; ")}.` };
  const have = REPORTED.filter((id) => lines[id]?.value != null);
  const made = toUnits(have.map((id) => lines[id]!.value!));
  if (!made) return { is: "none", reason: "No river for this year: a stored amount is not a plain number." };
  const of = new Map(have.map((id, i) => [id, made.units[i]]));
  const label = (id: (typeof REPORTED)[number]) => lines[id]!.label;
  const [revenue, operating, change] = [of.get("revenue")!, of.get("operating")!, of.get("change")!];
  if (revenue <= ZERO) return { is: "none", reason: "No river for this year: revenue is not above nought." };

  // investment: the statement's total, and inside it the spending on equipment where the company names it
  const named: { id: string; label: string; signed: bigint }[] = [];
  const investing = of.get("investing");
  const equipment = of.get("equipment");
  if (investing !== undefined && equipment !== undefined && equipment !== ZERO) {
    named.push({ id: "equipment", label: label("equipment"), signed: -equipment });
    named.push({ id: "rest", label: investing + equipment > ZERO ? NAMES.restIn : NAMES.restOut, signed: investing + equipment });
  } else if (investing !== undefined) named.push({ id: "investing", label: investing > ZERO ? `${label("investing")}, ${NAMES.back}` : label("investing"), signed: investing });
  for (const id of ["raised", "repaid", "shortTerm", "dividends", "buybacks"] as const) {
    const signed = of.get(id);
    if (signed !== undefined) named.push({ id, label: id === "shortTerm" && signed < ZERO ? `${label(id)}, ${NAMES.paidBack}` : label(id), signed });
  }
  const other = change - operating - named.reduce((s, n) => s + n.signed, ZERO);
  const stored = of.get("everythingElse");
  // the job leaves a line it could not read out of its own remainder too, so the two are the same amount or the year's rows are not one set
  if (stored !== undefined && stored !== other) return { is: "none", reason: `No river for this year: the stored lines do not add up to the change in cash (they differ by ${decimal(stored > other ? stored - other : other - stored, made.places)}).` };

  const nodes: RiverNode[] = [{ id: "revenue", label: label("revenue"), amount: revenue, column: 0, side: "above", tone: "ink" }];
  const links: RiverLink[] = [];
  const add = (node: RiverNode, link?: RiverLink) => { nodes.push(node); if (link) links.push(link); };
  const costs = revenue - operating;
  const uses: RiverNode[] = [];
  if (operating > ZERO) {
    add({ id: "operating", label: label("operating"), amount: operating, column: 1, side: "above", tone: "a" }, { from: "operating", to: "pool", amount: operating });
    if (costs >= ZERO) links.push({ from: "revenue", to: "operating", amount: operating });
    else {
      links.push({ from: "revenue", to: "operating", amount: revenue });
      add({ id: "beyond", label: NAMES.beyond, amount: -costs, column: 0, side: "above", tone: "c" }, { from: "beyond", to: "operating", amount: -costs });
    }
    if (costs > ZERO) add({ id: "costs", label: NAMES.costs, amount: costs, column: 1, side: "inside", tone: "c" }, { from: "revenue", to: "costs", amount: costs });
  } else {
    add({ id: "costs", label: NAMES.costs, amount: costs, column: 1, side: "inside", tone: "c" }, { from: "revenue", to: "costs", amount: revenue });
    if (operating < ZERO) {
      add({ id: "shortfall", label: NAMES.shortfall, amount: -operating, column: 0, side: "above", tone: "b" }, { from: "shortfall", to: "costs", amount: -operating });
      uses.push({ id: "used", label: NAMES.used, amount: -operating, column: 3, side: "right", tone: "b" });
    }
  }
  const signed = [...named, { id: "other", label: other > ZERO ? NAMES.otherIn : NAMES.otherOut, signed: other }];
  for (const one of signed) {
    const tone: Tone = one.id === "other" ? "c" : "a";
    if (one.signed > ZERO) add({ id: one.id, label: one.label, amount: one.signed, column: 1, side: "left", tone }, { from: one.id, to: "pool", amount: one.signed });
    else if (one.signed < ZERO) uses.push({ id: one.id, label: one.label, amount: -one.signed, column: 3, side: "right", tone });
  }
  if (change < ZERO) add({ id: "cash", label: NAMES.fromCash, amount: -change, column: 1, side: "left", tone: "b" }, { from: "cash", to: "pool", amount: -change });
  if (change > ZERO) uses.push({ id: "cash", label: NAMES.toCash, amount: change, column: 3, side: "right", tone: "b" });
  const total = uses.reduce((s, n) => s + n.amount, ZERO);
  if (total > ZERO) nodes.push({ id: "pool", label: NAMES.pool, amount: total, column: 2, side: "above", tone: "a" });
  for (const use of uses) add(use, { from: "pool", to: use.id, amount: use.amount });

  const ids = ["investing", "raised", "repaid", "shortTerm", "dividends", "buybacks"] as const;
  const river: River = {
    nodes, links: total > ZERO ? links : links.filter((l) => l.to !== "pool"), places: made.places,
    absent: ids.filter((id) => lines[id] && lines[id]!.value == null).map((id) => ({ label: lines[id]!.label, reason: lines[id]!.reason ?? NOT_REPORTED })),
    nought: [...ids.filter((id) => of.get(id) === ZERO).map((id) => label(id)), ...(change === ZERO ? [label("change")] : []), ...(operating === ZERO ? [label("operating")] : [])],
  };
  const wrong = unbalanced(river);
  return wrong.length ? { is: "none", reason: `No river for this year: the amounts do not add up (${wrong[0]}).` } : { is: "river", river };
}

/** One forecast year of the lab (REQ-2850), every amount the engine's own decimal text: revenue goes to operating costs and operating
 *  profit; operating profit goes to tax, reinvestment and free cash flow; free cash flow goes to lenders and shareholders. A loss, a
 *  tax or a reinvestment below nought and a free cash flow below nought are flows the other way, each with its name. The engine's
 *  figures must add up by themselves: nothing here fills a gap. */
export type Forecast = Record<"revenue" | "profit" | "tax" | "reinvestment" | "free", Line>;
export const LAB = {
  costs: "Operating costs", loss: "Operating loss", owners: "Lenders and shareholders", from: "From lenders and shareholders",
  taxBack: "Tax, counted back", released: "Capital released",
};
export function forecastRiver(lines: Forecast): Made {
  const ids = ["revenue", "profit", "tax", "reinvestment", "free"] as const;
  const missing = ids.filter((id) => lines[id].value == null);
  if (missing.length) return { is: "none", reason: `No picture for this year: the engine gave no ${missing.map((id) => lines[id].label.toLowerCase()).join(", ")}.` };
  const made = toUnits(ids.map((id) => lines[id].value!));
  if (!made) return { is: "none", reason: "No picture for this year: an amount of the engine is not a plain number." };
  const [revenue, profit, tax, reinvestment, free] = made.units;
  if (revenue <= ZERO) return { is: "none", reason: "No picture for this year: revenue is not above nought." };
  if (profit - tax - reinvestment !== free) return { is: "none", reason: `No picture for this year: operating profit less tax less reinvestment is not the engine's free cash flow (they differ by ${decimal(profit - tax - reinvestment > free ? profit - tax - reinvestment - free : free - (profit - tax - reinvestment), made.places)}).` };
  const nodes: RiverNode[] = [{ id: "revenue", label: lines.revenue.label, amount: revenue, column: 0, side: "above", tone: "ink" }];
  const links: RiverLink[] = [];
  const add = (node: RiverNode, ...some: RiverLink[]) => { nodes.push(node); links.push(...some); };
  // the point in the middle: what the business has to hand out in the year
  const into: [string, string, bigint, Tone][] = [];
  const out: [string, string, bigint, Tone][] = [];
  if (profit > ZERO) {
    links.push({ from: "revenue", to: "profit", amount: profit });
    if (revenue - profit > ZERO) add({ id: "costs", label: LAB.costs, amount: revenue - profit, column: 1, side: "inside", tone: "c" }, { from: "revenue", to: "costs", amount: revenue - profit });
    if (revenue - profit < ZERO) return { is: "none", reason: "No picture for this year: operating profit is above revenue." };
  } else {
    add({ id: "costs", label: LAB.costs, amount: revenue - profit, column: 1, side: "inside", tone: "c" }, { from: "revenue", to: "costs", amount: revenue });
    if (profit < ZERO) add({ id: "loss", label: LAB.loss, amount: -profit, column: 0, side: "above", tone: "b" }, { from: "loss", to: "costs", amount: -profit });
  }
  (tax >= ZERO ? out : into).push(["tax", tax >= ZERO ? lines.tax.label : LAB.taxBack, tax >= ZERO ? tax : -tax, "c"]);
  (reinvestment >= ZERO ? out : into).push(["reinvestment", reinvestment >= ZERO ? lines.reinvestment.label : LAB.released, reinvestment >= ZERO ? reinvestment : -reinvestment, "b"]);
  (free >= ZERO ? out : into).push(["free", free >= ZERO ? lines.free.label : LAB.from, free >= ZERO ? free : -free, "a"]);
  if (profit < ZERO) out.push(["lossPaid", lines.profit.label + ", below nought", -profit, "b"]);
  const [ins, outs] = [into.filter(([, , amount]) => amount > ZERO), out.filter(([, , amount]) => amount > ZERO)];
  const total = outs.reduce((s, [, , amount]) => s + amount, ZERO);
  if (total > ZERO) {
    // with a profit and nothing else coming in, the middle point is the profit itself
    const alone = profit > ZERO && !ins.length;
    const middle = alone ? "profit" : "pool";
    if (profit > ZERO) nodes.push({ id: "profit", label: lines.profit.label, amount: profit, column: 1, side: "above", tone: "a" });
    if (!alone) {
      nodes.push({ id: "pool", label: "Cash handed out", amount: total, column: 2, side: "above", tone: "a" });
      if (profit > ZERO) links.push({ from: "profit", to: "pool", amount: profit });
      for (const [id, label, amount, tone] of ins) add({ id, label, amount, column: 1, side: "left", tone }, { from: id, to: "pool", amount });
    }
    for (const [id, label, amount, tone] of outs) {
      // free cash flow stands as a point of its own before the lenders and shareholders where there is a column for it
      const through = alone && id === "free";
      add({ id, label, amount, column: alone ? 2 : 3, side: through ? "above" : "right", tone }, { from: middle, to: id, amount });
      if (through) add({ id: "owners", label: LAB.owners, amount, column: 3, side: "right", tone: "a" }, { from: "free", to: "owners", amount });
    }
  }
  const river: River = { nodes, links, places: made.places, absent: [], nought: (["tax", "reinvestment", "free"] as const).filter((id) => made.units[ids.indexOf(id)] === ZERO).map((id) => lines[id].label) };
  const wrong = unbalanced(river);
  return wrong.length ? { is: "none", reason: `No picture for this year: the engine's amounts do not add up (${wrong[0]}).` } : { is: "river", river };
}

// ---- the drawing ----------------------------------------------------------------------------------------------------------------

export const WIDTH = 960;
export const BAR = 12;
export const HAIRLINE = 1.5;
const COLUMN_X = [24, 290, 520, 700];
const [TOP, ROOM, LABEL, GAP] = [46, 340, 36, 12];
export type DrawnNode = { id: string; label: string; text: string; tone: Tone; side: Side; x: number; y: number; h: number; hairline: boolean };
export type DrawnLink = { id: string; d: string; /** The middle of the flow where it leaves its point and where it arrives. */ y1: number; y2: number; width: number; tone: Tone; hairline: boolean; from: string; to: string; text: string; /** A name stands on this flow, so no streak runs through it. */ named: boolean };
export type Picture = {
  height: number;
  /** Pixels for one unit of the amounts: every width in the picture is its amount times this, but a hairline. */
  perUnit: number;
  nodes: DrawnNode[]; links: DrawnLink[];
  /** The upright form: the same points from top to bottom, each bar a share of the largest. */
  upright: { id: string; label: string; text: string; tone: Tone; share: number; inner: boolean; hairline: boolean }[];
  /** The table: every flow, then every point. */
  flows: { from: string; to: string; text: string }[];
  points: { label: string; text: string }[];
  notes: string[];
  /** Said with the table: the lines that are not in the picture, and why. The main view of a company's page names no missing line (SPEC-0026 REQ-2607). */
  behind: string[];
};
const fixed = (n: number): string => String(Math.round(n * 100) / 100);

/** The picture of one river. `write` turns an exact decimal into the text the page shows; it is the only thing that rounds, and only for the eye. */
export function drawRiver(river: River, write: (decimal: string) => string): Picture {
  const number = (amount: bigint) => Number(decimal(amount, river.places));
  const text = (amount: bigint) => write(decimal(amount, river.places));
  const columns = [0, 1, 2, 3].map((c) => river.nodes.filter((n) => n.column === c));
  // a node takes its own height, or the room of its label when it is thinner; the scale is the largest that lets every column fit
  const room = (n: RiverNode) => (n.side === "above" ? LABEL + GAP : GAP);
  const perUnit = Math.min(...columns.filter((nodes) => nodes.length).map((nodes) => {
    const total = nodes.reduce((s, n) => s + number(n.amount), 0);
    const taken = Math.min(ROOM * 0.6, nodes.reduce((s, n) => s + room(n) + LABEL / 2, 0));
    return (ROOM - taken) / total;
  }));
  const height = (amount: bigint) => Math.max(number(amount) * perUnit, HAIRLINE);
  const drawn = new Map<string, DrawnNode>();
  let bottom = 0;
  for (const nodes of columns) {
    let y = TOP;
    for (const n of nodes) {
      const h = height(n.amount);
      // the name of a point that is not the first of its column stands above it, between the two
      if (n.side === "above" && n !== nodes[0]) y += LABEL + GAP;
      // a label beside a thin node needs the room of its two lines
      const slot = n.side === "above" ? h : Math.max(h, LABEL);
      drawn.set(n.id, { id: n.id, label: n.label, text: text(n.amount), tone: n.tone, side: n.side, x: COLUMN_X[n.column], y: y + (slot - h) / 2, h, hairline: number(n.amount) * perUnit < HAIRLINE });
      y += slot + (n.side === "above" ? 0 : GAP);
      bottom = Math.max(bottom, y);
    }
  }
  // each flow leaves its point below the one before it and arrives below the one before it, ordered by where the other end stands
  const [left, arrived] = [new Map<string, number>(), new Map<string, number>()];
  const place = (id: string) => drawn.get(id)!.y;
  const ordered = [...river.links].sort((a, b) => place(a.from) - place(b.from) || place(a.to) - place(b.to));
  const outOf = [...river.links].sort((a, b) => place(a.to) - place(b.to));
  const startOf = new Map<RiverLink, number>();
  for (const link of outOf) { const w = height(link.amount); const at = left.get(link.from) ?? 0; startOf.set(link, at); left.set(link.from, at + w); }
  const links: DrawnLink[] = ordered.map((link) => {
    const [from, to, w] = [drawn.get(link.from)!, drawn.get(link.to)!, height(link.amount)];
    const at = arrived.get(link.to) ?? 0;
    arrived.set(link.to, at + w);
    // hairlines are thicker than their amounts, so a row of them could run past the end of its point: none starts lower than its point lets it
    const within = (point: DrawnNode, start: number) => point.y + Math.max(0, Math.min(start, point.h - w)) + w / 2;
    const [x1, x2, y1, y2] = [from.x + BAR, to.x, within(from, startOf.get(link)!), within(to, at)];
    const mid = (x1 + x2) / 2;
    return { id: `${link.from}-${link.to}`, d: `M${fixed(x1)},${fixed(y1)} C${fixed(mid)},${fixed(y1)} ${fixed(mid)},${fixed(y2)} ${fixed(x2)},${fixed(y2)}`, y1, y2, width: w, tone: !river.links.some((l) => l.from === link.to) || from.tone === "ink" ? to.tone : from.tone, hairline: number(link.amount) * perUnit < HAIRLINE, from: from.label, to: to.label, text: text(link.amount), named: to.side === "inside" };
  });
  const largest = Math.max(...river.nodes.map((n) => number(n.amount)));
  const hair = [...drawn.values()].some((n) => n.hairline) || links.some((l) => l.hairline);
  return {
    height: Math.ceil(bottom + 8), perUnit, nodes: [...drawn.values()], links,
    upright: river.nodes.map((n) => ({ id: n.id, label: n.label, text: text(n.amount), tone: n.tone, share: number(n.amount) / largest, inner: n.column === 3 || n.id === "costs", hairline: drawn.get(n.id)!.hairline })),
    flows: ordered.map((link) => ({ from: drawn.get(link.from)!.label, to: drawn.get(link.to)!.label, text: text(link.amount) })),
    points: river.nodes.map((n) => ({ label: n.label, text: text(n.amount) })),
    behind: [
      ...river.absent.map(({ label, reason }) => `${label}: ${reason}, so not drawn. Any amount of it is inside \u201cOther\u201d.`),
      ...(river.nought.length ? [`Nought in this year, so not drawn: ${river.nought.join(", ")}.`] : []),
      ...(river.nodes.some((n) => n.label === NAMES.costs) ? [COSTS_SAID] : []),
      ...(river.nodes.some((n) => n.label === NAMES.restIn || n.label === NAMES.restOut) ? [REST_SAID] : []),
    ],
    notes: [
      ...(river.absent.length ? [INSIDE_OTHER] : []),
      ...(river.nought.length ? ["A line that is nought in this year is not drawn; the table names it."] : []),
      ...(hair ? ["A very small flow is drawn as a hairline, thicker than its amount, so that it can be seen."] : []),
    ],
  };
}

// ---- a company's reported years -------------------------------------------------------------------------------------------------

/** A row of the page, as far as the river reads it: the stored value of each year, null where the company did not report it. */
export type StoredRow = { id: string; label: string; short?: string; cells: { value: number | null; reason?: string | null }[] };
export type RiverYear = { key: string; head: string; name: string; picture: Picture | null; /** Why there is no picture. */ reason: string | null };
const FROM: Record<string, (typeof REPORTED)[number]> = {
  revenue_shown: "revenue", cash_from_business: "operating", cash_to_investment: "investing", capital_expenditure: "equipment", cash_from_debt: "raised", cash_to_debt: "repaid",
  cash_short_term_debt: "shortTerm", cash_to_dividends: "dividends", cash_to_buybacks: "buybacks", cash_everything_else: "everythingElse", cash_change: "change",
};
/** The river of every fiscal year from the rows of "Where the cash went", revenue, and capital expenditure where the statements name
 *  it. `unit` writes the amounts of one year in one unit (./words `oneUnit`). */
export function reportedYears(periods: readonly { key: string; head: string; name: string }[], rows: readonly (StoredRow | null | undefined)[], unit: (amounts: number[]) => (amount: number) => string): RiverYear[] {
  const mine = rows.flatMap((row) => (row && FROM[row.id] && row.cells.length === periods.length ? [row] : []));
  return periods.map(({ key, head, name }, i) => {
    const made = reportedRiver(Object.fromEntries(mine.map((row) => [FROM[row.id], { label: row.short ?? row.label, value: row.cells[i].value, reason: row.cells[i].reason }])));
    if (made.is === "none") return { key, head, name, picture: null, reason: made.reason };
    const write = unit(made.river.nodes.map((n) => Number(decimal(n.amount, made.river.places))));
    return { key, head, name, picture: drawRiver(made.river, (text) => write(Number(text))), reason: null };
  });
}
