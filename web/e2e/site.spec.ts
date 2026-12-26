// PLAN-0001 T8 — browser checks (REQ-004, REQ-008, REQ-009, AC-004, AC-005, AC-006) and D-016's tooltip and axis.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { E2E_SITE_URL, FAKE_URL, TEST_EMAIL, TEST_PASSWORD } from "./fake-supabase";

const SITE = E2E_SITE_URL;
// Georgian (both blocks named in AC-004), Cyrillic, Greek, Arabic, CJK — the unit tests use the same list.
const NON_LATIN = /[Ⴀ-ჿᲐ-ᲿЀ-ӿͰ-Ͽ؀-ۿ一-鿿]/;
const SCREENS = "test-results/screens";

async function logIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(TEST_EMAIL);
  await page.getByLabel("Password").fill(TEST_PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL((u) => u.pathname === "/"); // login lands on the home page, Today (SPEC-0016 REQ-1631)
}

/** Log in, then open the chart page these checks were written for. */
async function openChart(page: Page) {
  await logIn(page);
  await page.goto("/series/DGS10");
  await expect(page.getByTestId("latest-value")).toBeVisible();
  await expect(page.getByTestId("series-chart")).toBeVisible();
}

test("every request on page load goes only to the site and the database (REQ-008)", async ({ page }) => {
  const origins = new Set<string>();
  page.on("request", (r) => {
    if (!r.url().startsWith("data:")) origins.add(new URL(r.url()).origin);
  });
  await openChart(page);
  await page.reload();
  await expect(page.getByTestId("latest-value")).toBeVisible();
  expect([...origins].sort()).toEqual([FAKE_URL, SITE].sort());
});

for (const scheme of ["light", "dark"] as const) {
  test(`375×812 in ${scheme} mode: no sideways scroll, value, date and chart on the first screen (AC-005)`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await openChart(page);
    expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe(scheme);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    for (const id of ["latest-value", "latest-date", "series-chart"]) {
      const box = await page.getByTestId(id).boundingBox();
      expect(box, id).not.toBeNull();
      expect(box!.y + box!.height, `${id} ends inside the first screen`).toBeLessThanOrEqual(812);
    }
    await page.screenshot({ path: `${SCREENS}/chart-375x812-${scheme}.png` });
  });
}

const PAGES = [
  { name: "login", path: "/login", loggedIn: false },
  { name: "chart", path: "/series/DGS10", loggedIn: true },
  { name: "change password", path: "/account/password", loggedIn: true },
];

for (const p of PAGES) {
  test(`${p.name}: no accessibility or contrast error, every tap target at least 44×44 px (AC-006)`, async ({ page }) => {
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      if (p.loggedIn) await logIn(page);
      await page.goto(p.path);
      await page.waitForLoadState("networkidle");
      const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
      expect(axe.violations.map((v) => `${scheme}: ${v.id} — ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
      const small = await page.$$eval("a, button, input, select, [role=button]", (els) =>
        els
          .filter((el) => (el as HTMLElement).offsetParent !== null)
          .map((el) => ({ el: (el as HTMLElement).outerHTML.slice(0, 80), r: el.getBoundingClientRect() }))
          .filter(({ r }) => r.width < 44 || r.height < 44)
          .map(({ el, r }) => `${Math.round(r.width)}×${Math.round(r.height)} ${el}`),
      );
      expect(small).toEqual([]);
      await page.context().clearCookies();
    }
  });
}

test("no non-Latin script on any page, login error or tab title (AC-004)", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill(TEST_EMAIL);
  await page.getByLabel("Password").fill("a-wrong-password");
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.locator("main [role=alert]")).toHaveText("Email or password is incorrect.");
  const seen: string[] = [await page.title(), await page.locator("body").innerText()];
  await logIn(page);
  for (const path of ["/series/DGS10", "/account/password"]) {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    seen.push(await page.title(), await page.locator("body").innerText());
  }
  await page.context().clearCookies();
  await page.goto("/auth/confirm");
  await expect(page.locator("main [role=alert]")).toBeVisible();
  seen.push(await page.title(), await page.locator("body").innerText());
  expect(seen.filter((t) => NON_LATIN.test(t))).toEqual([]);
});

test("the y-axis ticks are round steps of 0.25, 0.5 or 1 (D-016)", async ({ page }) => {
  await openChart(page);
  // the y-axis labels are the tick values written with the unit symbol (the x-axis ones are months)
  // wait until the chart has drawn them: with the cross-request cache the page can arrive before the chart has measured itself
  const ticks = page.locator("[data-testid=series-chart] .recharts-cartesian-axis-tick-value");
  await expect(ticks.filter({ hasText: "%" }).nth(1)).toBeVisible();
  const labels = (await ticks.allTextContents()).filter((t) => t.endsWith("%"));
  const values = labels.map((t) => Number(t.replace("%", "")));
  expect(values.length).toBeGreaterThanOrEqual(2);
  const step = values[1] - values[0];
  expect([0.25, 0.5, 1]).toContain(Number(step.toFixed(2)));
  for (let i = 1; i < values.length; i++) expect(Number((values[i] - values[i - 1]).toFixed(2))).toBe(Number(step.toFixed(2)));
});

test("a tap on the chart shows the date and the value (D-016, phone)", async ({ page }) => {
  await openChart(page);
  const chart = page.getByTestId("series-chart");
  const box = (await chart.boundingBox())!;
  await page.touchscreen.tap(box.x + box.width * 0.6, box.y + box.height * 0.5);
  const tip = page.locator(".recharts-tooltip-wrapper");
  await expect(tip).toBeVisible();
  await expect(tip).toContainText(/[A-Z][a-z]{2} \d{1,2}, \d{4}/);
  await expect(tip).toContainText(/\d\.\d{2}%/);
});

test("hovering the chart with a mouse shows the date and the value (D-016, laptop)", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, hasTouch: false, isMobile: false });
  const page = await context.newPage();
  await openChart(page);
  const box = (await page.getByTestId("series-chart").boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5);
  const tip = page.locator(".recharts-tooltip-wrapper");
  await expect(tip).toContainText(/[A-Z][a-z]{2} \d{1,2}, \d{4}/);
  await expect(tip).toContainText(/\d\.\d{2}%/);
  await context.close();
});
