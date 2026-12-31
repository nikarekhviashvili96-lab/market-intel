// Every logo in its place, on request (D-764; the owner's order of 2026-12-31): LOGO_SHOTS=<folder for the pictures> LOGO_FILES=<folder with the
// logos, fmp_<ticker>.img and web_<domain>.img>. Each tile of each page is photographed in both themes, on a computer and on a phone's screen,
// and laid out on one sheet a theme and width. The image route is answered from the folder, so nothing outside is asked; the invented companies wear real logos.
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { dress } from "./dress";
import { FAKE_URL } from "./fake-supabase";
import { logIn } from "./session";

const [OUT, FILES] = [process.env.LOGO_SHOTS, process.env.LOGO_FILES];
test.skip(!OUT || !FILES, "pictures are taken on request");

/** An invented company's ticker: whose logo it wears here. */
const WEARS: Record<string, string> = { ZZTOOL: "BA", ZZGEAR: "AMZN", ZZBOLT: "CAT", ZZCAST: "PG", ZZRAIL: "NKE", ZZPUMP: "GE", ZZAERO: "GOOGL", ZZSHOP: "WMT", ZZMILL: "IBM", ZZBANK: "JPM", ZZFOREIGN: "V", ZZTOOLP: "BA" };
const PLACES: [name: string, address: string][] = [
  ["Companies", "/companies"], ["A company's page and Peers", "/companies/ZZTOOL"], ["Compare", "/companies/compare?companies=ZZTOOL,ZZMILL"], ["Today", "/"], ["Overview", "/markets"],
  ["Watchlist", "/portfolio"], ["Portfolios", "/portfolio/portfolios"], ["Company", "/company/MSFT"], ["News", "/news/global"], ["Radar", "/regulatory/radar"],
];

for (const [width, height, phone] of [[375, 812, true], [1440, 900, false]] as const)
  for (const theme of ["light", "dark"] as const)
    test(`the logos at ${width} px, ${theme}`, async ({ browser }) => {
      test.setTimeout(240_000);
      mkdirSync(OUT!, { recursive: true });
      const context = await browser.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, deviceScaleFactor: 3 });
      await context.addInitScript((t) => localStorage.setItem("theme", t), theme);
      await context.route("**/_next/image?*", (route) => {
        const src = new URL(new URL(route.request().url()).searchParams.get("url")!);
        const name = decodeURIComponent(src.pathname.split("/").pop()!).replace(/\.png$/, "");
        const file = `${FILES}/${src.hostname.startsWith("logos.") ? `web_${name}` : `fmp_${WEARS[name] ?? name}`}.img`;
        const body = existsSync(file) ? readFileSync(file) : null;
        return body && !body.subarray(0, 60).toString().match(/not found|error/i) ? route.fulfill({ contentType: "image/png", body }) : route.fulfill({ status: 404, body: "" });
      });
      const page = await context.newPage();
      await logIn(page);
      await fetch(`${FAKE_URL}/__fake/today?digest=today&radar=1&seven=all`, { method: "POST" });
      const rows: string[] = [];
      const wrong: string[] = [];
      for (const [name, address] of PLACES) {
        await page.goto(address);
        await expect(page.locator("[data-logo]").first(), name).toBeAttached({ timeout: 20_000 });
        await expect(page.getByTestId("skeleton")).toHaveCount(0, { timeout: 20_000 });
        await dress(page, theme);
        await page.evaluate(async () => { // pictures below the screen load when they come near
          for (let y = 0; y < document.body.scrollHeight; y += 500) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 40)); }
          window.scrollTo(0, 0);
        });
        await page.waitForTimeout(500);
        await page.screenshot({ path: `${OUT}/${name.replace(/\W+/g, "-").toLowerCase()}-${width}-${theme}.png` });
        const tiles = page.locator("[data-logo]:visible");
        const cells: string[] = [];
        for (let i = 0; i < Math.min(await tiles.count(), phone ? 14 : 22); i++) {
          const tile = tiles.nth(i);
          const { kind, letters, seen } = await tile.evaluate((e) => ({ kind: e.getAttribute("data-logo"), letters: e.textContent, seen: Number(getComputedStyle(e.querySelector("span")!).opacity) }));
          if ((kind === "picture") !== (seen === 0)) wrong.push(`${name} ${letters}: ${kind}, letters at ${seen}`);
          const shot = (await tile.screenshot()).toString("base64");
          cells.push(`<figure><img src="data:image/png;base64,${shot}"><figcaption>${letters}${kind === "initials" ? " (letters)" : ""}</figcaption></figure>`);
        }
        rows.push(`<h2>${name}</h2><div>${cells.join("")}</div>`);
      }
      const sheet = await context.newPage();
      await sheet.setViewportSize({ width: 1300, height: 900 });
      const [ground, ink] = theme === "dark" ? ["#17191c", "#ddd"] : ["#fff", "#222"];
      await sheet.setContent(`<style>body{background:${ground};color:${ink};font:12px Arial;margin:16px}h2{font-size:14px;margin:12px 0 4px}div{display:flex;flex-wrap:wrap;gap:10px}figure{margin:0;width:64px}img{width:52px;height:52px;object-fit:contain}figcaption{font-size:10px}</style><h1>${width} px, ${theme}</h1>${rows.join("")}`);
      await sheet.screenshot({ path: `${OUT}/sheet-${width}-${theme}.png`, fullPage: true, scale: "css" });
      await context.close();
      expect(wrong).toEqual([]);
    });
