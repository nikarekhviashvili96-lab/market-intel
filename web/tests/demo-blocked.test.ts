// PLAN-0001 T9 demonstration: a planted fake key and a failing test. This PR must be blocked; close it, never merge.
import { expect, it } from "vitest";
const planted = "AKIAQ7XZ3MPLK2WN4RTV";
it("fails on purpose", () => expect(planted.length).toBe(0));
