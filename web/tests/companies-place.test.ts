// "The panel never covers the figure I pressed" (the owner's wish of 2026-12-31): the rule of lib/companies/place.ts over many screens,
// figures and heights. The real boxes are measured in e2e/companies-formula.spec.ts.
import { describe, expect, it } from "vitest";
import { overlap, place, type Box } from "@/lib/companies/place";

const box = (left: number, top: number, width: number, height: number): Box => ({ left, top, right: left + width, bottom: top + height });
const at = (boxes: Box[], width: number, height: number, screen: [number, number]) => {
  const found = place(boxes, { width, height }, { width: screen[0], height: screen[1], top: 102 });
  return { ...found, box: box(found.left, found.top, width, Math.min(height, found.maxHeight)) };
};

describe("where the formula panel stands", () => {
  it("at the right of the figure; where there is no room, at its left", () => {
    expect(at([box(40, 200, 240, 150)], 420, 500, [1440, 900])).toMatchObject({ left: 292, top: 200 });
    expect(at([box(1160, 200, 240, 150)], 420, 500, [1440, 900])).toMatchObject({ left: 728, top: 200 });
  });
  it("a figure low on the page: the panel moves up beside it and stays on the screen", () => {
    expect(at([box(40, 820, 240, 60)], 420, 500, [1440, 900]).box.bottom).toBe(884);
  });
  it("the name of a row at its left is not covered either: then the panel stands elsewhere", () => {
    const [figure, name] = [box(1300, 400, 80, 30), box(700, 400, 300, 30)];
    const found = at([figure, name], 420, 500, [1440, 900]);
    expect(found.left).toBe(268);
  });
  it("no overlap and never beyond the sides, on every screen, for every figure and height", () => {
    let seen = 0;
    for (const screen of [[640, 700], [768, 1024], [1024, 768], [1280, 720], [1440, 900], [1920, 1080]] as [number, number][])
      for (const height of [200, 480, 760, 1400])
        for (let left = 16; left < screen[0] - 90; left += 61)
          for (let top = 110; top < screen[1]; top += 97)
            for (const boxes of [[box(left, top, 74, 30)], [box(left, top, 74, 30), box(24, top, Math.min(180, Math.max(8, left - 30)), 30)], [box(left, top, Math.min(300, screen[0] - left - 16), 150)]]) {
              const width = Math.min(420, screen[0] - 32);
              const found = at(boxes, width, height, screen);
              seen += 1;
              expect(boxes.filter((one) => overlap(one, found.box)), JSON.stringify({ screen, height, boxes, found })).toEqual([]);
              expect(found.left).toBeGreaterThanOrEqual(16);
              expect(found.left + width).toBeLessThanOrEqual(screen[0] - 16);
              expect(found.maxHeight).toBeGreaterThanOrEqual(Math.min(height, 240));
            }
    expect(seen).toBeGreaterThan(5000);
  });
});
