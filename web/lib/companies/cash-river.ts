// The cash river (SPEC-0028 REQ-2849, REQ-2850; the owner's order D-774 point 3): a flow picture whose widths are the amounts. This file
// makes the river of one year from amounts that are already stored or already calculated by the engine, proves that what flows into
// each point equals what flows out, and lays the picture out. It is the one place where the page's code adds and subtracts amounts,
// and it does so in whole units of the smallest decimal place (BigInt), never in floating point: a sum is exact or the year has no river.
// app/companies/CashRiver.tsx only draws what stands here and ./river-motion.ts moves it; tests/companies-cash-river.test.tsx holds every point of every year.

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
 *  figures must add up by themselves: nothing here fills a gap. The engine counts to about fifty digits and rounds each line by itself,
 *  so its operating profit and the sum of its tax, reinvestment and free cash flow can differ in the last of them; `ENGINE_DIGITS` says
 *  how far apart they may stand (one part in 10^30 of revenue), and the picture's point is then the sum of its three flows, exactly. */
export const ENGINE_DIGITS = 30;
export type Forecast = Record<"revenue" | "profit" | "tax" | "reinvestment" | "free", Line>;
export const LAB = {
  costs: "Operating costs", loss: "Operating loss", owners: "Lenders and shareholders", pool: "Cash handed out",
  /** A line of the engine that is below nought flows the other way: its own name with this, and its amount without the sign. */
  below: ", below nought",
};
/** `costs`: the engine's own operating costs, where its answer holds them; the year is drawn only if they are its revenue less its
 *  operating profit within the same `ENGINE_DIGITS`, because the point's width is that difference and its text is the engine's. */
export function forecastRiver(lines: Forecast, costs?: string | null): Made {
  const ids = ["revenue", "profit", "tax", "reinvestment", "free"] as const;
  const missing = ids.filter((id) => lines[id].value == null);
  if (missing.length) return { is: "none", reason: `No picture for this year: the engine gave no ${missing.map((id) => lines[id].label.toLowerCase()).join(", ")}.` };
  const made = toUnits(ids.map((id) => lines[id].value!));
  if (!made) return { is: "none", reason: "No picture for this year: an amount of the engine is not a plain number." };
  const [revenue, said, tax, reinvestment, free] = made.units;
  if (revenue <= ZERO) return { is: "none", reason: "No picture for this year: revenue is not above nought." };
  const profit = tax + reinvestment + free;
  const apart = profit > said ? profit - said : said - profit;
  if (apart * BigInt(10) ** BigInt(ENGINE_DIGITS) > revenue) return { is: "none", reason: `No picture for this year: operating profit less tax less reinvestment is not the engine's free cash flow (they differ by ${decimal(apart, made.places)}).` };
  if (costs != null) {
    const three = toUnits([lines.revenue.value!, lines.profit.value!, costs]);
    if (!three) return { is: "none", reason: "No picture for this year: an amount of the engine is not a plain number." };
    const left = three.units[0] - three.units[1];
    const off = left > three.units[2] ? left - three.units[2] : three.units[2] - left;
    if (off * BigInt(10) ** BigInt(ENGINE_DIGITS) > three.units[0]) return { is: "none", reason: `No picture for this year: revenue less operating profit is not the engine's operating costs (they differ by ${decimal(off, three.places)}).` };
  }
  const nodes: RiverNode[] = [{ id: "revenue", label: lines.revenue.label, amount: revenue, column: 0, side: "above", tone: "ink" }];
  const links: RiverLink[] = [];
  const add = (node: RiverNode, ...some: RiverLink[]) => { nodes.push(node); links.push(...some); };
  // the point in the middle: what the business has to hand out in the year
  const into: [string, string, bigint, Tone][] = [];
  const out: [string, string, bigint, Tone][] = [];
  if (profit > ZERO) {
    add({ id: "profit", label: lines.profit.label, amount: profit, column: 1, side: "above", tone: "a" }, { from: "revenue", to: "profit", amount: profit });
    if (revenue - profit > ZERO) add({ id: "costs", label: LAB.costs, amount: revenue - profit, column: 1, side: "inside", tone: "c" }, { from: "revenue", to: "costs", amount: revenue - profit });
    if (revenue - profit < ZERO) return { is: "none", reason: "No picture for this year: operating profit is above revenue." };
  } else {
    add({ id: "costs", label: LAB.costs, amount: revenue - profit, column: 1, side: "inside", tone: "c" }, { from: "revenue", to: "costs", amount: revenue });
    if (profit < ZERO) add({ id: "loss", label: LAB.loss, amount: -profit, column: 0, side: "above", tone: "b" }, { from: "loss", to: "costs", amount: -profit });
  }
  (free >= ZERO ? out : into).push(["free", free >= ZERO ? lines.free.label : lines.free.label + LAB.below, free >= ZERO ? free : -free, "a"]);
  (reinvestment >= ZERO ? out : into).push(["reinvestment", reinvestment >= ZERO ? lines.reinvestment.label : lines.reinvestment.label + LAB.below, reinvestment >= ZERO ? reinvestment : -reinvestment, "b"]);
  (tax >= ZERO ? out : into).push(["tax", tax >= ZERO ? lines.tax.label : lines.tax.label + LAB.below, tax >= ZERO ? tax : -tax, "c"]);
  if (profit < ZERO) out.push(["lossPaid", lines.profit.label + LAB.below, -profit, "b"]);
  const [ins, outs] = [into.filter(([, , amount]) => amount > ZERO), out.filter(([, , amount]) => amount > ZERO)];
  const total = outs.reduce((s, [, , amount]) => s + amount, ZERO);
  if (total > ZERO) {
    // with a profit and nothing else coming in, the middle point is the profit itself
    const alone = profit > ZERO && !ins.length;
    const middle = alone ? "profit" : "pool";
    if (!alone) {
      nodes.push({ id: "pool", label: LAB.pool, amount: total, column: 2, side: "above", tone: "a" });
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
export type DrawnLink = { id: string; d: string; /** The middle of the flow where it leaves its point and where it arrives. */ x1: number; y1: number; x2: number; y2: number; width: number; tone: Tone; hairline: boolean; from: string; to: string; text: string; /** A name stands on this flow, so no streak runs through it. */ named: boolean };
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
/** The line of a flow from one place to another. */
export const curve = (x1: number, y1: number, x2: number, y2: number): string => `M${fixed(x1)},${fixed(y1)} C${fixed((x1 + x2) / 2)},${fixed(y1)} ${fixed((x1 + x2) / 2)},${fixed(y2)} ${fixed(x2)},${fixed(y2)}`;
/** Where the name of a point is written (its amount stands 18 under it), and which end of the text stands there. */
export const labelAt = ({ x, y, h, side }: Pick<DrawnNode, "x" | "y" | "h" | "side">): [x: number, y: number, anchor: "start" | "end"] => (side === "above" ? [x, y - 26, "start"] : side === "right" ? [x + 20, y + h / 2 - 4, "start"] : [x - 10, y + h / 2 - 4, "end"]);

/** The picture of one river. `write` turns an exact decimal into the text the page shows; it is the only thing that rounds, and only for the eye. */
export function drawRiver(river: River, write: (decimal: string) => string, said: Record<string, string> = {}): Picture {
  const number = (amount: bigint) => Number(decimal(amount, river.places));
  // `said`: the text of a point that is written elsewhere already (the engine's own), by the point's name here; a flow that is the whole of such a point carries its text
  const text = (amount: bigint, ...ids: string[]) => ids.flatMap((id) => (said[id] !== undefined && river.nodes.find((n) => n.id === id)!.amount === amount ? [said[id]] : []))[0] ?? write(decimal(amount, river.places));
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
      drawn.set(n.id, { id: n.id, label: n.label, text: text(n.amount, n.id), tone: n.tone, side: n.side, x: COLUMN_X[n.column], y: y + (slot - h) / 2, h, hairline: number(n.amount) * perUnit < HAIRLINE });
      // the costs stand right under the point they share revenue with; any other name beside a point keeps clear of the flow above it
      y += slot + (n.side !== "above" ? GAP : nodes[nodes.indexOf(n) + 1]?.side === "inside" ? 0 : 2 * GAP);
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
    return { id: `${link.from}-${link.to}`, d: curve(x1, y1, x2, y2), x1, y1, x2, y2, width: w, tone: !river.links.some((l) => l.from === link.to) || from.tone === "ink" ? to.tone : from.tone, hairline: number(link.amount) * perUnit < HAIRLINE, from: from.label, to: to.label, text: text(link.amount, link.to, link.from), named: to.side === "inside" };
  });
  const largest = Math.max(...river.nodes.map((n) => number(n.amount)));
  const hair = [...drawn.values()].some((n) => n.hairline) || links.some((l) => l.hairline);
  return {
    height: Math.ceil(bottom + 8), perUnit, nodes: [...drawn.values()], links,
    upright: river.nodes.map((n) => ({ id: n.id, label: n.label, text: text(n.amount, n.id), tone: n.tone, share: number(n.amount) / largest, inner: n.column === 3 || n.id === "costs", hairline: drawn.get(n.id)!.hairline })),
    flows: links.map((link) => ({ from: link.from, to: link.to, text: link.text })),
    points: river.nodes.map((n) => ({ label: n.label, text: text(n.amount, n.id) })),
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

// ---- the lab's forecast years ---------------------------------------------------------------------------------------------------

/** A figure of the engine: its exact decimal and the text the engine wrote for it. */
type Figure = { exact: string; text: string };
export type EngineYear = { year: number; revenue: Figure; operating_profit: Figure; /** Revenue less operating profit; an answer from before the engine wrote it has none. */ operating_costs?: Figure | null; tax: Figure; reinvestment: Figure; free_cash_flow: Figure };
/** Written where an older answer of the engine has no amount for a point; this page puts none of its own there. */
export const NOT_GIVEN = "not given";
export const OLDER = "“Not given”: this answer is from before the engine wrote that amount. Calculate again to see it.";
/** "Cash handed out" is a sum of engine lines that the engine itself never writes, so the point says what it is and carries no amount. */
export const POOL_TEXT = "the flows that leave it, together";
export const POOL_SAID = "“Cash handed out” is all the money that leaves the business in the year: the flows that leave this point, together. The engine has no line of its own for this sum, so no amount is written at it.";
/** The engine's text of an amount below nought, without its sign: the name of the point says "below nought" already. */
const bare = (text: string) => text.replace(/^[\u2212-]/, "");
/** The river of every forecast year. Every text is the engine's own: a point the engine has no amount for says so and gets none from this page.
 *  `names`: what the lab calls the five lines (its table of Forecast holds them). */
export function forecastYears(years: readonly EngineYear[], names: Record<keyof Forecast, string>): RiverYear[] {
  return years.map((year) => {
    const [key, head, name] = [`y${year.year}`, String(year.year), `Forecast year ${year.year}`];
    const made = forecastRiver({ revenue: { label: names.revenue, value: year.revenue.exact }, profit: { label: names.profit, value: year.operating_profit.exact }, tax: { label: names.tax, value: year.tax.exact }, reinvestment: { label: names.reinvestment, value: year.reinvestment.exact }, free: { label: names.free, value: year.free_cash_flow.exact } }, year.operating_costs?.exact);
    if (made.is === "none") return { key, head, name, picture: null, reason: made.reason };
    const said: Record<string, string> = { revenue: year.revenue.text, profit: year.operating_profit.text, loss: bare(year.operating_profit.text), lossPaid: bare(year.operating_profit.text), tax: bare(year.tax.text), reinvestment: bare(year.reinvestment.text), free: bare(year.free_cash_flow.text), owners: year.free_cash_flow.text };
    if (year.operating_costs) said.costs = year.operating_costs.text;
    const drawn = drawRiver(made.river, () => NOT_GIVEN, said);
    // the one point that is a sum the engine never writes
    const pool = <T extends { id: string; text: string }>(one: T): T => (one.id === "pool" ? { ...one, text: POOL_TEXT } : one);
    const picture = { ...drawn, nodes: drawn.nodes.map(pool), upright: drawn.upright.map(pool), points: drawn.points.map((one, i) => (made.river.nodes[i].id === "pool" ? { ...one, text: POOL_TEXT } : one)) };
    const notes = [...(picture.nodes.some((n) => n.id === "pool") ? [POOL_SAID] : []), ...([...picture.nodes, ...picture.flows].some((one) => one.text === NOT_GIVEN) ? [OLDER] : []), ...picture.notes];
    return { key, head, name, picture: { ...picture, notes }, reason: null };
  });
}
