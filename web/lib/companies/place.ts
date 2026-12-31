// Where the formula panel stands on a computer (the owner's wish of 2026-12-31: "the panel never covers the figure I pressed"): beside the
// figure at the right, else at the left; where neither has room, below it or above it. It never lies over the figure or its name. All
// boxes are those of the screen (getBoundingClientRect).
export type Box = { left: number; top: number; right: number; bottom: number };
export type Placed = { left: number; top: number; maxHeight: number };

const GAP = 12;
const EDGE = 16;
/** Below or above a figure the panel keeps this height at least, and what does not fit scrolls in it. */
const LEAST = 240;

export const overlap = (a: Box, b: Box): boolean => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
export const around = (boxes: readonly Box[]): Box => ({ left: Math.min(...boxes.map((b) => b.left)), top: Math.min(...boxes.map((b) => b.top)), right: Math.max(...boxes.map((b) => b.right)), bottom: Math.max(...boxes.map((b) => b.bottom)) });
const within = (value: number, least: number, most: number): number => Math.max(least, Math.min(value, most));

/** `boxes`: what stays in sight, the figure first. `view`: the screen, `top` being where the bars that stay on top end. */
export function place(boxes: readonly Box[], size: { width: number; height: number }, view: { width: number; height: number; top: number }): Placed {
  const [figure, whole] = [boxes[0], around(boxes)];
  const [first, last] = [view.top + 8, view.height - EDGE];
  const height = Math.min(size.height, Math.max(LEAST, last - first));
  const top = within(figure.top, first, Math.max(first, last - height));
  for (const left of [figure.right + GAP, figure.left - GAP - size.width, whole.right + GAP, whole.left - GAP - size.width]) {
    const there = { left, top, right: left + size.width, bottom: top + height };
    if (left >= EDGE && there.right <= view.width - EDGE && !boxes.some((box) => overlap(box, there))) return { left, top, maxHeight: height };
  }
  const left = within(figure.left, EDGE, Math.max(EDGE, view.width - EDGE - size.width));
  const [below, above] = [last - (whole.bottom + GAP), whole.top - GAP - first];
  if (below >= Math.min(size.height, above)) return { left, top: whole.bottom + GAP, maxHeight: Math.max(LEAST, below) };
  const high = Math.min(size.height, Math.max(LEAST, above));
  return { left, top: whole.top - GAP - high, maxHeight: high };
}
