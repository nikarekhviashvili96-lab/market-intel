// PLAN-0006 T19 (SPEC-0019 REQ-1912): "Save as PDF" on an issue's page opens the browser's own print window — no
// package, no service — and is left off the paper itself.
// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import SavePdfButton from "@/app/components/issues/SavePdfButton";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Save as PDF", () => {
  it("is a button with the spec's words that calls window.print once a press", () => {
    const print = vi.fn();
    vi.stubGlobal("print", print);
    render(<SavePdfButton />);
    const button = screen.getByRole("button", { name: "Save as PDF" });
    expect(button.getAttribute("type")).toBe("button");
    expect(print).not.toHaveBeenCalled();
    fireEvent.click(button);
    expect(print).toHaveBeenCalledTimes(1);
    fireEvent.click(button);
    expect(print).toHaveBeenCalledTimes(2);
  });

  it("is 44 px high on a phone and is not printed", () => {
    render(<SavePdfButton />);
    const classes = screen.getByRole("button", { name: "Save as PDF" }).className.split(/\s+/);
    expect(classes).toContain("min-h-11");
    expect(classes).toContain("print:hidden");
  });
});
