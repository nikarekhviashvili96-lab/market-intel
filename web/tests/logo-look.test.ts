// How a loaded logo stands on its tile (D-764), on drawn pictures: the tile by the mark's own colour, nothing to be seen, one optical size.
import { describe, expect, it } from "vitest";
import { lookOf } from "@/lib/logo-look";

type Rgba = [number, number, number, number];
const CLEAR: Rgba = [0, 0, 0, 0];
const WHITE: Rgba = [255, 255, 255, 255];
const NAVY: Rgba = [0, 40, 110, 255];
/** A picture of one ground with one box of ink, and further boxes over it. */
function drawn(width: number, height: number, ground: Rgba, ...boxes: [x: number, y: number, w: number, h: number, ink: Rgba][]) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      data.set(boxes.findLast(([bx, by, w, h]) => x >= bx && x < bx + w && y >= by && y < by + h)?.[4] ?? ground, (y * width + x) * 4);
  return { data, width, height };
}
/** Where the mark's box lands on the tile, in hundredths of its side. */
const landed = (look: NonNullable<ReturnType<typeof lookOf>>, [x, y, w, h]: number[], width: number, height: number) =>
  [look.place.left + (x / width) * look.place.width, look.place.top + (y / height) * look.place.height, (w / width) * look.place.width, (h / height) * look.place.height].map((v) => Math.round(v * 100));

describe("lookOf", () => {
  it("a dark mark on nothing stands on the light tile, a white one on the dark tile", () => {
    expect(lookOf(drawn(60, 60, CLEAR, [10, 10, 40, 40, NAVY]))!.tile).toBe("light");
    expect(lookOf(drawn(60, 60, CLEAR, [10, 10, 40, 40, WHITE]))!.tile).toBe("dark");
  });
  it("a white mark with a small coloured part stays on the dark tile (Amazon's letter over its orange line), a coloured one with white letters on the light", () => {
    expect(lookOf(drawn(60, 60, CLEAR, [10, 5, 40, 35, WHITE], [10, 45, 40, 8, [255, 153, 0, 255]]))!.tile).toBe("dark");
    expect(lookOf(drawn(60, 60, CLEAR, [5, 5, 50, 50, NAVY], [20, 20, 20, 20, WHITE]))!.tile).toBe("light");
  });
  it("nothing, or almost nothing, to be seen: no picture", () => {
    expect(lookOf(drawn(60, 60, CLEAR))).toBeNull();
    expect(lookOf(drawn(60, 60, WHITE))).toBeNull();
    expect(lookOf(drawn(60, 60, NAVY)), "one plain colour is no mark").toBeNull();
    expect(lookOf(drawn(60, 60, CLEAR, [30, 30, 3, 3, NAVY]))).toBeNull();
    expect(lookOf(drawn(60, 60, CLEAR, [0, 0, 60, 60, [0, 0, 0, 20]])), "ink too faint to be seen").toBeNull();
  });
  it("the same mark with much and with little empty edge lands in the same place at the same size", () => {
    const much = landed(lookOf(drawn(90, 90, CLEAR, [30, 24, 30, 30, NAVY]))!, [30, 24, 30, 30], 90, 90);
    const little = landed(lookOf(drawn(90, 90, CLEAR, [2, 2, 86, 86, NAVY]))!, [2, 2, 86, 86], 90, 90);
    expect(much).toEqual([13, 13, 74, 74]);
    expect(little).toEqual(much);
  });
  it("a wide mark is longer, never beyond the tile, and stands in the middle", () => {
    expect(landed(lookOf(drawn(90, 90, WHITE, [5, 35, 80, 20, NAVY]))!, [5, 35, 80, 20], 90, 90)).toEqual([6, 39, 88, 22]);
  });
  it("a square icon with a shaded ground still fills the tile", () => {
    const rows = Array.from({ length: 90 }, (_, y): [number, number, number, number, Rgba] => [0, y, 90, 1, [90 - y, 90 - y, 90 - y, 255]]);
    const look = lookOf(drawn(90, 90, NAVY, ...rows))!;
    expect([look.ground, Math.round(look.place.width * 100), Math.round(look.place.left * 100)]).toEqual([undefined, 100, 0]);
  });
  it("a wide mark on a coloured picture that is not square is not cut: the tile carries its ground on", () => {
    const look = lookOf(drawn(100, 80, NAVY, [2, 30, 96, 20, WHITE]))!;
    const [left, , wide] = landed(look, [2, 30, 96, 20], 100, 80);
    expect([look.ground, left >= 0, left + wide <= 100]).toEqual([`rgb(${NAVY.slice(0, 3).join(" ")})`, true, true]);
  });
  it("a picture with its own coloured ground fills the whole tile, and its mark is not smaller than another's", () => {
    const { place, tile } = lookOf(drawn(90, 90, NAVY, [35, 35, 20, 20, WHITE]))!;
    expect(tile).toBe("light");
    expect([place.left <= 0, place.top <= 0, place.left + place.width >= 1, place.top + place.height >= 1]).toEqual([true, true, true, true]);
    expect(Math.round((20 / 90) * place.width * 100)).toBeGreaterThan(60);
    // a mark at the picture's edge moves no edge into the tile
    const off = lookOf(drawn(90, 90, NAVY, [2, 2, 30, 30, WHITE]))!.place;
    expect([off.left, off.top]).toEqual([0, 0]);
  });
});
