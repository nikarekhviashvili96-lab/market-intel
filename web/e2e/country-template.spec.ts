// The country template of the owner's order of 2026-12-26 ("New design for the whole site", COUNTRY PAGES and PHONE;
// SPEC-0018 REQ-1801, AC-1802 as reopened), measured on the page:
//   "Row 1: four key figures side by side" — one row at 1440 px, "key figures two by two" at 375 px, equal cards;
//   "Row 2: the main chart two thirds, exchange rates in one card one third";
//   "Georgia: the Pension Fund's figures one third and its unit-price chart two thirds";
//   "Economy figures and exchange rates are neutral grey with their sign" — no up or down colour anywhere on the page;
//   "A figure appears once on a page";  "no sideways scroll of the page, targets at least 44 px".
// With LOOK_SHOTS=1 it also writes the pictures of docs/screens/new-look-2 (test data only), each page at 1440 and
// 375 px, light and dark.
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { leave, open } from "./economy-record";
import { FAKE_URL, TEST_EMAIL, TEST_PASSWORD } from "./fake-supabase";

const SHOTS = path.resolve(__dirname, "../../docs/screens/new-look-2");
const post = (p: string) => fetch(`${FAKE_URL}${p}`, { method: "POST" });

async function logIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(TEST_EMAIL);
  await page.getByLabel("Password").fill(TEST_PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}

/** `key`: how many key figures the owner has. `rates`: the titles of the exchange-rate card's rows, or null without
 *  one (SPEC-0018 §9a: the next cards of the country's data then stand beside the main chart). */
const THREE_BESIDE = ["Exchange rates", "Inflation and interest rates"];
const PAGES: { name: string; path: string; key: number; main: string; rates: string[] | null; digits?: number; beside: string[] }[] = [
  // SPEC-0024 (PLAN-0015 T2): one exchange rate each, with the rest of the data under it; the yen has two decimals
  { name: "euro-area", path: "/economy/euro-area", key: 4, main: "Inflation and the interest rate", rates: ["USD per EUR"], beside: THREE_BESIDE },
  { name: "united-kingdom", path: "/economy/united-kingdom", key: 4, main: "Inflation and the interest rate", rates: ["USD per GBP"], beside: THREE_BESIDE },
  { name: "japan", path: "/economy/japan", key: 4, main: "Inflation and the interest rate", rates: ["JPY per USD"], digits: 2, beside: THREE_BESIDE },
  { name: "georgia", path: "/economy/georgia", key: 4, main: "Inflation and the policy rate", rates: ["GEL per USD", "GEL per EUR", "GEL per GBP"], beside: ["Exchange rates"] },
  { name: "united-states", path: "/economy/united-states", key: 4, main: "Inflation and the Fed funds rate", rates: null, beside: ["Payrolls and unemployment"] },
  { name: "kazakhstan", path: "/economy/kazakhstan", key: 3, main: "Inflation, history", rates: null, beside: ["World Bank", "IMF forecasts"] },
];

test.beforeEach(async () => {
  await post("/__fake/today?role=owner&quiet=1");
  await post("/__fake/economy?late=0&us=1&emerging=1&three=1&quiet=1");
});
test.afterEach(leave);

const box = (page: Page, selector: string) =>
  page.locator(selector).evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { left: Math.round(r.left), top: Math.round(r.top), width: Math.round(r.width), height: Math.round(r.height) }; }));

for (const [width, height] of [[1440, 900], [375, 812]] as const) {
  test(`the country template at ${width} px: the rows, no up or down colour, each figure once, no sideways scroll`, async ({ browser }) => {
    test.setTimeout(300_000);
    const phone = width < 640;
    const context = await browser.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone });
    const page = await context.newPage();
    await logIn(page);
    for (const p of PAGES) {
      const where = `${p.name}, ${width} px`;
      await open(page, p.path);

      // row 1: the key figures, equal cards — side by side on a computer, two by two on a phone
      const key = await box(page, 'main [data-block="key"] [data-testid="tile"]');
      expect(key.length, `${where}: key figures`).toBe(p.key);
      expect(Math.max(...key.map((k) => k.width)) - Math.min(...key.map((k) => k.width)), `${where}: the key cards are equal — ${JSON.stringify(key)}`).toBeLessThanOrEqual(1);
      const rows = [...new Set(key.map((k) => k.top))];
      const columns = [...new Set(key.map((k) => k.left))];
      if (phone) {
        expect(columns.length, `${where}: two by two`).toBe(2);
        expect(rows.length, `${where}: two by two`).toBe(Math.ceil(p.key / 2));
      } else {
        expect(rows.length, `${where}: side by side`).toBe(1);
        expect(columns.length, `${where}: side by side`).toBe(p.key);
      }

      // row 2: the main chart two thirds, the card beside it one third; one column on a phone, the chart first
      const [main] = await box(page, 'main [data-row="main"] [data-testid="main-chart"]');
      const [beside] = await box(page, 'main [data-row="main"] [data-testid="beside-main"]');
      await expect(page.locator('main [data-testid="main-chart"] section[aria-label]'), where).toHaveAttribute("aria-label", p.main);
      expect(await page.locator('main [data-testid="beside-main"] section[aria-label]').evaluateAll((els) => els.map((e) => e.getAttribute("aria-label"))), `${where}: beside the main chart`).toEqual(p.beside);
      if (phone) {
        expect(main.left, `${where}: one column`).toBe(beside.left);
        expect(main.width, `${where}: one column`).toBe(beside.width);
        expect(beside.top, `${where}: the chart first`).toBeGreaterThanOrEqual(main.top + main.height);
      } else {
        expect(main.top, `${where}: one row`).toBe(beside.top);
        expect(beside.left, `${where}: the chart at the left`).toBeGreaterThan(main.left + main.width);
        // two thirds and one third of the row, with the 16 px between cards: 2a + 16 against a
        expect(Math.abs(main.width - (2 * beside.width + 16)), `${where}: two thirds / one third — ${main.width} and ${beside.width}`).toBeLessThanOrEqual(2);
      }
      if (p.rates) {
        const card = page.getByRole("main").getByRole("region", { name: "Exchange rates" });
        expect(await card.locator('[data-testid="tile"]').evaluateAll((els) => els.map((e) => e.getAttribute("title"))), `${where}: the exchange rates in one card`).toEqual(p.rates);
        // (the sample data stores no euro rate: that row says so, as the old tile did)
        const values = await card.locator('[data-testid="tile-value"]').allTextContents();
        expect(values.length, `${where}: the stored rates`).toBeGreaterThanOrEqual(Math.min(2, p.rates.length));
        // four decimals, or the entry's own number of them
        for (const value of values) expect(value, `${where}: ${p.digits ?? 4} decimals`).toMatch(new RegExp(`^\\d+\\.\\d{${p.digits ?? 4}}$`));
      } else {
        await expect(page.getByRole("main").getByRole("region", { name: "Exchange rates" }), `${where}: no exchange-rate card`).toHaveCount(0);
      }

      // a group's figures one third beside its chart two thirds (the Pension Fund on the first page)
      const figures = await box(page, 'main [data-row="group"] [data-testid="group-figures"]');
      const chart = await box(page, 'main [data-row="group"] [data-testid="group-chart"]');
      if (p.name === "georgia") {
        expect(figures.length, `${where}: a group row`).toBe(1);
        await expect(page.locator('main [data-testid="group-figures"] section[aria-label]'), where).toHaveAttribute("aria-label", "Pension Fund of Georgia");
        await expect(page.locator('main [data-testid="group-chart"] section[aria-label]'), where).toHaveAttribute("aria-label", "The three pension portfolios");
      }
      for (const [i, f] of figures.entries()) {
        if (phone) expect(chart[i].top, `${where}: one column, the figures first`).toBeGreaterThanOrEqual(f.top + f.height);
        else expect(Math.abs(chart[i].width - (2 * f.width + 16)), `${where}: one third / two thirds — ${f.width} and ${chart[i].width}`).toBeLessThanOrEqual(2);
      }

      // "A figure appears once on a page": no series' figure of one period is drawn twice
      const drawn = await page.locator('main [data-testid="tile"]').evaluateAll((els) => els.map((e) => `${e.getAttribute("href")} ${e.querySelector('[data-testid="tile-date"]')?.textContent ?? ""}`));
      expect(drawn.length, `${where}: figures on the page`).toBeGreaterThanOrEqual(p.key);
      expect(drawn.filter((d, i) => drawn.indexOf(d) !== i), `${where}: figures drawn twice`).toEqual([]);

      for (const theme of ["light", "dark"] as const) {
        await page.evaluate((t) => {
          document.documentElement.dataset.theme = t;
        }, theme);
        await page.waitForTimeout(500); // the colours move over a moment

        // no up or down colour on any figure: text, fill, line or dot; a change that moved still carries its sign
        const coloured = await page.locator("main").evaluate((main) => {
          const probe = document.createElement("span");
          main.append(probe);
          const tokens = ["--up", "--down", "--down-text", "--up-fill", "--down-fill"].map((name) => {
            probe.style.color = `var(${name})`;
            return getComputedStyle(probe).color;
          });
          probe.remove();
          const out: string[] = [];
          // every figure but a pension portfolio's return ("green and red only for prices of things one can own"):
          // those three are checked below, by name
          for (const tile of main.querySelectorAll('[data-testid="tile"]')) {
            if (/^(Conservative|Balanced|Dynamic) portfolio, YTD$/.test(tile.getAttribute("title") ?? "")) continue;
            for (const el of [tile, ...tile.querySelectorAll("*")]) {
              const s = getComputedStyle(el);
              for (const [what, colour] of [["text", s.color], ["fill", s.backgroundColor], ["line", s.stroke], ["shape", s.fill]] as const) {
                if (tokens.includes(colour)) out.push(`${tile.getAttribute("title")}: ${what} ${colour} on <${el.tagName.toLowerCase()}> "${(el.textContent ?? "").trim().slice(0, 20)}"`);
              }
            }
          }
          return out;
        });
        expect(coloured, `${where}, ${theme}: an up or down colour on an economy figure`).toEqual([]);
        // the three portfolios' returns, and only they: a change that rose is green, one that fell red, each with its
        // arrow and its sign; the fund's net assets and its participants are neutral like the rest
        const owned = await page.locator('main [data-testid="tile"][data-tone="owned"]').evaluateAll((tiles) => {
          const probe = document.createElement("span");
          document.body.append(probe);
          const token = (name: string) => {
            probe.style.color = `var(${name})`;
            return getComputedStyle(probe).color;
          };
          const [up, down] = [token("--up"), token("--down-text")];
          probe.remove();
          return tiles.map((tile) => ({
            title: tile.getAttribute("title"),
            faults: [...tile.querySelectorAll('[data-testid="economy-change"]')].flatMap((c) => {
              const sign = c.getAttribute("data-sign");
              const colour = getComputedStyle(c.querySelector(".tabular-nums")!).color;
              const text = c.textContent ?? "";
              if (sign === "1") return colour === up && text.includes("▲") && text.includes("+") ? [] : [`rose: ${text} in ${colour}`];
              if (sign === "-1") return colour === down && text.includes("▼") && text.includes("\u2212") ? [] : [`fell: ${text} in ${colour}`];
              return colour === up || colour === down ? [`unchanged: ${text} in ${colour}`] : [];
            }),
            changes: tile.querySelectorAll('[data-testid="economy-change"]:not([data-sign="0"])').length,
          }));
        });
        expect(owned.map((o) => o.title), `${where}, ${theme}: the figures in green and red`).toEqual(p.name === "georgia" ? ["Conservative portfolio, YTD", "Balanced portfolio, YTD", "Dynamic portfolio, YTD"] : []);
        expect(owned.flatMap((o) => o.faults), `${where}, ${theme}: a portfolio's change in the wrong colour, or without its arrow and sign`).toEqual([]);
        for (const o of owned) expect(o.changes, `${where}, ${theme}: ${o.title} has changes that moved`).toBeGreaterThan(0);
        // the labels under a chart's time axis do not run into each other (review C4: eight month labels on a phone)
        const crowded = await page.locator("main .recharts-xAxis").evaluateAll((axes) =>
          axes.flatMap((axis) => {
            const boxes = [...axis.querySelectorAll(".recharts-cartesian-axis-tick text")].map((t) => ({ text: t.textContent ?? "", r: t.getBoundingClientRect() })).filter((b) => b.r.width > 0).sort((a, b) => a.r.left - b.r.left);
            return boxes.flatMap((b, i) => (i > 0 && b.r.left < boxes[i - 1].r.right ? [`"${boxes[i - 1].text}" and "${b.text}"`] : []));
          }),
        );
        expect(crowded, `${where}, ${theme}: time-axis labels over each other`).toEqual([]);
        await expect(page.locator('main [data-testid="spark-dot"]'), `${where}, ${theme}: no coloured dot on a 1-year line`).toHaveCount(0);
        const unsigned = await page.locator('main [data-testid="economy-change"]').evaluateAll((els) =>
          els.filter((e) => e.getAttribute("data-sign") !== "0" && !/[+\u2212]/.test(e.textContent ?? "")).map((e) => e.textContent),
        );
        expect(unsigned, `${where}, ${theme}: a change that moved without its sign`).toEqual([]);

        const sideways = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(sideways, `${where}, ${theme}: sideways scroll`).toBeLessThanOrEqual(0);
        // nothing a card holds passes the card's edges
        const out = await page.locator("main section[aria-label], main [data-testid='tile']").evaluateAll((cards) => {
          const faults: string[] = [];
          for (const card of cards) {
            const b = card.getBoundingClientRect();
            for (const el of card.querySelectorAll("h2, p, span, a")) {
              const r = el.getBoundingClientRect();
              if (r.width === 0 || r.height === 0 || el.closest("svg, .recharts-wrapper, .sr-only")) continue;
              if (r.right > b.right + 0.5 || r.left < b.left - 0.5) faults.push(`${card.getAttribute("aria-label") ?? card.getAttribute("title")}: "${(el.textContent ?? "").trim().slice(0, 30)}" passes the card's side`);
            }
          }
          return faults;
        });
        expect(out, `${where}, ${theme}: text outside its card`).toEqual([]);

        // LOOK_ONLY=a,b: only those pages' pictures are written again
        if (process.env.LOOK_SHOTS && (!process.env.LOOK_ONLY || process.env.LOOK_ONLY.split(",").includes(p.name))) {
          await page.waitForTimeout(1500); // the charts' lines have finished drawing themselves
          await page.screenshot({ path: `${SHOTS}/${p.name}-${width}-${theme}.png`, fullPage: true });
        }
      }

      // "targets at least 44 px": every link and button of the page, a headline's text link in the news list excepted
      // (its row is the target's room, as on the News pages)
      if (phone) {
        const small = await page.locator("main a, main button").evaluateAll((els) =>
          els
            .filter((e) => e.getClientRects().length > 0 && !e.closest("li")?.querySelector("time"))
            .map((e) => ({ name: (e.textContent ?? "").trim().slice(0, 30), height: Math.round(e.getBoundingClientRect().height) }))
            .filter((t) => t.height < 44),
        );
        expect(small, `${where}: targets under 44 px`).toEqual([]);
      }
    }
    await context.close();
  });
}

// The countries' row and, under it, a group's own ("Emerging Markets keeps its second row", 2026-12-26). At the title's right
// until 2026-12-28; since the title stands on a photo and "Never a photo or a flag behind figures, tables, charts or text"
// (the owner's order of that day, D-742) the row stands under the band at every width.
test("the countries stand in one row under the title's photo band; a group's own row stands under it", async ({ browser }) => {
  test.setTimeout(180_000);
  for (const [width, height] of [[1440, 900], [375, 812]] as const) {
    const context = await browser.newContext({ viewport: { width, height }, isMobile: width < 640, hasTouch: width < 640 });
    const page = await context.newPage();
    await logIn(page);
    for (const address of ["/economy/georgia", "/economy/kazakhstan", "/economy/japan"]) {
      const where = `${address}, ${width} px`;
      await open(page, address);
      const row = page.getByRole("main").getByRole("navigation", { name: "Economy", exact: true });
      await expect(row, where).toBeVisible();
      expect(await row.getByRole("link").allTextContents(), `${where}: a country without a page is not shown`).toEqual(["Georgia", "United States", "Euro area", "United Kingdom", "Japan", "Emerging Markets"]);
      await expect(page.getByRole("main").locator("header p"), `${where}: no description under the title`).toHaveCount(0);
      const title = (await page.getByRole("main").getByRole("heading", { level: 1 }).boundingBox())!;
      const tabs = (await row.boundingBox())!;
      const band = (await page.getByTestId("country-band").boundingBox())!;
      expect(title.y + title.height, `${where}: the title stands on the band`).toBeLessThanOrEqual(band.y + band.height);
      expect(tabs.y, `${where}: the row stands under the band`).toBeGreaterThanOrEqual(band.y + band.height);
      expect(tabs.y - band.y - band.height, `${where}: right under it`).toBeLessThanOrEqual(16);
      expect(tabs.height, `${where}: one row`).toBeLessThanOrEqual(52);
      if (width < 640) {
        for (const link of await row.getByRole("link").all()) expect((await link.boundingBox())!.height, `${where}: a 44 px target`).toBeGreaterThanOrEqual(44);
      }
      const second = page.getByRole("main").getByRole("navigation", { name: "Emerging Markets", exact: true });
      if (address.endsWith("kazakhstan")) {
        await expect(second, where).toBeVisible();
        expect((await second.boundingBox())!.y, `${where}: the second row stands under the first`).toBeGreaterThanOrEqual(tabs.y + tabs.height - 1);
      } else await expect(second, where).toHaveCount(0);
      const sideways = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(sideways, `${where}: sideways scroll`).toBeLessThanOrEqual(0);
    }
    await context.close();
  }
});
