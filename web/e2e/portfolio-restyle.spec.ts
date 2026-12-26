// SPEC-0016 Phase 4 (Portfolio pages restyled): AC-1616 / REQ-1617 (no sideways scroll of a page, no table past its
// panel, no wrapped number — Watchlist, Portfolios, every Analytics tab, the factsheet, company, series, login and the
// password page, both themes, both widths), REQ-1618 (every chart series has a text label, at most five colours plus
// Other, nothing told apart by colour alone), REQ-1642 (no uppercase style on a mixed-case label) and REQ-1616 (the
// factsheet prints on white paper whatever the theme).
import { expect, test, type Page } from "@playwright/test";
import { FAKE_URL, TEST_EMAIL, TEST_PASSWORD } from "./fake-supabase";

const DEMO = "00000000-0000-4000-8000-0000000000d1";

async function logIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(TEST_EMAIL);
  await page.getByLabel("Password").fill(TEST_PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}

const PAGES = [
  "/portfolio",
  "/portfolio/portfolios",
  `/portfolio/analytics?p=${DEMO}`,
  `/portfolio/analytics?p=${DEMO}&tab=performance`,
  `/portfolio/analytics?p=${DEMO}&tab=risk`,
  `/portfolio/analytics?p=${DEMO}&tab=exposures`,
  `/portfolio/analytics?p=${DEMO}&tab=scenarios`,
  `/portfolio/analytics?p=${DEMO}&tab=planning`,
  `/portfolio/analytics/factsheet?p=${DEMO}`,
  "/company/MSFT",
  "/series/DGS10",
  "/account/password",
];

/** Runs in the page: sideways scroll, tables past their panel, wrapped numbers, uppercase on mixed-case labels. */
function inspect() {
  const out: string[] = [];
  const over = document.documentElement.scrollWidth - document.documentElement.clientWidth;
  if (over > 1) out.push(`page +${over}px`);
  for (const t of document.querySelectorAll("table")) {
    const r = t.getBoundingClientRect();
    if (r.width === 0) continue;
    // a table either fits its parent, or sits inside its own scrolling wrapper, which itself stays inside its panel
    let wrap: HTMLElement | null = t.parentElement;
    while (wrap && !/auto|scroll/.test(getComputedStyle(wrap).overflowX)) wrap = wrap.parentElement;
    const box = (wrap ?? t.parentElement!).getBoundingClientRect();
    const panel = (wrap ?? t).closest('[data-slot="card"], details, section, main')?.getBoundingClientRect() ?? box;
    if (!wrap && r.right > box.right + 1) out.push(`a table leaves its panel (${Math.round(r.right - box.right)}px)`);
    if (box.right > panel.right + 1 || box.left < panel.left - 1) out.push(`a table's wrapper leaves its panel (${Math.round(box.right - panel.right)}px)`);
    if (box.right > document.documentElement.clientWidth + 1) out.push("a table's wrapper leaves the screen");
    for (const cell of t.querySelectorAll("td, th")) {
      const text = (cell.textContent ?? "").trim();
      if (!/^[+\-−$₾£€]?[\d,.]+[%KMBT]?$/.test(text)) continue;
      const cs = getComputedStyle(cell);
      const lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.3;
      // the height of the text itself (a cell is as tall as its row, so its own box says nothing)
      const range = document.createRange();
      range.selectNodeContents(cell);
      if (range.getBoundingClientRect().height > lh * 1.6) out.push(`number wraps: ${text}`);
    }
  }
  for (const v of document.querySelectorAll('[data-testid="kpi-value"], [data-testid="latest-value"], [data-testid="local-price"]')) {
    const el = v as HTMLElement;
    const cs = getComputedStyle(el);
    const lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.3;
    if (el.getBoundingClientRect().height > lh * 1.6) out.push(`number wraps: ${el.textContent}`);
    if (el.scrollWidth > el.clientWidth + 1) out.push(`number overflows its tile: ${el.textContent}`);
  }
  const mixed = /\b[A-Z]{2,}[a-z]+\b|\b[A-Za-z]*[a-z][A-Z]+[A-Za-z]*\b/;
  for (const e of document.querySelectorAll("h1, h2, h3, summary, th, label, button, dt, [data-testid='kpi-value']")) {
    if (mixed.test(e.textContent ?? "") && getComputedStyle(e).textTransform === "uppercase") out.push(`uppercase on a mixed-case label: ${e.textContent}`);
  }
  return out;
}

for (const width of [375, 1440]) {
  for (const scheme of ["light", "dark"] as const) {
    test(`Portfolio pages: no sideways scroll, no table past its panel, no wrapped number at ${width} px, ${scheme}`, async ({ browser }) => {
      test.setTimeout(420_000);
      const context = await browser.newContext({ viewport: { width, height: width === 375 ? 812 : 900 } });
      await context.addInitScript((t) => localStorage.setItem("theme", t), scheme);
      const page = await context.newPage();
      const problems: string[] = [];
      // the login page first, while nobody is signed in
      await page.goto("/login", { waitUntil: "load" });
      await page.waitForLoadState("networkidle");
      await expect(page.locator("html")).toHaveAttribute("data-theme", scheme);
      for (const f of await page.evaluate(inspect)) problems.push(`/login: ${f}`);
      await logIn(page);
      for (const path of PAGES) {
        await page.goto(path, { waitUntil: "load" });
        await page.waitForLoadState("networkidle");
        await expect(page.locator("html")).toHaveAttribute("data-theme", scheme);
        for (const f of await page.evaluate(inspect)) problems.push(`${path}: ${f}`);
      }
      // the Portfolios page with a holding's lots open, and the All view of the performance chart
      await page.goto("/portfolio/portfolios?lots=VOO&view=All", { waitUntil: "load" });
      await page.waitForLoadState("networkidle");
      for (const f of await page.evaluate(inspect)) problems.push(`/portfolio/portfolios (lots open, All view): ${f}`);
      await context.close();
      expect(problems).toEqual([]);
    });
  }
}

// The same fit check at the narrowest width that still puts the four summary cards in one row (1024 px; the row holds
// from 1024 to 1279 before the page reaches its full width): an amount in the millions must stay inside its card.
test("Portfolios summary: $1,234,567.89 stays inside each of the four cards at 1024 px", async ({ browser }) => {
  test.setTimeout(120_000);
  const context = await browser.newContext({ viewport: { width: 1024, height: 900 } });
  const page = await context.newPage();
  await logIn(page);
  await page.goto("/portfolio/portfolios", { waitUntil: "load" });
  await page.waitForLoadState("networkidle");
  const summary = page.getByTestId("summary");
  await expect(summary.getByTestId("kpi-value")).toHaveCount(4);
  const seen = await summary.evaluate((s) => {
    const values = [...s.querySelectorAll<HTMLElement>('[data-testid="kpi-value"]')];
    const tops = new Set(values.map((v) => Math.round(v.closest("div, li, article")!.getBoundingClientRect().top)));
    for (const v of values) v.textContent = "$1,234,567.89";
    return {
      rows: tops.size,
      out: values.map((v) => {
        const range = document.createRange();
        range.selectNodeContents(v);
        const text = range.getBoundingClientRect();
        const card = v.parentElement!.getBoundingClientRect();
        const pad = parseFloat(getComputedStyle(v.parentElement!).paddingRight);
        return Math.max(0, Math.round(text.right - (card.right - pad)));
      }),
    };
  });
  expect(seen.rows, "the four cards stand in one row at 1024 px").toBe(1);
  expect(seen.out, "px each amount runs past its card's inner edge").toEqual([0, 0, 0, 0]);
  for (const f of await page.evaluate(inspect)) expect(f, "/portfolio/portfolios at 1024 px").toBe("");
  await context.close();
});

// "No long description under a page title" (the owner's order of 2026-12-26) — and "nothing a page shows today may be
// lost": the sentence that was a Portfolio page's description still reaches a viewer, under the "owner only" message.
test.describe("a viewer on a Portfolio page", () => {
  const be = (role: "owner" | "viewer") => fetch(`${FAKE_URL}/__fake/today?role=${role}`, { method: "POST" });
  test.afterEach(async () => {
    await be("owner");
  });
  test("still reads the page's sentence, as a small line under the message", async ({ page }) => {
    await be("viewer");
    await logIn(page);
    for (const path of ["/portfolio", "/portfolio/portfolios"]) {
      await page.goto(path);
      const note = page.getByTestId("page-note");
      await expect(note, path).toBeVisible({ timeout: 30_000 });
      expect(((await note.innerText()).trim().length), `${path}: the sentence is not empty`).toBeGreaterThan(20);
    }
  });
});

test.describe("Charts carry a text label per series (REQ-1618)", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  for (const scheme of ["light", "dark"] as const) {
    test(`allocation, performance lines, composition, scatter, analysts: every series named, five colours plus Other, ${scheme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await logIn(page);

      // allocation: every segment of the stacked bar is a row with a ticker and a percentage; at most five coloured plus
      // Other. DESIGN.md "Allocation": one bar, 24px tall, 2px gaps, 4px ends — and no donut.
      await page.goto("/portfolio/portfolios?view=All");
      const allocation = page.getByTestId("allocation");
      await expect(allocation).toBeVisible({ timeout: 30_000 });
      await expect(allocation.locator("svg, circle")).toHaveCount(0);
      const bar = allocation.getByTestId("allocation-bar");
      await expect(bar).toHaveCount(1);
      const drawn = await bar.evaluate((el) => {
        const box = el.getBoundingClientRect();
        const segs = [...el.children].map((c) => c.getBoundingClientRect());
        return {
          height: box.height,
          radius: getComputedStyle(el).borderTopLeftRadius,
          gaps: segs.slice(1).map((s, i) => Math.round((s.left - segs[i].right) * 100) / 100),
          widths: segs.map((s) => s.width),
          filled: Math.abs(segs[0].left - box.left) < 0.5 && Math.abs(segs[segs.length - 1].right - box.right) < 0.5,
        };
      });
      expect(drawn.height, "24px tall").toBe(24);
      expect(drawn.radius, "4px ends").toBe("4px");
      for (const g of drawn.gaps) expect(g, "2px gaps").toBeCloseTo(2, 1);
      for (const w of drawn.widths) expect(w, "no segment thinner than 2px").toBeGreaterThanOrEqual(2);
      expect(drawn.filled, "the segments fill the bar end to end").toBe(true);
      const slices = await bar.locator("> span").evaluateAll((els) => els.map((e) => e.getAttribute("title") ?? ""));
      const rows = await allocation.getByTestId("allocation-row").evaluateAll((els) => els.map((e) => e.textContent ?? ""));
      expect(rows.length, "rows = slices").toBe(slices.length);
      expect(rows.length, "five coloured plus Other").toBeLessThanOrEqual(6);
      for (const r of rows) expect(r).toMatch(/[A-Za-z].*\d+\.\d+%/);
      // the demo has six holdings: the sixth folds into Other, and the sentence under the list names it
      await expect(allocation.getByTestId("allocation-other")).toContainText("Other:");
      const fills = await bar.locator("> span").evaluateAll((els) => els.map((e) => (e as HTMLElement).style.background));
      expect(fills.length, "a colour per segment").toBe(slices.length);
      expect(fills.filter((f) => f === "var(--cat-other)").length, "one Other slice").toBe(1);
      for (const f of fills) expect(f).toMatch(/^var\(--(chart-[1-5]|cat-other)\)$/);

      // performance, All view: a legend entry with text for every drawn line, at most five tickers plus the portfolio
      const perf = page.getByTestId("performance-chart");
      await expect(perf).toBeVisible({ timeout: 30_000 });
      const legend = await perf.locator("ul li").evaluateAll((els) => els.map((e) => (e.textContent ?? "").trim()).filter(Boolean));
      expect(legend.length, "legend entries").toBeGreaterThanOrEqual(2);
      expect(legend.length, "at most five tickers plus the portfolio").toBeLessThanOrEqual(6);
      expect(legend.some((l) => l.startsWith("Portfolio"))).toBe(true);
      const lineCount = await perf.locator("path.recharts-line-curve").count();
      expect(lineCount, "a line per legend entry").toBe(legend.length);
      await expect(page.locator("main")).toContainText("Not drawn here");

      // composition bar: each segment's ETF and weight is in the legend
      const comp = page.getByTestId("composition");
      await expect(comp).toBeVisible();
      const segs = await comp.locator("[role=img] > span").evaluateAll((els) => els.map((e) => e.getAttribute("title") ?? ""));
      const names = await comp.locator("figcaption li").evaluateAll((els) => els.map((e) => e.textContent ?? ""));
      expect(names.length).toBe(segs.length);
      for (const s of segs) expect(names.some((n) => n.includes(s.split(" ")[0])), `${s} is named`).toBe(true);

      // risk vs return: every point is labelled with its name; the legend names the three kinds
      await page.goto(`/portfolio/analytics?p=${DEMO}`);
      const scatter = page.getByTestId("scatter");
      await expect(scatter).toBeVisible({ timeout: 30_000 });
      await expect(scatter.locator("ul li")).toHaveCount(3);
      await expect(scatter.locator(".recharts-label-list text").first()).toBeVisible({ timeout: 15_000 });
      expect(await scatter.locator(".recharts-label-list text").count(), "a label per point").toBeGreaterThan(2);

      // analysts' ratings (company page): every part has its name and count
      await page.goto("/company/MSFT");
      const analysts = page.getByTestId("analysts");
      if (await analysts.count()) {
        const parts = await analysts.locator("ul li").evaluateAll((els) => els.map((e) => e.textContent ?? ""));
        expect(parts.length).toBe(5);
        for (const p of parts) expect(p).toMatch(/[A-Za-z]+.*\d/);
      }
    });
  }
});

test.describe("The factsheet on paper (REQ-1616)", () => {
  test.use({ viewport: { width: 1000, height: 900 } });

  test("printed from the dark theme it is dark ink on white", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await page.addInitScript(() => localStorage.setItem("theme", "dark"));
    await logIn(page);
    await page.goto(`/portfolio/analytics/factsheet?p=${DEMO}`);
    await expect(page.getByTestId("factsheet")).toBeVisible({ timeout: 30_000 });
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    const screenBg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(screenBg, "dark on screen").not.toBe("rgb(255, 255, 255)");
    await page.emulateMedia({ media: "print", colorScheme: "dark" });
    const paper = await page.evaluate(() => {
      const cs = (e: Element) => getComputedStyle(e);
      const lum = (c: string) => {
        const m = c.match(/\d+(\.\d+)?/g)!.map(Number);
        return (0.2126 * m[0] + 0.7152 * m[1] + 0.0722 * m[2]) / 255;
      };
      const sheet = document.querySelector("[data-factsheet]")!;
      const section = sheet.querySelector("section")!;
      return {
        body: cs(document.body).backgroundColor,
        section: cs(section).backgroundColor,
        text: lum(cs(sheet.querySelector("h1")!).color),
        muted: lum(cs(sheet.querySelector("dt")!).color),
        scheme: cs(document.documentElement).colorScheme,
      };
    });
    expect(paper.body).toBe("rgb(255, 255, 255)");
    expect(paper.section).toBe("rgb(255, 255, 255)");
    expect(paper.text, "headline is dark ink").toBeLessThan(0.3);
    expect(paper.muted, "secondary text is dark enough for paper").toBeLessThan(0.5);
    expect(paper.scheme).toBe("light");
  });
});
