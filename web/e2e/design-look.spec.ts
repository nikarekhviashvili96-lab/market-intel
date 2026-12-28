// What the look over the whole site found and repaired (D-714; the owner's order of 2026-12-26,
// design/OWNER-ORDER-2026-12-26.md) — with the production build and the fake Supabase. Each check holds one repair:
//   1. a page that is not found is drawn in the site's own look in both themes (the framework's own page was white
//      in the dark theme too)
//   2. the labels under a chart's time axis do not run into each other where three charts share a row (Today, 1440 px)
//   3. on a phone no name of a digest tile and no title of a key figure is cut (Markets → Overview, 375 px)
//   4. the start date under a period's name is not broken at its hyphens (Analytics → Performance, 375 px)
//   5. no name of a point of the risk and return chart is cut by the chart's edge (Analytics, 1440 px)
// The pictures of the whole site are taken by e2e/design-look-shots.spec.ts, on request.
import { expect, test, type Browser, type Page } from "@playwright/test";
import { FAKE_URL, TEST_EMAIL, TEST_PASSWORD } from "./fake-supabase";

const DEMO = "00000000-0000-4000-8000-0000000000d1";

async function logIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(TEST_EMAIL);
  await page.getByLabel("Password").fill(TEST_PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}
const post = (path: string) => fetch(`${FAKE_URL}${path}`, { method: "POST" });

// the first page of a run is opened on a server that has just started
test.beforeEach(() => test.setTimeout(120_000));

// the sample data is left as it was found, also when a test stops before its own last lines
test.afterEach(async () => {
  await post("/__fake/economy");
});

async function open(browser: Browser, width: number, theme: "light" | "dark" = "light") {
  const context = await browser.newContext({ viewport: { width, height: width === 375 ? 812 : 900 } });
  await context.addInitScript((t) => localStorage.setItem("theme", t), theme);
  const page = await context.newPage();
  await logIn(page);
  return { context, page };
}
async function arrived(page: Page) {
  await expect(page.getByTestId("skeleton")).toHaveCount(0, { timeout: 60_000 });
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => document.fonts.ready);
}

for (const theme of ["light", "dark"] as const) {
  test(`a page that is not found is drawn in the site's look, ${theme}`, async ({ browser }) => {
    const { context, page } = await open(browser, 375, theme);
    try {
      await page.goto("/news/mars");
      const sentence = page.locator("main").getByText("could not be found");
      await expect(sentence, "the sentence stands in the page's own part").toBeVisible({ timeout: 15_000 });
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      const look = await sentence.evaluate((el) => {
        const token = (name: string, property: "backgroundColor" | "color") => {
          const probe = document.createElement("div");
          probe.style[property] = `var(${name})`;
          document.body.append(probe);
          const value = getComputedStyle(probe)[property];
          probe.remove();
          return value;
        };
        return {
          page: getComputedStyle(document.body).backgroundColor,
          pageToken: token("--bg", "backgroundColor"),
          ink: getComputedStyle(document.body).color,
          inkToken: token("--ink", "color"),
          typeface: getComputedStyle(el).fontFamily,
          sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        };
      });
      expect(look.page, "the page's own colour behind it").toBe(look.pageToken);
      expect(look.ink, "the site's ink").toBe(look.inkToken);
      expect(look.typeface, "the site's typeface").toContain("Schibsted Grotesk");
      expect(look.sideways, "no sideways scroll").toBeLessThanOrEqual(0);
      // the way back is a control a finger can take
      const back = page.locator("main").getByRole("link", { name: "Back to Today" });
      await expect(back).toHaveAttribute("href", "/");
      expect((await back.boundingBox())!.height, "the link's height on a phone").toBeGreaterThanOrEqual(44);
    } finally {
      await context.close();
    }
  });
}

test("Today at 1440 px: under each of the three charts of a row the dates do not run into each other", async ({ browser }) => {
  // the United States' consumer prices of the sample data cover under two years: its axis is labelled by month
  await post("/__fake/economy?us=1&emerging=1");
  const { context, page } = await open(browser, 1440);
  try {
    await page.goto("/", { waitUntil: "load" });
    await arrived(page);
    const charts = page.locator("[data-chart-of]");
    await expect(charts).toHaveCount(3);
    await expect(page.locator("[data-chart-of] .recharts-xAxis-tick-labels")).toHaveCount(3, { timeout: 30_000 });
    const found = await page.evaluate(() => {
      const collisions: string[] = [];
      let labels = 0;
      for (const chart of document.querySelectorAll("[data-chart-of]")) {
        const ticks = [...chart.querySelectorAll(".recharts-xAxis-tick-labels text")].map((t) => ({ text: t.textContent ?? "", box: t.getBoundingClientRect() }));
        ticks.sort((a, b) => a.box.left - b.box.left);
        labels += ticks.length;
        for (let i = 1; i < ticks.length; i++) {
          if (ticks[i].box.left < ticks[i - 1].box.right + 2) collisions.push(`${chart.getAttribute("data-chart-of")}: "${ticks[i - 1].text}" and "${ticks[i].text}"`);
        }
      }
      return { collisions, labels };
    });
    expect(found.labels, "the charts have dates under them").toBeGreaterThan(6);
    expect(found.collisions, "dates that touch or lie over each other").toEqual([]);
  } finally {
    await post("/__fake/economy");
    await context.close();
  }
});

test("Markets on a phone: no name of a digest tile and no title of a key figure is cut", async ({ browser }) => {
  const { context, page } = await open(browser, 375);
  try {
    await page.goto("/markets", { waitUntil: "load" });
    await arrived(page);
    await expect(page.getByTestId("digest-tile").first()).toBeVisible();
    await expect(page.getByTestId("key-figure").first()).toBeVisible();
    const found = await page.evaluate(() => {
      const names = [...document.querySelectorAll<HTMLElement>('[data-testid="digest-tile"] > span:first-child, [data-testid="key-figure"] a > span:first-child')];
      return {
        names: names.length,
        cut: names.filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => `"${el.textContent}" — ${el.scrollWidth} px of text in ${el.clientWidth} px`),
        sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });
    expect(found.names, "names were measured").toBeGreaterThan(8);
    expect(found.cut, "names that are cut").toEqual([]);
    expect(found.sideways, "no sideways scroll").toBeLessThanOrEqual(0);
  } finally {
    await context.close();
  }
});

test("Analytics → Performance on a phone: the date under a period's name stands on one line", async ({ browser }) => {
  const { context, page } = await open(browser, 375);
  try {
    await page.goto(`/portfolio/analytics?p=${DEMO}&tab=performance`, { waitUntil: "load" });
    await arrived(page);
    const dates = page.locator('th[scope="row"] > span').filter({ hasText: /^from [A-Z][a-z]{2} \d{1,2}, \d{4}$/ }); // "from Dec 25, 2025" since the second look (D-719)
    await expect(dates.first()).toBeVisible({ timeout: 30_000 });
    const lines = await dates.evaluateAll((els) => els.map((el) => `${el.textContent}: ${Math.round(el.getBoundingClientRect().height / parseFloat(getComputedStyle(el).lineHeight))} line(s)`));
    expect(lines.length, "periods with a start date").toBeGreaterThan(2);
    expect(lines.filter((l) => !l.endsWith(": 1 line(s)")), "dates broken over several lines").toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), "no sideways scroll of the page").toBeLessThanOrEqual(0);
  } finally {
    await context.close();
  }
});

test("Analytics at 1440 px: every name on the risk and return chart is drawn whole inside the chart", async ({ browser }) => {
  const { context, page } = await open(browser, 1440);
  try {
    await page.goto(`/portfolio/analytics?p=${DEMO}`, { waitUntil: "load" });
    await arrived(page);
    const chart = page.getByTestId("scatter");
    await chart.scrollIntoViewIfNeeded();
    await expect(chart.locator("svg.recharts-surface text.recharts-label").first()).toBeVisible({ timeout: 30_000 });
    const found = await chart.evaluate((root) => {
      const frame = root.querySelector("svg.recharts-surface")!.getBoundingClientRect();
      const names = [...root.querySelectorAll("svg.recharts-surface text.recharts-label")].map((t) => ({ text: t.textContent ?? "", box: t.getBoundingClientRect() }));
      return {
        names: names.length,
        cut: names.filter((n) => n.box.top < frame.top || n.box.bottom > frame.bottom || n.box.left < frame.left || n.box.right > frame.right).map((n) => `"${n.text}" — ${Math.round(frame.top - n.box.top)} px above the chart's top edge`),
      };
    });
    expect(found.names, "the points have names").toBeGreaterThan(4);
    expect(found.cut, "names cut by the chart's edge").toEqual([]);
  } finally {
    await context.close();
  }
});
