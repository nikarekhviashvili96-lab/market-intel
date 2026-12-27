// FRED's API terms (docs/domain/fred.md): an application that uses the API shows the notice, the acceptance sentence and
// a link to the Terms of Use. Every page that shows a figure taken or computed from a FRED series owes them. Four pages
// did not (found 2026-12-27): the Digest, the Weekly list, a Weekly letter and the Factsheet.
// The four pages are async server pages that read the database, so this test reads their source: each must draw the
// sources line with `fred` on, or the notice's own constants. The line itself is rendered here once.
// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import path from "node:path";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import SourcesLine from "@/app/components/SourcesLine";
import { FRED_API_NOTICE, FRED_TERMS_URL, TERMS_ACCEPTANCE } from "@/lib/registry";

vi.mock("@/app/components/AppNav", () => ({ AccountLinks: () => null }));

afterEach(cleanup);

const page = (file: string) => readFileSync(path.resolve(__dirname, "../app", file), "utf8");
/** `<SourcesLine … fred />` or `fred={true}` — never `fred={false}` */
const LINE_WITH_FRED = /<SourcesLine\b[^>]*\bfred(?:\s*\/?>|\s+[a-zA-Z]|=\{true\})/;

describe("pages that show figures from FRED series owe FRED's notice", () => {
  it.each([
    ["the Digest", "markets/digest/page.tsx"],
    ["the Weekly list", "markets/weekly/page.tsx"],
    ["a Weekly letter", "markets/weekly/[id]/page.tsx"],
    // already right, kept here so that a later change cannot drop it unnoticed
    ["the Overview", "markets/page.tsx"],
  ])("%s draws the sources line with FRED's notice", (_name, file) => {
    expect(page(file)).toMatch(LINE_WITH_FRED);
  });

  it("the Factsheet carries the notice, the acceptance sentence and the link in its own last paragraph (a footer is not printed)", () => {
    const source = page("portfolio/analytics/factsheet/page.tsx");
    expect(source).toContain("{FRED_API_NOTICE}");
    expect(source).toContain("{TERMS_ACCEPTANCE}");
    expect(source).toContain("href={FRED_TERMS_URL}");
    // the print rules hide every <footer>; the notice must not sit in one
    expect(source).not.toMatch(/<footer\b/);
  });

  it("the line with no credit of its own still shows the notice, the acceptance sentence and the link", () => {
    render(<SourcesLine credits={[]} fred />);
    expect(screen.getByText(FRED_API_NOTICE)).toBeTruthy();
    expect(screen.getByTestId("sources").textContent).toContain(TERMS_ACCEPTANCE);
    expect(screen.getByRole("link", { name: "FRED Terms of Use" }).getAttribute("href")).toBe(FRED_TERMS_URL);
  });
});
