import { describe, expect, it } from "vitest";
import { refusalText } from "@/lib/valuation-proof-text";

describe("what is copied when the trial did not run", () => {
  it("says our own words", () => {
    expect(refusalText(503, "text/plain; charset=utf-8", "The value is missing.")).toBe("RESULT: the trial did not run. The value is missing.");
  });

  it.each([
    [401, "text/html", "<html>sign in at https://invented.example/sso?id=123</html>"],
    [503, "text/html; charset=utf-8", "<html>request id 123</html>"],
    [503, "text/plain", "see https://invented.example/123"],
    [500, "text/plain", "request id 123"],
    [404, null, "id 123"],
  ])("says only the code of any other answer (%s, %s)", (status, type, body) => {
    expect(refusalText(status, type, body)).toBe(`RESULT: the trial did not run. The answer had the code ${status}.`);
  });
});
