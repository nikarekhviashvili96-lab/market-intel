// The shared Tooltip (components/ui/tooltip.tsx) under a finger — the owner's order of 2026-12-28, SPEC-0008 REQ-805:
// a tap on a button opens its text, a second tap closes it, a press elsewhere closes it; a mouse click and a trigger
// that is no button behave as Radix left them. The browser's own check is e2e/tap-reasons.spec.ts.
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import SentimentChip from "@/app/components/SentimentChip";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

beforeAll(() => {
  // Radix measures the trigger; jsdom has no ResizeObserver
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
});
afterEach(cleanup);

/** What a browser sends for one tap of a finger (or one click of a mouse), in its order. */
async function press(el: Element, pointerType: "touch" | "mouse") {
  await act(async () => {
    fireEvent.pointerDown(el, { pointerType });
    fireEvent.pointerUp(el, { pointerType });
    fireEvent.click(el);
  });
}
const opened = () => document.querySelector('[data-slot="tooltip-content"]');

const JUDGEMENT = { label: "Bearish", reason: "Rising inventories point to weaker oil demand.", assets: ["WTI"], confidence: 0.8 } as Parameters<typeof SentimentChip>[0]["judgement"];

describe("a finger's tap on a button with a tooltip", () => {
  it("opens the reason of a sentiment label, and a second tap closes it", async () => {
    render(<SentimentChip judgement={JUDGEMENT} />);
    const chip = screen.getByTestId("sentiment");
    expect(chip.tagName).toBe("BUTTON");
    expect(chip.getAttribute("aria-expanded")).toBe("false");
    expect(opened()).toBeNull();

    await press(chip, "touch");
    expect(opened()?.textContent).toContain("Rising inventories point to weaker oil demand.");
    expect(chip.getAttribute("aria-expanded")).toBe("true");
    // the text describes the button
    const described = chip.getAttribute("aria-describedby");
    expect(described).toBeTruthy();
    expect(document.getElementById(described!)?.getAttribute("role")).toBe("tooltip");

    await press(chip, "touch");
    expect(opened()).toBeNull();
    expect(chip.getAttribute("aria-expanded")).toBe("false");
  });

  it("a press elsewhere closes it; a press on the opened text does not", async () => {
    render(
      <div>
        <p data-testid="elsewhere">plain text</p>
        <SentimentChip judgement={JUDGEMENT} />
      </div>,
    );
    const chip = screen.getByTestId("sentiment");
    await press(chip, "touch");
    expect(opened()).not.toBeNull();
    await act(async () => {
      fireEvent.pointerDown(opened()!, { pointerType: "touch" });
    });
    expect(opened()).not.toBeNull();
    await act(async () => {
      fireEvent.pointerDown(screen.getByTestId("elsewhere"), { pointerType: "touch" });
    });
    expect(opened()).toBeNull();
  });

  it("a mouse click is not a switch: it leaves the text closed, as before", async () => {
    render(<SentimentChip judgement={JUDGEMENT} />);
    await press(screen.getByTestId("sentiment"), "mouse");
    expect(opened()).toBeNull();
  });

  it("a trigger that is no button (the badge inside a tile's link) is left alone: no switch, no aria-expanded", async () => {
    render(
      <Tooltip>
        <TooltipTrigger asChild>
          <span data-testid="badge">stale</span>
        </TooltipTrigger>
        <TooltipContent>older than usual</TooltipContent>
      </Tooltip>,
    );
    const badge = screen.getByTestId("badge");
    expect(badge.hasAttribute("aria-expanded")).toBe(false);
    await press(badge, "touch");
    expect(opened()).toBeNull();
  });
});
