// SPEC-0016 Phase 3 (Markets pages restyled): AC-1632 (Overview blocks), AC-1641 (Radar), AC-1616 / REQ-1617 (no sideways
// scroll of a page or a table's panel, no number wrapped, every Markets page, both themes, both widths), REQ-1618 (every
// chart series has a text label) and AC-1612 (a Georgian headline is drawn in a Noto Georgian face).
import { expect, test, type Page } from "@playwright/test";
import { TEST_EMAIL, TEST_PASSWORD } from "./fake-supabase";

async function logIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(TEST_EMAIL);
  await page.getByLabel("Password").fill(TEST_PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}

test.describe("Overview blocks (AC-1632)", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("fold, reload, still folded; the numbers are the full pages' numbers", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await logIn(page);
    await page.goto("/markets");
    const georgia = page.locator('[data-ov-block="georgia"]');
    const us = page.locator('[data-ov-block="us"]');
    await expect(georgia.getByTestId("key-figure")).toHaveCount(4, { timeout: 30_000 });
    await expect(us.getByTestId("key-figure")).toHaveCount(4);
    await expect(georgia.locator("[data-ov-body]")).toBeVisible();

    // the numbers equal the full pages'
    const figures = async (block: typeof georgia) =>
      block.getByTestId("key-figure").evaluateAll((els) =>
        els.map((e) => ({ title: e.querySelector("a")?.getAttribute("title") ?? "", value: e.querySelector('[data-testid="key-value"]')?.textContent ?? "" })),
      );
    const onOverview = { us: await figures(us), georgia: await figures(georgia) };
    // a figure the fake has no data for shows its note and no value; the others must agree with the full page
    onOverview.georgia = onOverview.georgia.filter((f) => f.value);
    expect(onOverview.georgia.length).toBeGreaterThanOrEqual(2);
    expect(onOverview.us.length).toBe(4);

    await page.goto("/economy/georgia");
    for (const f of onOverview.georgia) {
      await expect(page.getByTestId("tile").filter({ hasText: f.title }).first(), `Georgia: ${f.title}`).toContainText(f.value, { timeout: 30_000 });
    }
    await page.goto("/economy/united-states");
    // the country template of the owner's order of 2026-12-26: the page's key figures are its first row of cards, each
    // a link with the figure's title and its value — the same four, in the same order, with the same values
    const keyRow = page.locator('main [data-block="key"] [data-testid="tile"]');
    await expect(keyRow.first()).toBeVisible({ timeout: 30_000 });
    const onPage = await keyRow.evaluateAll((els) => els.map((e) => ({ title: e.getAttribute("title") ?? "", value: e.querySelector('[data-testid="tile-value"]')?.textContent ?? "" })));
    expect(onPage).toEqual(onOverview.us);

    // fold Georgia, reload: still folded, and the other block still open
    await page.goto("/markets");
    await georgia.getByRole("button", { name: "Georgia" }).click();
    await expect(georgia.locator("[data-ov-body]")).toBeHidden();
    await expect(page.locator("html")).toHaveAttribute("data-ov-georgia", "closed");
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-ov-georgia", "closed"); // set by the inline script, before any paint
    await expect(georgia.locator("[data-ov-body]")).toBeHidden();
    await expect(us.locator("[data-ov-body]")).toBeVisible();
    await expect(georgia.getByRole("button", { name: "Georgia" })).toHaveAttribute("aria-expanded", "false");
    // "Full page →" stays and opens the full page
    await georgia.getByRole("link", { name: "Full page →" }).click();
    await expect(page).toHaveURL(/\/economy\/georgia$/);
    // open it again
    await page.goto("/markets");
    await georgia.getByRole("button", { name: "Georgia" }).click();
    await expect(georgia.locator("[data-ov-body]")).toBeVisible();
    await page.reload();
    await expect(georgia.locator("[data-ov-body]")).toBeVisible();
  });
});

for (const scheme of ["light", "dark"] as const) {
  test.describe(`Radar (AC-1641), ${scheme}`, () => {
    test.use({ viewport: { width: 1440, height: 900 } });

    test("labels, order, neutral icons, accent tint, no feed", async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await logIn(page);
      await page.goto("/regulatory/radar");
      const inst = page.getByRole("navigation", { name: "Institutions" });
      await expect(inst).toBeVisible({ timeout: 30_000 });

      // "IFIs", as written, whatever the theme's capitals
      const ifis = inst.getByRole("heading", { name: "IFIs", exact: true });
      await expect(ifis).toBeVisible();
      expect(await ifis.evaluate((e) => getComputedStyle(e).textTransform)).toBe("none");

      // no uppercase style on any mixed-case label of the page (headings, summaries, table heads, labels)
      const offenders = await page.evaluate(() => {
        const mixed = /\b[A-Z]{2,}[a-z]+\b|\b[A-Za-z]*[a-z][A-Z]+[A-Za-z]*\b/;
        return [...document.querySelectorAll("h1, h2, h3, summary, th, label, button")]
          .filter((e) => mixed.test(e.textContent ?? "") && getComputedStyle(e).textTransform === "uppercase")
          .map((e) => e.textContent);
      });
      expect(offenders).toEqual([]);

      // two letters for a tile without a real logo (the fake has no network, so no picture loads)
      for (const [short, letters] of [["SRB", "SR"], ["FDIC", "FD"], ["World Bank", "WB"]] as const) {
        const card = inst.getByRole("link", { name: new RegExp(`^${short}`) });
        await expect(card.locator("[data-logo]")).toContainText(letters);
      }

      // IMF, IADI, EBRD: last, inside More, each marked "no feed"
      const more = inst.locator("details[data-more]");
      await expect(more.locator("summary")).toContainText("More: ADB, EIB, AIIB, IMF, IADI, EBRD");
      const order = await more.locator("ul > li").evaluateAll((els) => els.map((e) => e.textContent ?? ""));
      expect(order.length).toBe(6);
      const tail = order.slice(-3);
      expect(tail[0]).toContain("IMF");
      expect(tail[1]).toContain("IADI");
      expect(tail[2]).toContain("EBRD");
      for (const t of tail) expect(t).toContain("no feed");
      for (const t of order.slice(0, 3)) expect(t).not.toContain("no feed");
      // and nowhere else on the page
      await expect(inst.locator("[data-no-feed]")).toHaveCount(3);
      await expect(inst.locator("details[data-more] [data-no-feed]")).toHaveCount(3);

      // themes: neutral icons (the text colour), no sparkle, the active pill is the accent tint
      const themes = page.getByRole("navigation", { name: "Themes" });
      const strokes = await themes.locator("svg").evaluateAll((els) => els.map((e) => getComputedStyle(e).stroke));
      expect(strokes.length).toBeGreaterThanOrEqual(8);
      const pillColour = await themes.getByRole("link", { name: /^Monetary policy/ }).evaluate((e) => getComputedStyle(e).color);
      for (const s of strokes) expect(s, "icon in the text colour").toBe(pillColour);
      expect(new Set(strokes).size).toBe(1);
      await themes.getByRole("link", { name: /^AI/ }).click();
      await expect(page).toHaveURL(/t=ai$/);
      const active = themes.getByRole("link", { name: /^AI/ });
      const tint = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--tint").trim());
      const bg = await active.evaluate((e) => getComputedStyle(e).backgroundColor);
      const probe = await page.evaluate((c) => {
        const d = document.createElement("div");
        d.style.background = c;
        document.body.append(d);
        const v = getComputedStyle(d).backgroundColor;
        d.remove();
        return v;
      }, tint);
      expect(bg).toBe(probe);
      // a card's tag: the same neutral icon, no colour of its own
      const tag = page.locator('[data-theme-tag="AI"]').first();
      const tagStroke = await tag.locator("svg").evaluate((e) => getComputedStyle(e).stroke);
      expect(tagStroke).toBe(await tag.evaluate((e) => getComputedStyle(e).color));
    });
  });
}

test.describe("Charts carry a text label per series (REQ-1618)", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("donuts name every slice; line charts name every line", async ({ page }) => {
    await logIn(page);
    for (const url of ["/news/global", "/news/investing", "/news/georgia", "/news/ai"]) {
      await page.goto(url);
      const donut = page.getByTestId("news-donut").filter({ visible: true });
      await expect(donut).toBeVisible({ timeout: 30_000 });
      const slices = await donut.locator("circle title").evaluateAll((els) => els.map((e) => (e.textContent ?? "").split(":")[0]));
      expect(slices.length, `${url}: slices`).toBeGreaterThan(0);
      expect(slices.length, `${url}: at most 5 coloured slices plus Other`).toBeLessThanOrEqual(6);
      const legend = await donut.locator("figcaption li").evaluateAll((els) => els.map((e) => e.textContent ?? ""));
      expect(legend.length).toBe(slices.length);
      for (const name of slices) expect(legend.some((l) => l.startsWith(name)), `${url}: ${name} in the legend`).toBe(true);
    }
    await page.goto("/economy/georgia");
    const pension = page.getByTestId("pension-chart");
    await expect(pension).toBeVisible({ timeout: 30_000 });
    for (const name of ["Conservative", "Balanced", "Dynamic"]) await expect(pension).toContainText(name);
  });
});

const PAGES = [
  "/", // the home page, Today (REQ-1631): the Overview's figures in five columns
  "/markets",
  "/economy/united-states",
  "/economy/georgia",
  "/news/global",
  "/regulatory/radar",
  "/markets/digest",
  "/series/DGS10",
  "/company/MSFT",
];

for (const width of [375, 1440]) {
  for (const scheme of ["light", "dark"] as const) {
    test(`Markets pages: no sideways scroll, no table past its panel, no wrapped number at ${width} px, ${scheme}`, async ({ browser }) => {
      test.setTimeout(240_000);
      const context = await browser.newContext({ viewport: { width, height: width === 375 ? 812 : 900 } });
      await context.addInitScript((t) => localStorage.setItem("theme", t), scheme);
      const page = await context.newPage();
      await logIn(page);
      const problems: string[] = [];
      for (const path of PAGES) {
        await page.goto(path, { waitUntil: "load" });
        await page.waitForLoadState("networkidle");
        await expect(page.locator("html")).toHaveAttribute("data-theme", scheme);
        const found = await page.evaluate(() => {
          const out: string[] = [];
          const over = document.documentElement.scrollWidth - document.documentElement.clientWidth;
          if (over > 1) out.push(`page +${over}px`);
          for (const t of document.querySelectorAll("table")) {
            const panel = t.closest('[data-slot="card"], details, section') ?? t.parentElement!;
            const p = panel.getBoundingClientRect();
            const r = t.getBoundingClientRect();
            if (r.right > p.right + 1 || r.left < p.left - 1) out.push(`a table leaves its panel (${Math.round(r.right - p.right)}px)`);
            for (const cell of t.querySelectorAll("td, th")) {
              const text = (cell.textContent ?? "").trim();
              if (!/^[+\-−$₾]?[\d,.]+[%KMB]?$/.test(text)) continue;
              const lh = parseFloat(getComputedStyle(cell).lineHeight) || parseFloat(getComputedStyle(cell).fontSize) * 1.3;
              const pad = parseFloat(getComputedStyle(cell).paddingTop) + parseFloat(getComputedStyle(cell).paddingBottom);
              if (cell.getBoundingClientRect().height - pad > lh * 1.6) out.push(`number wraps: ${text}`);
            }
          }
          for (const v of document.querySelectorAll('[data-testid="key-value"], [data-testid="tile-value"]')) {
            const el = v as HTMLElement;
            const lh = parseFloat(getComputedStyle(el).lineHeight) || parseFloat(getComputedStyle(el).fontSize) * 1.3;
            if (el.getBoundingClientRect().height > lh * 1.6) out.push(`number wraps: ${el.textContent}`);
          }
          return out;
        });
        for (const f of found) problems.push(`${path}: ${f}`);
      }
      await context.close();
      expect(problems).toEqual([]);
    });
  }
}

test.describe("Georgian text (AC-1612)", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  for (const scheme of ["light", "dark"] as const) {
    test(`a Georgian headline is drawn in a Noto Georgian face, ${scheme}`, async ({ page, context }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await logIn(page);
      await page.goto("/news/georgia");
      const headline = page.locator("a", { hasText: /[Ⴀ-ჿ]/ }).first();
      await expect(headline).toBeVisible({ timeout: 30_000 });
      // the face the browser really used for those glyphs, not the declared family
      const cdp = await context.newCDPSession(page);
      await cdp.send("DOM.enable");
      await cdp.send("CSS.enable");
      const { root } = await cdp.send("DOM.getDocument", { depth: 0 });
      await headline.evaluate((e) => e.setAttribute("data-georgian-probe", ""));
      const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector: "[data-georgian-probe]" });
      const { fonts } = await cdp.send("CSS.getPlatformFontsForNode", { nodeId });
      const used = fonts.filter((f) => f.glyphCount > 0).map((f) => f.familyName);
      expect(used.join(" | ")).toMatch(/Noto (Sans|Serif) Georgian/i);
    });
  }
});
