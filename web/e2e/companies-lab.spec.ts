// The valuation lab in the browser (D-772 to D-774), on the INVENTED company ZZFORG. The calculation is answered here with what the real rules
// and the real engine said (tests/fixtures/valuation-lab-sample.json, made by tests/valuation_lab_sample.py: growth of Base typed as 12%), in
// the form of the site's own answer. No real database, no outside address.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import path from "node:path";
import { forPage } from "../lib/companies/valuation-service";
import { FAKE_URL } from "./fake-supabase";
import { logIn } from "./session";
import { sampleAnswer } from "./valuation-sample";

type Sent = { mine: object; lab?: string[] };
type Bar = { id: string; low: { text: string } | null; middle: object | null; high: object | null; reason: string | null };
type Sample = { answer: object; lab: { views: { football_field: Bar[] } } };
const SAMPLE = JSON.parse(readFileSync(path.resolve(__dirname, "../tests/fixtures/valuation-lab-sample.json"), "utf8")) as { whole: Sample };
const BARS = JSON.parse(readFileSync(path.resolve(__dirname, "../tests/fixtures/valuation-lab-bars-sample.json"), "utf8")) as { whole: Sample };
const TYPED = "?growth_base=12"; // the sample's own question

type Service = { asked: Sent[]; wait: number; down: boolean; change: (one: Sample) => void; instead: object | null };
async function service(page: Page): Promise<Service> {
  const it: Service = { asked: [], wait: 0, down: false, change: () => {}, instead: null };
  await page.route("**/api/companies/valuation", async (route) => {
    it.asked.push(route.request().postDataJSON() as Sent);
    if (it.wait) await new Promise((done) => setTimeout(done, it.wait));
    if (it.down) return route.fulfill({ status: 502, json: { error: "the calculation did not answer" } }).catch(() => {});
    const whole = structuredClone(SAMPLE.whole);
    it.change(whole);
    return route.fulfill({ json: it.instead ?? forPage(whole) }).catch(() => {});
  });
  return it;
}
const lab = (page: Page) => page.getByTestId("lab");
const ready = (page: Page) => expect(lab(page)).toHaveAttribute("data-phase", "ready");
const strip = (page: Page, id: string) => page.getByTestId("lab-strip").locator(`[data-strip=${id}] dd`);
const tab = (page: Page, name: string) => page.getByRole("tab", { name });
async function generate(page: Page, search = TYPED) {
  await page.goto(`/companies/ZZFORG/valuation${search}`);
  await page.getByTestId("lab-start").click();
  await ready(page);
}

/** Both looks: no sideways scroll of the page, nothing too small to touch on a phone, and the accessibility scan. */
async function look(page: Page, name: string, phone: boolean) {
  for (const theme of ["light", "dark"]) {
    await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme);
    // the colours of the buttons change over a moment: read them when they have arrived
    await page.evaluate(() => Promise.allSettled(document.getAnimations().map((one) => one.finished)));
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${name}, ${theme}: sideways`).toBeLessThanOrEqual(0);
    const small = await page.evaluate(() => [...document.querySelectorAll("main button, main input:not([type=radio], [type=checkbox]), main summary, main label:has(input), main a")].flatMap((el) => {
      const box = el.getBoundingClientRect();
      return el.checkVisibility() && (box.height < 43.5 || box.width < 43.5) ? [`${el.tagName} ${el.textContent?.slice(0, 30)} ${Math.round(box.width)}x${Math.round(box.height)}`] : [];
    }));
    if (phone) expect(small, `${name}, ${theme}: small`).toEqual([]);
    const axe = await new AxeBuilder({ page }).include("main").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => `${n.target.join(" ")} ${n.any[0]?.message ?? ""}`).join(" | ")}`), `${name}, ${theme}`).toEqual([]);
  }
  await page.evaluate(() => { document.documentElement.dataset.theme = "light"; });
}

test.beforeEach(async ({ page }) => {
  await fetch(`${FAKE_URL}/__fake/today?role=owner&quiet=1`, { method: "POST" });
  await fetch(`${FAKE_URL}/__fake/compare`, { method: "POST" });
  await page.route("**/_next/image?*", (route) => route.abort());
  await logIn(page);
});
test.afterEach(() => fetch(`${FAKE_URL}/__fake/today?role=owner&quiet=1`, { method: "POST" }));
test.afterAll(async () => {
  await fetch(`${FAKE_URL}/__fake/reset`, { method: "POST" });
});

// the tabs are buttons (D-792). The other tests are an iPhone, which has no mouse: this one is a desktop
test.describe("the tabs under a mouse", () => {
  test.use({ viewport: { width: 1440, height: 900 }, isMobile: false, hasTouch: false });
  test("a tab changes its ground under the mouse, and Monte Carlo, which comes later, does not", async ({ page }) => {
    await service(page);
    await generate(page);
    const ground = (name: string) => tab(page, name).evaluate((el) => getComputedStyle(el).backgroundColor);
    for (const [name, changes] of [["WACC", true], ["Monte Carlo", false]] as const) {
      await page.getByTestId("lab-strip").hover();
      const before = await ground(name);
      await tab(page, name).hover();
      if (changes) expect(await ground(name), name).not.toBe(before);
      else expect(await ground(name), name).toBe(before);
    }
  });
});

test("on a phone every tab is at least 44 px high, and an arrow shows that more follow", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await service(page);
  await generate(page);
  for (const one of await page.getByTestId("lab-tabs").getByRole("tab").all()) expect((await one.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await expect(page.getByTestId("lab-tabs").locator("[data-pill-arrow=right]")).toBeVisible();
  // a tab chosen by key is moved into view
  await tab(page, "Summary").focus();
  await page.keyboard.press("End");
  await expect(tab(page, "Money flow")).toHaveAttribute("aria-selected", "true");
  await expect(tab(page, "Money flow")).toBeInViewport({ ratio: 0.9 });
});

test("a grey method says one short sentence under its name, and the whole reason after one press (D-791)", async ({ page }) => {
  const its = await service(page);
  const years = [2025, 2024].map((year) => `a stored share count within 120 days of 31 December ${year} (fiscal year ${year})`).join("; ");
  its.change = (one) => {
    for (const bar of one.lab.views.football_field) if (bar.id === "own_multiples") Object.assign(bar, { low: null, middle: null, high: null, reason: `EV/EBITDA: fewer than three fiscal years have it. Missing: ${years}.` });
  };
  await generate(page);
  await tab(page, "Multiples").click();
  const one = page.getByTestId("lab-no-multiples").getByRole("listitem").filter({ hasText: "No share count is stored for these years." });
  await expect(one).toHaveCount(1);
  await expect(one.getByText(/fiscal year 2024/)).toBeHidden();
  await one.locator("summary").filter({ hasText: "Why" }).click(); // the whole line is the press
  await expect(one.getByText(/fiscal year 2024/)).toBeVisible();
});

for (const width of [375, 1440]) {
  const phone = width === 375;
  test.describe(`${width} px`, () => {
    test.use({ viewport: { width, height: phone ? 812 : 900 } });

    test(`the lab at ${width} px: nothing before Generate, then the strip, the rail and every view`, async ({ page }) => {
      test.setTimeout(150_000);
      const its = await service(page);
      await page.goto(`/companies/ZZFORG/valuation${TYPED}`);
      await expect(page.getByTestId("lab-generate")).toBeVisible();
      await page.waitForTimeout(500);
      expect(its.asked, "opening the page calculates nothing").toEqual([]);
      await expect(page.getByRole("radio", { name: /Deep analysis/ })).toBeDisabled();
      await look(page, "generate", phone);
      await page.getByTestId("lab-start").click();
      await ready(page);
      expect(its.asked).toHaveLength(1);
      expect(its.asked[0]).toMatchObject({ mine: { base: { growth: "12" } }, lab: ["views", "one_at_a_time", "growth_by_margin"] });
      await expect(strip(page, "value")).toHaveText("$227.07");
      await expect(strip(page, "price")).toHaveText("$195.20");
      await expect(strip(page, phone ? "implied-small" : "implied")).toHaveText("8.8% growth a year");
      await expect(strip(page, phone ? "terminal-small" : "terminal")).toHaveText("62.8% of the value");
      // the small field: only the bars with figures, and no switch
      const small = page.getByTestId("lab-field-small");
      await expect(small.locator("[data-bar]")).toHaveCount(3);
      await expect(small.getByRole("checkbox")).toHaveCount(0);
      // no figure beside a bar touches the price line, wherever the line stands: it is put through each figure in turn, and the figure steps aside
      if (!phone) {
        const near = () => small.evaluate((el) => [...el.querySelectorAll("[data-beside]")].filter((one) => {
          const box = one.getBoundingClientRect(), line = one.parentElement!.parentElement!.querySelector("[data-price-line]")!.getBoundingClientRect();
          return line.right > box.left - 7.5 && line.left < box.right + 7.5;
        }).map((one) => one.textContent));
        await expect(small.locator("[data-beside]")).toHaveCount(5); // two ends of two bars, and one beside the point of economic profit
        expect(await near()).toEqual([]);
        for (const part of [0, 0.5, 1]) {
          for (let which = 0; which < 5; which += 1) {
            await small.evaluate((el, [which, part]) => {
              for (const one of el.querySelectorAll<HTMLElement>("[data-beside]")) one.style.marginLeft = one.style.marginRight = "";
              const one = [...el.querySelectorAll("[data-beside]")][which], plot = one.parentElement!.parentElement!;
              const box = one.getBoundingClientRect(), frame = plot.getBoundingClientRect();
              const to = `${box.left + box.width * part - frame.left}px`;
              for (const line of el.querySelectorAll<HTMLElement>("[data-price-line]")) {
                line.dataset.was ??= line.style.left;
                line.style.left = to;
              }
              const card = el.closest("section") as HTMLElement; // a change of width has every figure measured again
              card.style.paddingRight = `${24 + which + part}px`;
            }, [which, part]);
            await expect.poll(near).toEqual([]);
          }
        }
        await small.evaluate((el) => { // and back as it was
          for (const line of el.querySelectorAll<HTMLElement>("[data-price-line]")) line.style.left = line.dataset.was!;
          (el.closest("section") as HTMLElement).style.paddingRight = "";
        });
        await expect.poll(near).toEqual([]);
      }
      await look(page, "summary", phone);
      // it stays in view while the page scrolls
      await page.evaluate(() => window.scrollTo(0, 900));
      await expect(page.getByTestId("lab-strip")).toBeInViewport();

      await tab(page, "Scenarios").click();
      const field = page.getByTestId("lab-field");
      await expect(field.locator("[data-bar]")).toHaveCount(10);
      await expect(field.locator("[data-shape], [data-point]")).toHaveCount(3);
      const peers = field.locator("[data-bar=peers_ev_to_ebitda]");
      const why = SAMPLE.whole.lab.views.football_field.find((bar) => bar.id === "peers_ev_to_ebitda")?.reason;
      expect(why, "the engine gives a reason").toBeTruthy();
      await expect(peers.locator("[data-reason]")).toHaveText(why!);
      await expect(peers.locator("[data-shape], [data-point], [data-price-line]")).toHaveCount(0);
      await expect(peers.getByRole("checkbox")).toBeDisabled();
      await field.getByRole("checkbox", { name: "Show Economic profit" }).uncheck();
      await expect(field.locator("[data-shape], [data-point]")).toHaveCount(2);
      await field.getByRole("button", { name: /DCF, WACC and growth for ever/ }).click();
      await expect(page.getByTestId("lab-bar-working")).toContainText("Not independent of the DCF");
      await expect(page.getByTestId("lab-scenarios").locator("[data-assumption=growth]")).toContainText("changed by me; suggested 8.2%");
      await look(page, "scenarios", phone);

      await tab(page, "WACC").click();
      await page.getByRole("button", { name: /^Cost of equity: 8.48%/ }).click();
      await expect(page.getByTestId("lab-working-figures")).toHaveText("4.31% + 0.9017 \u00d7 4.62% = 8.48%");
      await page.keyboard.press("Escape");
      await expect(page.getByRole("button", { name: /^Cost of equity: 8.48%/ })).toBeFocused();
      await look(page, "wacc", phone);

      await tab(page, "DCF").click();
      await page.getByRole("button", { name: /^Discount factor, year 1:/ }).click();
      await expect(page.getByTestId("lab-working-figures")).toHaveText("1 \u00f7 (1 + 8.27%) ^ 0.5 = 0.961067");
      await page.keyboard.press("Escape");
      await look(page, "dcf", phone);

      await tab(page, "Sensitivity").click();
      await expect(page.getByTestId("lab-one-at-a-time").locator("[data-moved]")).toHaveCount(5);
      await expect(page.getByTestId("lab-growth-by-margin").locator("[data-cell]")).toHaveCount(25);
      await expect(page.getByTestId("valuation-sensitivity").locator("[data-cell]")).toHaveCount(25);
      await look(page, "sensitivity", phone);

      await tab(page, "Forecast").click();
      await expect(page.getByTestId("lab-years").locator("[data-line=revenue] td")).toHaveCount(15);
      await look(page, "forecast", phone);

      await tab(page, "Monte Carlo").click();
      await expect(page.getByTestId("lab-later")).toContainText("comes later");
      await tab(page, "Multiples").click();
      await expect(page.getByTestId("lab-no-multiples")).toContainText(why!);
      await page.keyboard.press("Home");
      await expect(page.getByTestId("lab-cases")).toBeVisible();
      expect(its.asked, "no view asks again").toHaveLength(1);
    });

    test(`one change at ${width} px: one request, the old value until the new one is there, and the way back`, async ({ page }) => {
      const its = await service(page);
      await generate(page);
      if (phone) await page.getByTestId("lab-assumptions").click();
      const rail = page.getByTestId(phone ? "lab-sheet" : "lab-rail");
      await expect(rail.locator("[data-group]")).toHaveCount(3);
      await expect(page.getByTestId("lab-changed")).toContainText("Future revenue growth, Base: 12%");
      await expect(page.getByTestId("lab-changed")).toContainText("+$36.72");
      await look(page, "rail", phone);
      if (!phone) {
        // the rail scrolls by itself: it is never higher than the screen, and the page is not made longer by it
        const [high, inner] = await rail.evaluate((el) => [el.getBoundingClientRect().height, el.scrollHeight]);
        expect(high).toBeLessThan(900);
        expect(inner).toBeGreaterThan(high);
      }
      its.wait = 700;
      const bar = rail.locator("[data-slider=growth_forever]").getByRole("slider");
      await bar.focus();
      await page.keyboard.press("ArrowLeft");
      await expect(lab(page)).toHaveAttribute("data-phase", "asking");
      await expect(page.getByTestId("lab-strip")).toHaveAttribute("data-old", "true");
      await expect(strip(page, "value")).toHaveText("$227.07");
      await ready(page);
      its.wait = 0;
      expect(its.asked).toHaveLength(2);
      expect(its.asked[1].mine).toEqual({ base: { growth: "12" }, shared: { growth_forever: "2.9" } });
      expect(new URL(page.url()).searchParams.get("growth_forever")).toBe("2.9");
      await page.getByTestId("lab-changed").getByRole("button", { name: "Back to the suggestion: Future revenue growth" }).click();
      await expect.poll(() => its.asked.length).toBe(3);
      expect(its.asked[2].mine).toEqual({ shared: { growth_forever: "2.9" } });
      if (phone) {
        await rail.getByRole("button", { name: "Close" }).click();
        await expect(page.getByTestId("lab-assumptions")).toBeFocused();
      }
    });
  });
}

/** He confirms the proposed peers on the company's page ("Save" alone does): only then can "Peer multiples" be chosen. */
async function confirmPeers(page: Page) {
  await page.goto("/companies/ZZFORG");
  const block = page.getByTestId("peers");
  await block.getByRole("button", { name: /the peers$/ }).click();
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(block.getByTestId("peers-which")).toContainText("Your choice.");
}

type Multiple = { label: string; years: { fiscal_year: number; multiple: { text: string } }[]; left_out: { fiscal_year: number }[]; value_low: { text: string } };
for (const width of [375, 1440]) {
  const phone = width === 375;
  test.describe(`every bar at ${width} px`, () => {
    test.use({ viewport: { width, height: phone ? 812 : 900 } });

    test(`the full field at ${width} px: every bar drawn, and each opened with its own figures`, async ({ page }) => {
      test.setTimeout(120_000);
      const whole = structuredClone(BARS.whole);
      const bars = whole.lab.views.football_field as (Bar & { how: string; figures: Record<string, unknown> })[];
      const drawn = bars.filter(({ low }) => low);
      // two peers of one name are told apart by the SEC's number: a long name breaks no table
      for (const { figures } of drawn) for (const one of ((figures.peers ?? []) as { name: string }[]).slice(0, 2)) one.name = `Invented Valves (SEC number ${one.name.length}234567890)`;
      const errors: string[] = [];
      page.on("console", (message) => message.type() === "error" && !/Failed to load resource/.test(message.text()) && errors.push(message.text()));
      (await service(page)).instead = forPage(whole);
      await confirmPeers(page);
      await generate(page, "");
      // every bar with figures, small: no figure leaves the card
      const small = page.getByTestId("lab-field-small");
      await expect(small.locator("[data-bar]")).toHaveCount(drawn.length);
      expect(await small.evaluate((el) => {
        const card = el.closest("section")!.getBoundingClientRect();
        return [...el.querySelectorAll("span")].filter((one) => one.checkVisibility() && one.getBoundingClientRect().right > card.right).map((one) => one.textContent);
      })).toEqual([]);
      await expect(small.locator("[data-reason]")).toHaveCount(0);
      await look(page, "summary with bars", phone);
      await tab(page, "Multiples").click();
      const field = page.getByTestId("lab-multiples").getByTestId("lab-field");
      await expect(field.locator("[data-shape]")).toHaveCount(drawn.filter(({ id }) => id.startsWith("peers_") || id === "own_multiples").length);
      await look(page, "multiples", phone);

      const open = async (id: string) => {
        await page.locator(`[data-testid=lab-field] [data-bar=${id}] button`).click();
        return page.getByTestId("lab-bar-working");
      };
      for (const { id, figures, how } of drawn.filter((bar) => bar.id.startsWith("peers_"))) {
        const its = await open(id);
        await expect(its).toContainText(how);
        for (const one of figures.peers as { name: string; multiple: { text: string } }[]) await expect(its.getByRole("row").filter({ hasText: one.name })).toContainText(one.multiple.text);
        for (const one of figures.left_out as { name: string; reason: string }[]) await expect(its.locator("[data-left-out]")).toContainText(one.reason);
      }
      await look(page, "a peers' bar open", phone);

      const own = drawn.find(({ id }) => id === "own_multiples")!;
      const { shown, multiples } = own.figures as { shown: string; multiples: Record<string, Multiple> };
      const its = await open("own_multiples");
      const block = its.locator(`[data-multiple="${multiples[shown].label}"]`);
      for (const { fiscal_year, multiple } of multiples[shown].years) await expect(block.getByRole("row", { name: new RegExp(`^${fiscal_year} ${multiple.text}`) })).toBeVisible();
      await expect(block.locator("[data-left-out]")).toContainText(String(multiples[shown].left_out[0].fiscal_year));
      await expect(block).toContainText(multiples[shown].value_low.text);
      // the two others stay closed until they are asked for
      const others = its.locator("details [data-multiple]");
      await expect(others).toHaveCount(2);
      await expect(others.first()).toBeHidden();
      await its.locator("summary").click();
      await expect(others.last()).toBeVisible();
      await look(page, "own multiples open", phone);

      await tab(page, "Sensitivity").click();
      await expect(page.getByTestId("lab-cost-and-growth-said")).toHaveCount(0);
      await expect(page.getByRole("heading", { name: /cost of capital against growth for ever|sensitivity: the value of one share/i })).toHaveCount(1);
      await look(page, "sensitivity", phone);
      await tab(page, "Scenarios").click();
      await expect(page.getByTestId("lab-field").locator("[data-bar]")).toHaveCount(bars.length);
      await look(page, "the full field", phone);
      for (const { id, how } of drawn.filter((bar) => !bar.id.startsWith("peers_") && bar.id !== "own_multiples")) await expect(await open(id)).toContainText(how);
      await look(page, "52 weeks open", phone);
      // no identifier and no date of a machine stands in the field
      expect(await page.getByTestId("lab-field").innerText()).not.toMatch(/\b[a-z]+_[a-z_]+\b|\b\d{4}-\d{2}-\d{2}\b/);
      expect(errors).toEqual([]);
    });
  });
}

test("every empty state: a failed request, a value below nought, a case without a value, a company without a method", async ({ page }) => {
  test.setTimeout(90_000);
  const its = await service(page);
  its.down = true;
  await page.goto("/companies/ZZFORG/valuation");
  await page.getByTestId("lab-start").click();
  await expect(page.getByTestId("lab-failed")).toContainText("Could not calculate: the calculation did not answer. No value is shown.");
  await expect(page.getByTestId("lab-strip")).toHaveCount(0);
  its.down = false;
  its.change = (one) => {
    // an answer the site cannot trust: a bar with a range and a reason
    one.lab.views.football_field[0].reason = "none";
  };
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByTestId("lab-failed")).toContainText("the answer was not in the expected form");
  // peers with figures, as they will come: drawn, and no longer grey; the prices of 52 weeks in the orientation colour
  const figure = (text: string) => ({ exact: text.replace("\u2212", "-"), text });
  its.change = (one) => {
    const bar = (id: string) => one.lab.views.football_field.find((each) => each.id === id)!;
    Object.assign(bar("peers_ev_to_ebitda"), { low: figure("\u221212.50"), middle: figure("90.00"), high: figure("240.00"), reason: null, figures: { peers: [{ name: "Peer One", multiple: figure("11.20") }] } });
    Object.assign(bar("price_range_52_weeks"), { low: figure("150.10"), middle: figure("180.00"), high: figure("260.30"), reason: null });
  };
  await page.getByRole("button", { name: "Try again" }).click();
  await ready(page);
  await tab(page, "Scenarios").click();
  const field = page.getByTestId("lab-field");
  await expect(field.locator("[data-bar=price_range_52_weeks] [data-shape]")).toHaveCount(1);
  // the two kinds of bars are never one colour, in the light and in the dark view (D-789 point 5)
  for (const theme of ["dark", "light"]) {
    await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme);
    const colour = (id: string) => field.locator(`[data-bar=${id}] [data-shape]`).evaluate((shape) => getComputedStyle(shape).backgroundColor);
    expect(await colour("price_range_52_weeks"), theme).not.toBe(await colour("dcf_cases"));
  }
  await expect(field.locator("[data-bar=price_range_52_weeks] [data-middle]")).toHaveCount(0);
  await tab(page, "Multiples").click();
  await expect(page.getByTestId("lab-multiples").locator("[data-bar=peers_ev_to_ebitda] [data-shape]")).toHaveCount(1);
  // a company with nothing to start from: words, no strip, no rail
  its.instead = sampleAnswer("NOCAPITAL");
  await page.getByTestId("lab-generate-again").click();
  await page.getByTestId("lab-start").click();
  await expect(page.getByTestId("lab-no-value")).toContainText("Invested capital of year 0 is missing");
  await expect(page.getByTestId("lab-strip")).toHaveCount(0);
});

test("the way to the lab from the company's page, and none for a company without it or for a viewer", async ({ page }) => {
  await page.goto("/companies/ZZFORG");
  await page.getByTestId("open-valuation").click();
  await expect(page).toHaveURL(/\/companies\/ZZFORG\/valuation$/);
  await expect(page.getByTestId("lab-generate")).toBeVisible();
  await page.goto("/companies/ZZTOOL");
  await expect(page.getByTestId("open-valuation")).toHaveCount(0);
  await page.goto("/companies/ZZTOOL/valuation");
  await expect(page.getByTestId("lab-generate")).toHaveCount(0);
  await fetch(`${FAKE_URL}/__fake/today?role=viewer&quiet=1`, { method: "POST" });
  await page.goto("/companies/ZZFORG/valuation");
  await expect(page.getByTestId("lab-generate")).toHaveCount(0);
  await expect(page.locator("main")).not.toContainText("valuation");
});
