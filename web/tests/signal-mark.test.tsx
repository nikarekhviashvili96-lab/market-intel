// SPEC-0016 AC-1614: the Signal mark lights exactly one cell per section, at the row and column the brand README lists
// (the Digest marker is the centre cell, which must carry "lit" like any other), and "thinking" is announced.
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { SignalMark, type SignalSection } from "@/app/components/SignalMark";

afterEach(cleanup);

// brand README: Overview (1,2) = home, US Economy (0,0), Georgia (0,1), News (0,2), Radar (1,0), Digest (1,1)
const EXPECTED: [SignalSection, number, number][] = [
  ["overview", 1, 2],
  ["us-economy", 0, 0],
  ["georgia", 0, 1],
  ["news", 0, 2],
  ["radar", 1, 0],
  ["digest", 1, 1],
];

// the grid starts at 3.7 and a step is 7 + 1.8
const index = (v: string | null) => Math.round((Number(v) - 3.7) / 8.8);

describe("SignalMark", () => {
  for (const [section, row, col] of EXPECTED) {
    it(`${section}: exactly one lit cell, at row ${row} column ${col}`, () => {
      const { container } = render(<SignalMark section={section} />);
      expect(container.querySelectorAll("rect.cell")).toHaveLength(9);
      const lit = container.querySelectorAll("rect.lit");
      expect(lit).toHaveLength(1);
      expect([index(lit[0].getAttribute("y")), index(lit[0].getAttribute("x"))]).toEqual([row, col]);
    });
  }

  it("thinking adds is-thinking, the label Thinking and the home cell as the lit one", () => {
    const { container, getByRole } = render(<SignalMark section="digest" thinking />);
    const svg = container.querySelector("svg.mi-signal")!;
    expect(svg.classList.contains("is-thinking")).toBe(true);
    expect(getByRole("img").getAttribute("aria-label")).toBe("Thinking");
    expect(container.querySelectorAll("rect.lit")).toHaveLength(1);
    expect(container.querySelectorAll("rect.ring")).toHaveLength(8);
  });

  it("without thinking it is named Market Intel and not animated", () => {
    const { container, getByRole } = render(<SignalMark />);
    expect(container.querySelector("svg.mi-signal")!.classList.contains("is-thinking")).toBe(false);
    expect(getByRole("img").getAttribute("aria-label")).toBe("Market Intel");
  });
});
