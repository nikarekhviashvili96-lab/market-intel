// D-086: the `e2e` gate shows only the last lines of this run's output, and Playwright prints a failure's message far
// above them — so a CI failure said which line failed but not what it measured. This reporter prints, as the very
// last lines of the run, one line per failed test: its title and the first line of its error message.
import type { Reporter, TestCase, TestResult } from "@playwright/test/reporter";

const strip = (s: string) => s.replace(/\u001b\[[0-9;]*m/g, "");

/** The line the gate's tail should carry: the message's first four non-empty lines (the test's own words, the matcher,
 *  expected, received) joined into one, without colour codes, at most 500 characters. */
export function failureLine(title: string, message: string | undefined): string {
  const lines = strip(message ?? "").split("\n").map((l) => l.trim()).filter((l) => l.length > 0).slice(0, 4);
  return `FAILED ${title} — ${lines.length ? lines.join(" | ") : "no error message"}`.slice(0, 500);
}

export default class FailureLines implements Reporter {
  private lines: string[] = [];

  onTestEnd(test: TestCase, result: TestResult): void {
    if (result.status === "passed" || result.status === "skipped") return;
    this.lines.push(failureLine(test.titlePath().slice(-2).join(" › "), result.error?.message));
  }

  onEnd(): void {
    for (const line of this.lines.slice(-10)) console.log(line);
  }

  printsToStdio(): boolean {
    return false; // the list reporter stays the one that draws progress
  }
}
