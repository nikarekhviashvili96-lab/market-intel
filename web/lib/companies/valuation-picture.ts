// Where the marks of the valuation's picture stand, and the suggestion on a slider: places on a line in percent of its length. No
// number made here is ever shown or sent; what the page says is the engine's text (./valuation.ts).
import type { Num } from "./valuation";

const ROOM = 6; // percent left free at both ends, so that a mark never touches the edge
const place = (at: number, low: number, high: number) => Number((high > low ? ROOM + ((at - low) / (high - low)) * (100 - 2 * ROOM) : 50).toFixed(2));

/** The three values and the close on one line. */
export function places(values: (Num | null)[], price: Num | null): { values: (number | null)[]; price: number | null } {
  const all = [...values, price].flatMap((one) => (one ? [Number(one.exact)] : []));
  const [low, high] = [Math.min(...all), Math.max(...all)];
  const at = (one: Num | null) => (one ? place(Number(one.exact), low, high) : null);
  return { values: values.map(at), price: at(price) };
}

/** Where on a slider a number stands: 0 to 100, at the end when it lies outside. */
export const onSlider = (one: Num, { min, max }: { min: number; max: number }): number => Number((Math.min(1, Math.max(0, (Number(one.exact) - min) / (max - min))) * 100).toFixed(2));
