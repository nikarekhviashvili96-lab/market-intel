// D-761 point 3 (SPEC-0026 REQ-2613): the peers proposed from the whole list of the SEC, in the browser, on INVENTED companies (e2e/companies-sample.ts
// `withProposals`). The site of these checks has no start token, so nothing is ever read: the answer of "Add" is given here.
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { FAKE_URL } from "./fake-supabase";
import { logIn } from "./session";

for (const [width, height, phone] of [[375, 812, true], [1440, 900, false]] as const) {
  test.describe(`peers of the SEC's list, ${width} px`, () => {
    test.use({ viewport: { width, height }, isMobile: phone, hasTouch: phone, deviceScaleFactor: phone ? 2 : 1 });
    test.beforeEach(() => fetch(`${FAKE_URL}/__fake/peers?n=6&proposed=1`, { method: "POST" }));
    test.afterEach(() => fetch(`${FAKE_URL}/__fake/reset?quiet=1`, { method: "POST" }));

    test(`peers of the SEC's list at ${width} px: a reason each, his words after a reload, and Compare reads the missing ones`, async ({ page }) => {
      test.setTimeout(120_000);
      await logIn(page);
      await page.goto("/companies/ZZTOOL");
      const block = page.getByTestId("peers");
      const rows = block.locator("[data-peer]");
      const names = () => rows.evaluateAll((all) => all.map((row) => row.getAttribute("data-peer")));
      await expect(block.getByTestId("peers-which")).toContainText("Proposed from all companies that report to the SEC");
      // four good ones, and the weak one stays behind them
      expect(await names()).toEqual(["ZZVISE", "ZZGEAR", "ZZLATH", "ZZBOLT"]);
      await expect(rows.first().locator("q")).toContainText("Our principal competitors are Invented Vise & Clamp");
      await block.scrollIntoViewIfNeeded();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
      if (phone) expect(await block.evaluate((el) => [...el.querySelectorAll("a, button, input")].filter((one) => one.checkVisibility() && Math.min(one.getBoundingClientRect().height, one.getBoundingClientRect().width) < 43.5).map((one) => one.textContent)), "44 px to the finger").toEqual([]);
      for (const theme of ["light", "dark"]) {
        await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme);
        const axe = await new AxeBuilder({ page }).include('[data-testid="peers"]').withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
        expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`), theme).toEqual([]);
        if (!process.env.CI) await block.screenshot({ path: `test-results/screens/companies-peers-list-${theme}-${width}.png`, animations: "disabled" });
      }
      await page.evaluate(() => { document.documentElement.dataset.theme = "light"; });

      // one removed: the weak one takes the place, and says that it is weak
      await rows.nth(1).getByRole("button", { name: /^Remove Invented Gear/ }).click();
      await expect(rows.last()).toHaveAttribute("data-peer", "ZZANVL");
      await expect(rows.last()).toContainText("weak match");
      expect(await names()).toEqual(["ZZVISE", "ZZLATH", "ZZBOLT", "ZZANVL"]);
      // one added with the search field, that the site has never read
      await block.getByRole("combobox", { name: "Company to add as a peer" }).fill("saws");
      await page.getByRole("option", { name: /Invented Saws/ }).click();
      await expect(rows.first()).toContainText("You chose it.");
      await block.getByRole("button", { name: "Confirm all" }).click();
      await expect(block.getByTestId("peers-which")).toHaveText("Peers confirmed by you.");
      await page.reload();
      await expect(block.getByTestId("peers-which")).toHaveText("Peers confirmed by you.");
      const his = await names();
      expect([...his].sort()).toEqual(["ZZANVL", "ZZBOLT", "ZZLATH", "ZZSAWS", "ZZVISE"].filter((ticker) => his.includes(ticker)));
      expect(his).not.toContain("ZZGEAR");

      // Compare: the missing ones are asked for, one after another, and then it opens filled in
      const asked: unknown[] = [];
      await page.route("**/api/companies/add", (route) => { asked.push(route.request().postDataJSON()); return route.fulfill({ status: 202, json: { started: true } }); });
      await block.getByRole("button", { name: "Compare with peers" }).click();
      await page.waitForURL(/\/companies\/compare\?companies=ZZTOOL,/);
      expect(asked).toEqual(his.slice(0, 3).filter((ticker) => ticker !== "ZZBOLT").map((ticker) => ({ ticker, comparison: true })));
    });
  });
}
