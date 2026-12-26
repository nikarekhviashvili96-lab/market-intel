// Owner's decisions of 2026-12-15 (night batch N1, part 2; design/DESIGN.md section 5, "Navigation" and "Thinking"):
//  d) the sections are separate buttons (38 px, radius 8, the open one filled with the accent), on a phone in a bar at
//     the bottom of the screen (SPEC-0018 REQ-1816); a section's tabs — News, Portfolio, Analytics — are one segmented control on the --seg-track background (radius 10, the open
//     segment raised and weight 600); News and Radar filters stay smaller pills; on a phone the row scrolls sideways
//     and every target is at least 44 px high;
//  f) the header's Signal mark runs its thinking animation while a page is loading (see the second half of this file).
// It also takes the pictures of one Markets page, one Portfolio page and Analytics at 375 and 1440 px in both themes.
import { expect, test, type Page } from "@playwright/test";
import { FAKE_URL, TEST_EMAIL, TEST_PASSWORD } from "./fake-supabase";

const SHOTS = ".tmp/night/n1b/screens";
const DEMO = "00000000-0000-4000-8000-0000000000d1";
const ANALYTICS = `/portfolio/analytics?p=${DEMO}`;

async function logIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(TEST_EMAIL);
  await page.getByLabel("Password").fill(TEST_PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}

async function open(page: Page, path: string, ready: string) {
  await page.goto(path, { waitUntil: "load" });
  await expect(page.locator(ready).first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("skeleton")).toHaveCount(0, { timeout: 30_000 });
  await page.evaluate(() => document.fonts.ready);
}

/** Runs in the page: a custom property of <html> painted as a background, so it can be compared with a computed colour. */
const token = (page: Page, name: string) =>
  page.evaluate((n) => {
    const probe = document.createElement("div");
    probe.style.background = `var(${n})`;
    document.body.append(probe);
    const colour = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return colour;
  }, name);

const look = (page: Page, selector: string) =>
  page.locator(selector).first().evaluate((e) => {
    const s = getComputedStyle(e);
    const r = e.getBoundingClientRect();
    return { height: Math.round(r.height * 10) / 10, radius: s.borderTopLeftRadius, background: s.backgroundColor, weight: s.fontWeight, border: s.borderTopWidth, size: parseFloat(s.fontSize), shadow: s.boxShadow };
  });

/** [path, a selector that shows once the page is ready, the label of its segmented row, the picture's name] */
const ROWS = [
  ["/news/global", '[data-testid="news-donut"]', "News", "news-global"],
  ["/portfolio", '[data-testid="watchlist"]', "Portfolio", "portfolio-watchlist"],
  [ANALYTICS, '[data-testid="kpi-strip"]', "Analytics view", "analytics"],
] as const;

for (const scheme of ["light", "dark"] as const) {
  test(`d) navigation buttons and segmented rows at 1440 px, ${scheme}`, async ({ browser }) => {
    test.setTimeout(180_000);
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    await context.addInitScript((t) => localStorage.setItem("theme", t), scheme);
    const page = await context.newPage();
    await logIn(page);

    for (const [path, ready, label, name] of ROWS) {
      await open(page, path, ready);
      await expect(page.locator("html")).toHaveAttribute("data-theme", scheme);
      const accent = await token(page, "--accent");
      const track = await token(page, "--seg-track");

      // the sections: separate buttons
      const on = await look(page, 'nav[aria-label="Sections"] a[aria-current="page"]');
      const off = await look(page, 'nav[aria-label="Sections"] a:not([aria-current])');
      for (const [which, b] of [["selected", on], ["other", off]] as const) {
        expect(b.height, `${path}: the ${which} section button's height`).toBe(38);
        expect(b.radius, `${path}: the ${which} section button's radius`).toBe("8px");
      }
      expect(on.background, `${path}: the selected section button is filled with the accent`).toBe(accent);
      expect(off.background, `${path}: the other section button is not the accent`).not.toBe(accent);
      // the owner's order of 2026-12-26: "Section items are plain text; the open one is filled with the accent."
      expect(off.border, `${path}: the other section item is plain text, without a border`).toBe("0px");
      expect(off.background, `${path}: the other section item is plain text, without a fill`).toBe("rgba(0, 0, 0, 0)");

      // the section's row: one joined segmented control
      const row = await look(page, `nav[aria-label="${label}"] [data-pill-row]`);
      expect(row.background, `${path}: the ${label} row's track`).toBe(track);
      expect(row.radius, `${path}: the ${label} row's radius`).toBe("10px");
      const segment = await look(page, `nav[aria-label="${label}"] a[aria-current="page"]`);
      const plain = await look(page, `nav[aria-label="${label}"] a:not([aria-current])`);
      expect(segment.weight, `${path}: the selected segment's weight`).toBe("600");
      expect(segment.background, `${path}: the selected segment is raised`).toBe(scheme === "light" ? "rgb(255, 255, 255)" : "rgb(58, 58, 58)");
      if (scheme === "light") expect(segment.shadow, `${path}: the selected segment has a light shadow`).not.toBe("none");
      expect(plain.background, `${path}: another segment has no fill of its own`).toBe("rgba(0, 0, 0, 0)");
      expect(await page.locator(`nav[aria-label="${label}"] [data-pill-row]`).evaluate((e) => getComputedStyle(e).paddingTop), `${path}: the track's padding`).toBe("4px");

      if (path === "/news/global") {
        // News filters stay smaller pills than the section's segments
        const pill = await look(page, 'nav[aria-label="Category"] a');
        expect(pill.height, "a News filter pill is lower than a section segment").toBeLessThan(plain.height);
        expect(pill.size, "a News filter pill's text is smaller than a section segment's").toBeLessThan(plain.size);
        expect(pill.radius, "a News filter stays a pill").not.toBe("7px");
      }
      await page.screenshot({ path: `${SHOTS}/${name}-1440-${scheme}.png`, fullPage: true });
    }

    // Radar's theme filters are smaller pills too (compared with a News segment, as the News filters are above)
    await open(page, "/news/global", '[data-testid="news-donut"]');
    const segment = await look(page, 'nav[aria-label="News"] a:not([aria-current])');
    await open(page, "/regulatory/radar", '[data-testid="radar-count"]');
    const pill = await look(page, 'nav[aria-label="Themes"] a');
    expect(pill.height, "a Radar filter pill is lower than a section segment").toBeLessThan(segment.height);
    expect(pill.size, "a Radar filter pill's text is smaller than a section segment's").toBeLessThan(segment.size);
    await context.close();
  });

  test(`d) navigation on a phone, 375 px, ${scheme}: 44 px targets, the row scrolls, the page does not`, async ({ browser }) => {
    test.setTimeout(180_000);
    const context = await browser.newContext({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });
    await context.addInitScript((t) => localStorage.setItem("theme", t), scheme);
    const page = await context.newPage();
    await logIn(page);

    for (const [path, ready, label, name] of ROWS) {
      await open(page, path, ready);
      const targets = await page.evaluate((l) => {
        const boxes = (selector: string) =>
          [...document.querySelectorAll(selector)]
            .filter((a) => a.getClientRects().length > 0) // the header's own section buttons are not shown at this width
            .map((a) => ({ name: (a.textContent ?? "").trim(), height: a.getBoundingClientRect().height, inHeader: a.closest("header") !== null }));
        return { sections: boxes('nav[aria-label="Sections"] a'), tabs: boxes(`nav[aria-label="${l}"] a`) };
      }, label);
      expect([...targets.sections, ...targets.tabs].filter((t) => t.height < 44), `${path}: navigation targets under 44 px high`).toEqual([]);
      expect(targets.tabs.length, `${path}: the section's row is on screen`).toBeGreaterThan(1);
      // the sections are the bar at the bottom (SPEC-0018 REQ-1816): five, none in the header, the open one filled
      expect(targets.sections.map((t) => [t.name, t.inHeader]), `${path}: the bar's sections`).toEqual(["News", "Markets", "Economy", "Regulatory", "Portfolio"].map((n) => [n, false]));
      const accent = await token(page, "--accent");
      const on = await look(page, 'nav[aria-label="Sections"]:visible a[aria-current="page"]');
      const off = await look(page, 'nav[aria-label="Sections"]:visible a:not([aria-current])');
      expect([on.radius, off.radius, off.border], `${path}: the bar's buttons are the header's`).toEqual(["8px", "8px", "0px"]); // plain text, no border (the owner's order of 2026-12-26)
      expect(on.background, `${path}: the open section is filled with the accent`).toBe(accent);
      expect(off.background, `${path}: another section is not`).not.toBe(accent);
      expect(off.background, `${path}: a closed section of the bar is plain text, without a fill`).toBe("rgba(0, 0, 0, 0)");
      const sideways = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(sideways, `${path}: the page scrolls sideways by, px`).toBeLessThanOrEqual(0);
      await page.screenshot({ path: `${SHOTS}/${name}-375-${scheme}.png`, fullPage: true });
    }

    // a row wider than a phone scrolls inside itself and the page stays where it is. Until SPEC-0017 this was the
    // Markets row; with four tabs it fits a phone (REQ-1706), so the check reads a News topics' row, the same PillRow.
    // Global's own fits too since SPEC-0021 (three chips, 297 px of 343), so it is Investing's: five chips, 553 px
    await open(page, "/news/investing", '[data-testid="news-donut"]');
    const list = page.locator('nav[aria-label="Category"] ul');
    const before = await list.evaluate((e) => ({ scroll: e.scrollWidth, client: e.clientWidth }));
    expect(before.scroll, "the News topics' row is wider than its window").toBeGreaterThan(before.client);
    await list.evaluate((e) => e.scrollTo({ left: 9999 }));
    await expect.poll(() => list.evaluate((e) => e.scrollLeft)).toBeGreaterThan(0);
    expect(await page.evaluate(() => window.scrollX), "the page did not move sideways").toBe(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await context.close();
  });
}

// ---- f) the header's Signal mark while a page is loading -------------------------------------------------------

const slow = (ms: number | null) => fetch(`${FAKE_URL}/__fake/latency${ms === null ? "" : `?ms=${ms}`}`, { method: "POST" });

test.afterEach(async () => {
  await slow(null);
});

const HEADER_MARK = "header svg.mi-header-mark";

/** Runs in the page: is the header's mark visibly running — the script's "is-thinking", or a cell's animation past its
 *  own delay (the CSS rule of the skeletons gives every cell a delay of 150 ms or more)? */
const markRuns = (page: Page) =>
  page.evaluate((sel) => {
    const svg = document.querySelector(sel);
    if (!svg) return false;
    if (svg.classList.contains("is-thinking")) return true;
    return [...svg.querySelectorAll(".cell")].some((c) =>
      c.getAnimations().some((a) => typeof a.currentTime === "number" && a.currentTime >= (a.effect?.getComputedTiming().delay ?? 0)),
    );
  }, HEADER_MARK);

/** Runs in the page: from now on, note every frame whether the header's mark runs, and when a link was last tapped. */
const recordMark = (page: Page) =>
  page.evaluate((sel) => {
    const w = window as unknown as { __mark: { tap: number | null; first: number | null; frames: number } };
    w.__mark = { tap: null, first: null, frames: 0 };
    document.addEventListener("click", () => { w.__mark.tap = performance.now(); }, { capture: true });
    const tick = () => {
      const svg = document.querySelector(sel);
      const on =
        !!svg &&
        (svg.classList.contains("is-thinking") ||
          [...svg.querySelectorAll(".cell")].some((c) => c.getAnimations().some((a) => typeof a.currentTime === "number" && a.currentTime >= (a.effect?.getComputedTiming().delay ?? 0))));
      w.__mark.frames += 1;
      if (on && w.__mark.first === null) w.__mark.first = performance.now();
      requestAnimationFrame(tick);
    };
    tick();
  }, HEADER_MARK);

const recorded = (page: Page) => page.evaluate(() => (window as unknown as { __mark: { tap: number | null; first: number | null; frames: number } }).__mark);

/** Runs in the page: marks other than the header's (a title's section mark) with any animation on a cell. */
const otherMarksMoving = (page: Page) =>
  page.evaluate(() => [...document.querySelectorAll("svg.mi-signal:not(.mi-header-mark)")].filter((s) => !s.closest("button") && [...s.querySelectorAll(".cell")].some((c) => c.getAnimations().length > 0)).length);

test("f) a slow move inside the site: the header's mark starts after about 150 ms and stops when the page arrives", async ({ browser }) => {
  test.setTimeout(120_000);
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await logIn(page);
  await open(page, "/markets", "main h1");
  await page.waitForLoadState("networkidle");
  expect(await markRuns(page), "still on a loaded page").toBe(false);
  await recordMark(page);
  await slow(1500);
  await page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "Economy" }).click();
  await expect.poll(() => markRuns(page), { message: "the mark runs while the page loads", timeout: 10_000, intervals: [50] }).toBe(true);
  const { tap, first } = await recorded(page);
  expect(first! - tap!, "tap → the mark starts, ms").toBeGreaterThanOrEqual(140);
  // the section mark beside the title is on screen and stays still
  // (Economy opens on Georgia, its first tab: SPEC-0018 REQ-1803)
  await expect(page.getByRole("heading", { level: 1, name: "Georgia", exact: true })).toBeVisible();
  expect(await page.locator("svg.mi-signal:not(.mi-header-mark)").count(), "a title mark is on the page").toBeGreaterThan(0);
  expect(await otherMarksMoving(page), "title marks that move").toBe(0);
  // the data arrives: the mark is still again
  await expect(page.getByTestId("tile").filter({ visible: true }).first()).toBeVisible({ timeout: 60_000 });
  await expect(page.getByTestId("skeleton")).toHaveCount(0, { timeout: 60_000 });
  await expect.poll(() => markRuns(page), { message: "the mark stops when the page has arrived" }).toBe(false);
  await expect(page.locator(HEADER_MARK)).toHaveAttribute("aria-label", "Market Intel");
  await context.close();
});

test("f) a fast move inside the site never starts the header's mark", async ({ browser }) => {
  test.setTimeout(120_000);
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await logIn(page);
  await open(page, "/news/global", '[data-testid="news-donut"]');
  await page.waitForLoadState("networkidle");
  await recordMark(page);
  // a filter of the page that is open: the answer comes at once
  const chip = page.locator('nav[aria-label="Category"] a:not([aria-current])').first();
  const href = await chip.getAttribute("href");
  await chip.click();
  await page.waitForURL((u) => u.pathname + u.search === href);
  await expect(page.locator('nav[aria-label="Category"] a[aria-current="page"]')).toHaveAttribute("href", href!);
  const took = await page.evaluate(() => performance.now() - (window as unknown as { __mark: { tap: number } }).__mark.tap);
  const { first, frames } = await recorded(page);
  expect(frames, "the recorder ran").toBeGreaterThan(1);
  test.skip(took > 140, `this move took ${Math.round(took)} ms on this machine — not a fast one, nothing to prove`);
  expect(first, "the mark never ran").toBeNull();
  await context.close();
});

test("f) a picker's move (a select, not a link) runs the header's mark and stops it", async ({ browser }) => {
  test.setTimeout(120_000);
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await logIn(page);
  await open(page, "/portfolio", '[data-testid="watchlist"]');
  await page.waitForLoadState("networkidle");
  await slow(1500);
  // the Watchlist's list picker (the test data has two lists)
  await page.locator("main select").first().selectOption({ label: "Big tech (sample)" });
  await expect.poll(() => markRuns(page), { message: "the mark runs while the other list loads", timeout: 10_000, intervals: [50] }).toBe(true);
  await page.waitForURL(/\?list=/, { timeout: 60_000 });
  await expect(page.getByTestId("skeleton")).toHaveCount(0, { timeout: 60_000 });
  await expect.poll(() => markRuns(page), { message: "the mark stops when the page has arrived" }).toBe(false);
  await context.close();
});

test("f) a load that fails: the skeleton gives way to the error message and the header's mark stops", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await logIn(page);
  await open(page, "/markets", "main h1");
  expect(await markRuns(page)).toBe(false);
  // what React does when a block fails while loading: the skeleton stands, then the error message takes its place
  await page.evaluate(() => {
    const s = document.createElement("div");
    s.id = "probe-skeleton";
    s.setAttribute("data-skeleton", "");
    document.body.append(s);
  });
  await expect.poll(() => markRuns(page), { message: "a skeleton starts the mark", intervals: [50] }).toBe(true);
  await page.evaluate(() => {
    const p = document.createElement("p");
    p.textContent = "Something went wrong while loading the data.";
    document.getElementById("probe-skeleton")!.replaceWith(p);
  });
  expect(await markRuns(page), "no skeleton left: the mark is still at once").toBe(false);
  await context.close();
});

test("f) before the script has loaded, and for reduced motion: CSS alone runs the header's mark", async ({ browser }) => {
  test.setTimeout(180_000);
  const signedIn = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const first = await signedIn.newPage();
  await logIn(first);
  const storageState = await signedIn.storageState();
  await signedIn.close();
  const animation = (page: Page, cell: string) => page.locator(`${HEADER_MARK} ${cell}`).first().evaluate((e) => getComputedStyle(e).animationName);

  // no JavaScript at all: the skeletons of the first bytes stay, and the rule `:has([data-skeleton])` runs the mark
  await slow(1200);
  const noScript = await browser.newContext({ viewport: { width: 1440, height: 900 }, javaScriptEnabled: false, storageState });
  const plain = await noScript.newPage();
  await plain.goto("/markets", { waitUntil: "commit" });
  await expect(plain.locator("[data-skeleton]").first()).toBeAttached({ timeout: 30_000 });
  await expect(plain.locator(HEADER_MARK)).not.toHaveClass(/is-thinking/);
  await expect.poll(() => animation(plain, ".ring")).toBe("mi-signal-step");
  await expect(plain.getByRole("heading", { level: 1 }).locator("xpath=..").locator("svg.mi-signal .ring").first()).toHaveCSS("animation-name", "none");
  await noScript.close();

  // reduced motion: nothing travels, the home cell breathes; when the page has arrived nothing moves
  const calm = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce", storageState });
  const page = await calm.newPage();
  await page.goto("/markets", { waitUntil: "commit" });
  await expect(page.locator("[data-skeleton]").first()).toBeAttached({ timeout: 30_000 });
  expect(await animation(page, ".ring:not(.lit)"), "reduced motion: the cells do not travel").toBe("none");
  expect(await animation(page, ".lit"), "reduced motion: the home cell breathes").toBe("mi-signal-breathe");
  await expect(page.getByTestId("skeleton")).toHaveCount(0, { timeout: 60_000 });
  expect(await animation(page, ".lit"), "loaded: still").toBe("none");
  await calm.close();
});
