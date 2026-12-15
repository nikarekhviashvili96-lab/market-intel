// D-086: the browser run ends with one line per failed test, so the gate's short tail says what was measured.
import { describe, expect, it } from "vitest";
import { failureLine } from "../e2e/failure-lines";

describe("the last lines of a failed browser run", () => {
  it("carries the title and the first line of the message, without colour codes", () => {
    const message = "fee-impact table fits its card: needs 331px, card 325px\n\n\u001b[2mexpect(\u001b[22mreceived\u001b[2m)\u001b[22m.toBeLessThanOrEqual(expected)\n\nExpected: <= 0\nReceived:    6\n\n  at somewhere";
    expect(failureLine("375 px › Analytics at 375 px", message)).toBe(
      "FAILED 375 px › Analytics at 375 px — fee-impact table fits its card: needs 331px, card 325px | expect(received).toBeLessThanOrEqual(expected) | Expected: <= 0 | Received:    6",
    );
  });
  it("a failure with no message still gets a line, and a long one is cut", () => {
    expect(failureLine("t", undefined)).toBe("FAILED t — no error message");
    expect(failureLine("t", "x".repeat(900))).toHaveLength(500);
  });
});
