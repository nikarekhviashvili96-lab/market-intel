// The Radar's theme rules (owner, 2026-12-08; SPEC-0013 REQ-1304): the narrow topic wins — a resolution item is filed
// under Resolution even though it also names capital, an AI-in-finance item under AI — and the new themes take the
// publications that were "Other" before (titles from the institutions' feeds of 2026-12-12).
import { describe, expect, it } from "vitest";
import { THEME_NAMES, THEMES, themeOf, themeStyle } from "@/lib/radar-theme";

describe("themeOf", () => {
  it("files a resolution item under Resolution", () => {
    expect(themeOf("FSB publishes report on the resolvability of banks and bail-in capital")).toBe("Resolution");
  });

  it("files regulators' work on AI under AI, before supervision or stability", () => {
    expect(themeOf("Financial stability implications of AI adoption in the financial industry")).toBe("AI");
    expect(themeOf("Artificial intelligence, monetary policy and financial stability")).toBe("AI");
  });

  it.each([
    ["Bank rate increased to 4% - November 2026 Monetary Policy Summary and Minutes", "Monetary policy & economy"],
    ["Federal Reserve issues FOMC statement", "Monetary policy & economy"],
    ["2026 List of Global Systemically Important Banks (G-SIBs)", "Capital & stability"],
    ["Press Release: First-Citizens Bank & Trust Company Assumes Substantially All Deposits of United Fidelity Bank", "Resolution"],
    ["Financial Institution Letter: GENIUS Act: Reporting Forms for FDIC-Supervised Permitted Payment Stablecoin Issuers", "Crypto"],
    ["EIB signs $200 million loan with Enel Chile for battery storage and Santiago grid upgrades", "Climate"],
    ["Summary of the RTGS CHAPS Industry Forum - 13 October 2026", "Payments & fintech"],
    ["Federal Reserve Board announces approval of application by First Bancorp", "Supervision & conduct"],
    ["Bank of England announces new office space in Leeds", "Other"],
  ])("%s → %s", (title, theme) => {
    expect(themeOf(title)).toBe(theme);
  });

  it("gives every theme its own icon and no colour of its own (REQ-1641), no sparkle", () => {
    expect(new Set(THEMES.map((t) => t.icon)).size).toBe(THEMES.length);
    expect(THEMES.map((t) => t.icon)).not.toContain("spark");
    for (const t of THEMES) expect(Object.keys(t).sort()).toEqual(["icon", "name", "short"]);
    expect(THEME_NAMES.at(-1)).toBe("Other");
    expect(themeStyle("Other")).toEqual({ name: "Other", short: "Other", icon: "dot" });
  });
});
