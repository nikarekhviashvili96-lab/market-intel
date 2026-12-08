// The Radar's theme rules (owner, 2026-12-08): the one check asked for — a resolution item is filed under
// "Resolution & crisis management", even though it also names capital.
import { describe, expect, it } from "vitest";
import { themeOf } from "@/lib/radar-theme";

describe("themeOf", () => {
  it("files a resolution item under Resolution & crisis management", () => {
    expect(themeOf("FSB publishes report on the resolvability of banks and bail-in capital")).toBe("Resolution & crisis management");
  });
});
