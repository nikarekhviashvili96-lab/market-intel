// Where the marks of the lab's pictures stand (D-772, D-774): places in percent of a picture's width or height. As in
// ./valuation-picture.ts, no number made here is shown or sent, but for the round numbers of an axis; what the page says is the engine's text.
import type { Bar, Num, WalkPart } from "./valuation";

export const at = (one: Num): number => Number(one.exact);
const two = (n: number): number => Number(n.toFixed(2));

/** A line from `low` to `high`, with `room` percent free at both ends. */
export function scale(values: number[], room: number): (value: number) => number {
  const [low, high] = [Math.min(...values), Math.max(...values)];
  return (value) => two(high > low ? room + ((value - low) / (high - low)) * (100 - 2 * room) : 50);
}

/** A bar of the football field that has figures: they come together or not at all. */
export type Drawn = Bar & { low: Num; middle: Num; high: Num };
export const isDrawn = (bar: Bar): bar is Drawn => bar.low !== null && bar.middle !== null && bar.high !== null;
/** One figure and no range: a mark, not a bar. */
export const isPoint = (bar: Drawn): boolean => bar.low.text === bar.high.text;
export type Placed = { low: number; middle: number; high: number };
/** The bars shown and the price on one line; the room at both ends is for the figures beside a bar. */
export function field(bars: Drawn[], price: Num | null, room: number): { bars: Placed[]; price: number | null } {
  const values = [...bars.flatMap((bar) => [at(bar.low), at(bar.high)]), ...(price ? [at(price)] : [])];
  const to = scale(values, room);
  return { bars: bars.map((bar) => ({ low: to(at(bar.low)), middle: to(at(bar.middle)), high: to(at(bar.high)) })), price: price ? to(at(price)) : null };
}

/** One block of the waterfall: from where to where, in percent from the bottom; `end`: where the next one goes on. */
export type Step = { from: number; to: number; end: number; up: boolean };
export type Fall = { steps: Step[]; value: Step; price: Step | null; zero: number };
/** The parts one after the other, then the value and the price from nought. What takes away goes down; below nought is drawn below the line. */
export function waterfall(parts: WalkPart[], value: Num, price: Num | null, top: number): Fall {
  let sum = 0;
  const raw = parts.map(({ per_share }) => {
    const before = sum;
    sum += at(per_share);
    return { before, after: sum };
  });
  const all = [0, at(value), ...(price ? [at(price)] : []), ...raw.flatMap(({ before, after }) => [before, after])];
  const [low, high] = [Math.min(...all), Math.max(...all)];
  const to = (one: number) => two(high > low ? ((one - low) / (high - low)) * top : 0);
  const step = (before: number, after: number): Step => ({ from: to(Math.min(before, after)), to: to(Math.max(before, after)), end: to(after), up: after >= before });
  return { steps: raw.map(({ before, after }) => step(before, after)), value: step(0, at(value)), price: price ? step(0, at(price)) : null, zero: to(0) };
}

/** Round steps of an axis that hold every value: at most six lines. */
export function axis(values: number[], withZero = true): number[] {
  const all = withZero ? [0, ...values] : values;
  const [low, high] = [Math.min(...all), Math.max(...all)];
  const span = high - low || 1;
  const power = 10 ** Math.floor(Math.log10(span / 4));
  const step = [1, 2, 5, 10].map((one) => one * power).find((one) => span / one <= 5) ?? 10 * power;
  const first = Math.floor(low / step + 1e-9);
  const last = Math.ceil(high / step - 1e-9);
  return Array.from({ length: Math.max(1, last - first) + 1 }, (_, i) => Number(((first + i) * step).toPrecision(12)));
}

/** A line of a chart as pieces without a gap: a year without a figure breaks it, and is never drawn as nought. */
export function pieces(values: (number | null)[]): { at: number; value: number }[][] {
  const out: { at: number; value: number }[][] = [];
  let open = false;
  values.forEach((value, i) => {
    if (value === null) open = false;
    else {
      if (!open) out.push([]);
      open = true;
      out.at(-1)!.push({ at: i, value });
    }
  });
  return out;
}
