// SPEC-0016 AC-1606 (REQ-1606): with a slowed database the page's frame is on screen before its data — the title is
// visible while a skeleton stands where the data will come — and in-app links are prefetched. The fake Supabase waits
// SLOW_MS before every answer for the length of one test (its /__fake/latency control), then is put back.
import { expect, test, type Page } from "@playwright/test";
import { FAKE_URL, TEST_EMAIL, TEST_PASSWORD } from "./fake-supabase";

const SLOW_MS = 1200;

/** [path, the title that must show at once, a selector that shows only once the data has arrived] */
const PAGES: [string, string, string][] = [
  ["/", "Today", '[data-testid="today-footer"]'], // the home page's last part (SPEC-0023)
  ["/markets", "Overview", '[data-testid="tile"]'],
  ["/economy/united-states", "US Economy", '[data-testid="key-figure"]'], // its charts are inside the closed "More data" (SPEC-0018 REQ-1801)
  ["/economy/georgia", "Georgia", '[data-testid="tile"]'],
  ["/news/global", "News", '[data-testid="news-donut"]'],
  ["/regulatory/radar", "Radar", '[data-testid="radar-count"]'],
  ["/markets/digest", "Digest", '[data-testid="digest-full"]'],
  ["/portfolio", "Watchlist", '[data-testid="watchlist"]'],
  ["/portfolio/portfolios", "Portfolios", '[data-testid="holdings"]'],
  ["/portfolio/analytics?p=00000000-0000-4000-8000-0000000000d1", "Analytics", '[data-testid="kpi-strip"]'],
  ["/portfolio/analytics/factsheet?p=00000000-0000-4000-8000-0000000000d1", "Portfolio factsheet", '[data-testid="factsheet"]'],
  ["/series/DGS10", "DGS10", '[data-testid="series-chart"]'],
  ["/company/MSFT", "MSFT", '[data-testid="company-header"]'],
];

async function logIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(TEST_EMAIL);
  await page.getByLabel("Password").fill(TEST_PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}

const slow = (ms: number | null) => fetch(`${FAKE_URL}/__fake/latency${ms === null ? "" : `?ms=${ms}`}`, { method: "POST" });

test.afterEach(async () => {
  await slow(null);
});

test("with a slowed database every main page shows its title and a skeleton before its data (AC-1606)", async ({ page }) => {
  test.setTimeout(240_000);
  await logIn(page);
  await slow(SLOW_MS);
  for (const [path, title, ready] of PAGES) {
    await page.goto(path, { waitUntil: "commit" });
    const heading = page.getByRole("heading", { level: 1, name: title, exact: true });
    const skeleton = page.getByTestId("skeleton").first();
    // the frame: header navigation, the title and a skeleton — and not yet the data
    await expect(heading, `${path}: the title`).toBeVisible({ timeout: 20_000 });
    await expect(skeleton, `${path}: a skeleton beside the title`).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Sections" }), `${path}: the navigation`).toBeVisible();
    await expect(page.locator(ready).first(), `${path}: no data yet`).toBeHidden();
    // then the data takes the skeletons' place
    await expect(page.locator(ready).first(), `${path}: the data`).toBeVisible({ timeout: 60_000 });
    await expect(page.getByTestId("skeleton"), `${path}: no skeleton left`).toHaveCount(0);
  }
});

test("the page's title is in the first bytes of the answer, before any data (AC-1606)", async ({ page, context }) => {
  await logIn(page);
  await slow(SLOW_MS);
  // the answer as it streams: the title must come in a chunk that arrives before the first figure could (one slowed
  // read is SLOW_MS at the least, and the session check before the page is one more)
  const cookies = (await context.cookies()).map((c) => `${c.name}=${c.value}`).join("; ");
  const started = Date.now();
  const response = await fetch(new URL("/markets", page.url()), { headers: { cookie: cookies } });
  const reader = response.body!.getReader();
  let html = "";
  let titleAt: number | null = null;
  let dataAt: number | null = null;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    html += new TextDecoder().decode(value);
    if (titleAt === null && />Overview<\/h1>/.test(html)) titleAt = Date.now() - started;
    if (dataAt === null && html.includes('data-testid="tile"')) dataAt = Date.now() - started;
  }
  expect(titleAt, "the title was in the answer").not.toBeNull();
  expect(dataAt, "the data was in the answer").not.toBeNull();
  expect(html.indexOf(">Overview</h1>")).toBeLessThan(html.indexOf('data-testid="tile"'));
  expect(html.indexOf('data-testid="skeleton"')).toBeLessThan(html.indexOf('data-testid="tile"'));
  // the data needed at least one slowed read more than the title did
  expect((dataAt as number) - (titleAt as number)).toBeGreaterThan(SLOW_MS / 2);
});

test("in-app links are prefetched (AC-1606)", async ({ page }) => {
  await logIn(page);
  const prefetched = new Set<string>();
  page.on("request", (r) => {
    const h = r.headers();
    if (h["rsc"] || h["next-router-prefetch"] || h["next-router-segment-prefetch"]) prefetched.add(new URL(r.url()).pathname);
  });
  await page.goto("/markets");
  await expect(page.getByTestId("tile").first()).toBeVisible({ timeout: 20_000 });
  // the sections on screen are fetched ahead, so a tap answers from memory: each link leads to its section's first tab
  // (SPEC-0018 REQ-1815), so what is fetched is a page, not a redirect
  await expect.poll(() => [...prefetched].filter((p) => ["/economy/georgia", "/news/global", "/portfolio"].includes(p)).length, { timeout: 15_000 }).toBe(3);
});
