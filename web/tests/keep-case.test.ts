// SPEC-0016 REQ-1642: uppercase styling never changes a mixed-case abbreviation.
import { describe, expect, it } from "vitest";
import { INSTITUTIONS, GROUPS } from "@/lib/radar-institutions";
import { hasMixedCaseAbbreviation, keepCase } from "@/lib/keep-case";

describe("keepCase", () => {
  it.each(["IFIs", "BoE", "iShares", "More: BoE, EIB"])("%s is a mixed-case abbreviation", (label) => {
    expect(keepCase(label)).toBe("keep-case");
  });

  it.each(["Standard setters", "Central banks & supervisors", "EBRD", "World Bank", "Fed", "More: ADB, EIB"])(
    "%s is left to the style",
    (label) => {
      expect(hasMixedCaseAbbreviation(label)).toBe(false);
      expect(keepCase(label)).toBe("");
    },
  );

  it("the Radar's group names: only IFIs needs it, and it is spelt IFIs", () => {
    expect(GROUPS).toContain("IFIs");
    expect(GROUPS.filter((g) => keepCase(g))).toEqual(["IFIs"]);
    expect(INSTITUTIONS.map((i) => i.group)).not.toContain("IFIS");
  });
});
