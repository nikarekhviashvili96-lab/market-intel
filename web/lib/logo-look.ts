// How a loaded logo stands on its tile (the owner's order of 2026-12-31, D-764), decided from the picture's own pixels, never from a list of
// tickers: whether anything is to be seen at all, which tile makes it readable, and where the mark lies, so that every mark gets the same
// optical size whatever empty edge its file has.

/** RGBA, row by row, as a canvas gives it. */
export type Pixels = { data: ArrayLike<number>; width: number; height: number };
/** `tile`: the ground it is read on. `place`: where the whole picture is drawn, in parts of the tile's side, so that the mark sits in the middle. */
export type LogoLook = { tile: "light" | "dark"; place: { left: number; top: number; width: number; height: number }; /** The tile takes this colour, the picture's own ground, where the picture does not reach. */ ground?: string };

/** Under this alpha a pixel is not seen; so far from the ground (0 to 441) it is told apart from it. */
const SEEN = 40;
const APART = 36;
/** A picture whose mark covers less than this of it is almost empty. */
const LEAST_INK = 0.012;
/** A pixel this light has less than 1.6 to 1 of contrast on white. */
const TOO_LIGHT = 1.05 / 1.6 - 0.05;
/** A square mark covers this much of the tile's side; a wide or tall one is longer, so that all have about the same area, up to `LONGEST`. */
const SQUARE = 0.74;
const LONGEST = 0.88;
/** A small picture is not blown up without end. */
const MOST_ZOOM = 3;

const linear = (v: number): number => (v <= 10.31475 ? v / 3294.6 : ((v / 255 + 0.055) / 1.055) ** 2.4);
const lightness = (r: number, g: number, b: number): number => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);

/** Null: nothing, or almost nothing, is to be seen: the picture counts as failed. */
export function lookOf({ data, width, height }: Pixels): LogoLook | null {
  const at = (x: number, y: number): [number, number, number, number] => {
    const i = (y * width + x) * 4;
    return [data[i], data[i + 1], data[i + 2], data[i + 3]];
  };
  const edge: [number, number, number, number][] = [];
  for (let x = 0; x < width; x++) edge.push(at(x, 0), at(x, height - 1));
  for (let y = 1; y < height - 1; y++) edge.push(at(0, y), at(width - 1, y));
  const clear = edge.filter(([, , , a]) => a < SEEN).length > edge.length / 2;
  // the ground of a picture without see-through parts: the middle value of its edge
  const middle = (n: 0 | 1 | 2): number => edge.map((p) => p[n]).sort((a, b) => a - b)[edge.length >> 1];
  const ground = [middle(0), middle(1), middle(2)];
  const apart = ([r, g, b]: readonly number[]): boolean => Math.hypot(r - ground[0], g - ground[1], b - ground[2]) > APART;

  let [left, top, right, bottom, ink, light] = [width, height, -1, -1, 0, 0];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = at(x, y);
      if (p[3] < SEEN || (!clear && !apart(p))) continue;
      ink++;
      if (lightness(p[0], p[1], p[2]) > TOO_LIGHT) light++;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  if (ink < width * height * LEAST_INK) return null;
  const [w, h] = [right - left + 1, bottom - top + 1];
  const zoom = Math.min(SQUARE / Math.sqrt(w * h), LONGEST / Math.max(w, h), MOST_ZOOM / Math.max(width, height));
  const middled = { left: 0.5 - (left + w / 2) * zoom, top: 0.5 - (top + h / 2) * zoom, width: width * zoom, height: height * zoom };
  // its own coloured ground is part of the mark (an app's icon): it fills the whole tile, and no edge of the picture is seen
  if (!clear && Math.min(...ground) < 250) {
    const over = Math.max(zoom, 1 / Math.min(width, height));
    // a wide mark on a picture that is not square would be cut: then the tile carries the ground on
    if (Math.max(w, h) * over > LONGEST) return { tile: "light", place: middled, ground: `rgb(${ground.join(" ")})` };
    const from = (middleOfMark: number, side: number): number => Math.min(0, Math.max(1 - side * over, 0.5 - middleOfMark * over));
    return { tile: "light", place: { left: from(left + w / 2, width), top: from(top + h / 2, height), width: width * over, height: height * over } };
  }
  return {
    tile: clear && light > ink * 0.6 ? "dark" : "light",
    place: middled,
  };
}
