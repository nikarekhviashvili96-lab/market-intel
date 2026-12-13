// SPEC-0016 REQ-1621–REQ-1623 — the pure halves: reading a control's value out of the address (a nonsense value is
// the default, never an error), writing it back, a table sort as one word; whether "← Back" has a page of ours to
// return to; and the pending button's three signs (disabled, the running mark, a status text).
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { cameFromThisSite } from "@/app/components/BackLink";
import PendingButton from "@/app/components/PendingButton";
import { pick, sortOf, sortWord, sortWords, withParam } from "@/lib/url-state";

afterEach(cleanup);

const RANGES = ["1Y", "5Y", "10Y"] as const;

describe("pick", () => {
  it("takes an allowed value, whatever its letter case", () => {
    expect(pick("5Y", RANGES, "1Y")).toBe("5Y");
    expect(pick("5y", RANGES, "1Y")).toBe("5Y");
  });
  it("falls back to the default for a missing, empty or nonsense value", () => {
    for (const raw of [null, undefined, "", "zz", "5Y ", "<script>", "__proto__", "1Y,5Y"]) expect(pick(raw, RANGES, "1Y")).toBe("1Y");
  });
});

describe("withParam", () => {
  it("sets a key and keeps the others", () => {
    expect(withParam("?p=abc&w=3Y", "range", "5Y")).toBe("?p=abc&w=3Y&range=5Y");
    expect(withParam("?range=1Y&p=abc", "range", "5Y")).toBe("?range=5Y&p=abc");
    expect(withParam("", "range", "5Y")).toBe("?range=5Y");
  });
  it("takes the key out for the default, leaving no bare question mark", () => {
    expect(withParam("?range=5Y", "range", null)).toBe("");
    expect(withParam("?p=abc&range=5Y", "range", null)).toBe("?p=abc");
  });
});

describe("a sort as one address word", () => {
  const KEYS = ["symbol", "weight", "ret"] as const;
  const BY_WEIGHT = { key: "weight", desc: true } as const;
  it("round-trips every key in both directions", () => {
    for (const word of sortWords(KEYS)) expect(sortWord(sortOf(word, KEYS, BY_WEIGHT))).toBe(word);
    expect(sortOf("ret", KEYS, BY_WEIGHT)).toEqual({ key: "ret", desc: true });
    expect(sortOf("ret.asc", KEYS, BY_WEIGHT)).toEqual({ key: "ret", desc: false });
  });
  it("reads a nonsense word as the default sort", () => {
    for (const word of ["", "zz", "ret.desc", ".asc", "ret.asc.asc"]) expect(sortOf(word, KEYS, BY_WEIGHT)).toEqual(BY_WEIGHT);
  });
});

describe("cameFromThisSite", () => {
  const at = (over: object) => ({ history: { length: 3 }, location: { origin: "https://site.test" }, document: { referrer: "" }, ...over }) as never;
  it("trusts the Navigation API: the first entry of a tab has nothing of ours behind it", () => {
    expect(cameFromThisSite(at({ navigation: { currentEntry: { index: 0 } }, document: { referrer: "https://site.test/portfolio" } }))).toBe(false);
    expect(cameFromThisSite(at({ navigation: { currentEntry: { index: 2 } } }))).toBe(true);
  });
  it("without it, goes by the referrer and the history's length", () => {
    expect(cameFromThisSite(at({ document: { referrer: "https://site.test/portfolio?list=x" } }))).toBe(true);
    expect(cameFromThisSite(at({ document: { referrer: "https://elsewhere.test/" } }))).toBe(false);
    expect(cameFromThisSite(at({ document: { referrer: "" } }))).toBe(false);
    expect(cameFromThisSite(at({ history: { length: 1 }, document: { referrer: "https://site.test/portfolio" } }))).toBe(false);
  });
});

describe("PendingButton", () => {
  it("is an ordinary button until it waits", () => {
    render(<PendingButton pending={false} pendingText="Saving…">Save</PendingButton>);
    const button = screen.getByRole("button", { name: "Save" });
    expect(button).toHaveProperty("disabled", false);
    expect(button.querySelector("svg")).toBeNull();
  });
  it("waiting: disabled, the running Signal mark and a status text", () => {
    render(<PendingButton pending pendingText="Saving…">Save</PendingButton>);
    const button = screen.getByRole("button");
    expect(button).toHaveProperty("disabled", true);
    expect(button.getAttribute("aria-busy")).toBe("true");
    expect(button.querySelector("svg.mi-signal.is-thinking")).not.toBeNull();
    expect(screen.getByRole("status").textContent).toBe("Saving…");
    expect(button.textContent).not.toContain("Save");
  });
});
