// The face of the ten country pages (the owner's order of 2026-12-28, D-742), measured on the page:
//   the title on its photo: 4.5:1 against the worst pixel under it, a phone, a tablet and a computer, two themes —
//   "measured, not guessed";
//   the band: at most 200 px high, 120 px on a phone, one file loaded, behind the title and nothing else, none on paper;
//   the flags: in the title, the tabs of Economy and the row under Emerging Markets, one height, none on the group's tab;
//   "The first screen must not lose its content": the way down to the first blocks against the numbers from before.
// With FACES_SHOTS=1 it also writes docs/screens/country-faces (sample data only): each page's first screen at 375 and
// 1440 px, light and dark. With FACES_OUT=<file> it writes what each page weighs and when its largest paint came.
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";
import { COUNTRIES } from "../lib/economy/countries";
import { leave, open } from "./economy-record";
import { FAKE_URL } from "./fake-supabase";
import { logIn } from "./session";

const SHOTS = path.resolve(__dirname, "../../docs/screens/country-faces");
const post = (p: string) => fetch(`${FAKE_URL}${p}`, { method: "POST" });
/** Each page is loaded once a device and measured at both its widths: the photo's file is the same for the two, and the
 *  browser checks have one time limit together. The first width is the one the page is opened at. */
const DEVICES = [[[375, 812], [320, 640]], [[1440, 900], [768, 1024]]] as const;
const TABS = [["Georgia", "ge"], ["United States", "us"], ["Euro area", "ea"], ["United Kingdom", "gb"], ["Japan", "jp"], ["Emerging Markets", null]];
const GROUP = [["Kazakhstan", "kz"], ["Uzbekistan", "uz"], ["Kyrgyzstan", "kg"], ["Armenia", "am"], ["Azerbaijan", "az"]];
const CODES = Object.fromEntries([...TABS, ...GROUP].map(([name, code]) => [name, code]));

/** The first block's top before the band (measured on 2026-12-28 on the commit before it): the same for every page of its
 *  kind. A tablet and the narrowest phone were not measured then. */
const BEFORE: Record<number, { alone: number; group: number } | undefined> = { 375: { alone: 191, group: 259 }, 1440: { alone: 149, group: 209 } };
const BAND = { 320: 120, 375: 120, 768: 200, 1440: 200 } as const;

test.beforeEach(async () => {
  await post("/__fake/today?role=owner&quiet=1");
  await post("/__fake/economy?late=0&us=1&emerging=1&three=1&policy=1&analysis=pictures&quiet=1");
});
test.afterEach(leave);

const light = (v: number) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4);
const luminance = (r: number, g: number, b: number) => 0.2126 * light(r) + 0.7152 * light(g) + 0.0722 * light(b);

/** Both measurements of a photo, from one picture of the band drawn without the title's words:
 *  - the contrast of the title's colour with the worst pixel under its words;
 *  - how far the band's last row of pixels is from the page's background, in levels of 255: the photo fades out. */
async function photoOf(page: Page): Promise<{ contrast: number; lastRow: number }> {
  const title = page.locator("main h1");
  const { box, colour } = await title.evaluate((h1) => {
    const range = document.createRange();
    range.selectNodeContents(h1);
    const r = range.getBoundingClientRect();
    return { box: { x: Math.floor(r.x), y: Math.floor(r.y), width: Math.ceil(r.width) + 1, height: Math.ceil(r.height) }, colour: getComputedStyle(h1).color.match(/\d+/g)!.map(Number) };
  });
  const { ground, ...clip } = await page.getByTestId("country-band").evaluate((b) => {
    const r = b.getBoundingClientRect();
    const [x, y] = [Math.ceil(r.x), Math.floor(r.y)];
    return { x, y, width: Math.floor(r.width) - 1, height: Math.floor(r.bottom + 0.01) - y, ground: getComputedStyle(document.body).backgroundColor.match(/\d+/g)!.map(Number) };
  });
  expect(box.x >= clip.x && box.y >= clip.y && box.x + box.width <= clip.x + clip.width && box.y + box.height <= clip.y + clip.height, "the title's words lie inside the picture").toBe(true);
  await title.evaluate((h1) => h1.style.setProperty("opacity", "0"));
  const { data, info } = await sharp(await page.screenshot({ clip, animations: "disabled" })).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  await title.evaluate((h1) => h1.style.removeProperty("opacity"));
  const scale = info.width / clip.width; // a phone draws two pixels for one
  const ink = luminance(colour[0], colour[1], colour[2]);
  let contrast = Infinity;
  for (let y = (box.y - clip.y) * scale; y < (box.y - clip.y + box.height) * scale; y++) {
    for (let x = (box.x - clip.x) * scale; x < (box.x - clip.x + box.width) * scale; x++) {
      const i = (y * info.width + x) * info.channels;
      const l = luminance(data[i], data[i + 1], data[i + 2]);
      contrast = Math.min(contrast, (Math.max(ink, l) + 0.05) / (Math.min(ink, l) + 0.05));
    }
  }
  let lastRow = 0;
  for (let i = (info.height - scale) * info.width * info.channels; i < data.length; i += info.channels) for (const n of [0, 1, 2]) lastRow = Math.max(lastRow, Math.abs(data[i + n] - ground[n]));
  return { contrast, lastRow };
}

/** Nothing when the page is no wider than the screen; else by how much, and the elements past its right edge. */
const sticksOut = (page: Page) =>
  page.evaluate(() => {
    const root = document.documentElement;
    const by = root.scrollWidth - root.clientWidth;
    if (by <= 0) return [];
    const past = [...document.querySelectorAll("body *")].filter((e) => e.getBoundingClientRect().right > root.clientWidth);
    return [`${by} px`, ...past.slice(0, 12).map((e) => `${e.tagName} ${e.getAttribute("class") ?? ""} ${Math.round(e.getBoundingClientRect().right)}`)];
  });

/** A length as the browser means it: it may say 119.99999618 for 120. */
const px = (v: number) => Math.round(v * 100) / 100;

for (const sizes of DEVICES) {
  test(`the ten pages at ${sizes.map(([w]) => w).join(" and ")} px: the title on its photo, the band, the flags, the first screen`, async ({ browser }) => {
    test.setTimeout(600_000);
    const phone = sizes[0][0] < 640;
    const context = await browser.newContext({ viewport: { width: sizes[0][0], height: sizes[0][1] }, isMobile: phone, hasTouch: phone, deviceScaleFactor: phone ? 2 : 1 });
    await context.addInitScript(() => {
      const w = window as unknown as { __lcp: string };
      new PerformanceObserver((list) => {
        for (const e of list.getEntries() as (PerformanceEntry & { element?: Element })[]) w.__lcp = `${Math.round(e.startTime)} ms, ${e.element?.tagName}`;
      }).observe({ type: "largest-contentful-paint", buffered: true });
    });
    const page = await context.newPage();
    await logIn(page);
    const measured: Record<string, unknown> = {};
    for (const c of COUNTRIES) {
      const code = CODES[c.name];
      const cdp = await context.newCDPSession(page);
      await cdp.send("Network.enable");
      await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
      const loaded: string[] = [];
      let bytes = 0;
      cdp.on("Network.responseReceived", (e) => loaded.push(new URL(e.response.url).pathname));
      cdp.on("Network.loadingFinished", (e) => { bytes += e.encodedDataLength; });
      await page.setViewportSize({ width: sizes[0][0], height: sizes[0][1] });
      await open(page, `/economy/${c.slug}`);

      for (const [width, height] of sizes) {
        const where = `${c.slug}, ${width} px`;
        await page.setViewportSize({ width, height });

        // the band: its height, one file and the right one, nothing of the page on it but the title
        const band = page.getByTestId("country-band");
        const at = (await band.boundingBox())!;
        expect(px(at.height), `${where}: the band's height`).toBe(BAND[width]);
        expect(at.width, `${where}: no wider than the screen`).toBeLessThanOrEqual(width);
        expect(loaded.filter((u) => u.startsWith("/country/")), `${where}: one photo, the screen's own`).toEqual([`/country/${code}-${phone ? "narrow" : "wide"}.webp`]);
        expect(await band.locator("picture img").evaluate((i) => (i as HTMLImageElement).naturalWidth), `${where}: the photo is drawn`).toBeGreaterThan(0);
        expect(await band.evaluate((b) => (b as HTMLElement).innerText.trim()), `${where}: the title alone stands on the photo`).toBe(c.heading);
        const under = await page.locator("main").evaluate((main) => {
          const bottom = main.querySelector('[data-testid="country-band"]')!.getBoundingClientRect().bottom;
          return [...main.querySelectorAll("nav, [data-block], section")].filter((e) => e.getBoundingClientRect().top < bottom).length;
        });
        expect(under, `${where}: every other block starts under the band`).toBe(0);
        // the rows of tabs settle a moment after the width changes; what still sticks out then is named, and the next page is read
        await expect.soft.poll(() => sticksOut(page), { message: `${where}: no sideways scroll`, timeout: 5_000 }).toEqual([]);

        // the flags: which, one height, by their own proportion, silent
        const flagsOf = (scope: string) =>
          page.locator(scope).evaluateAll((els) => els.map((e) => [(e.textContent ?? "").trim(), e.querySelector('[data-testid="flag"]')?.getAttribute("src")?.replace(/^\/flags\/|\.svg$/g, "") ?? null]));
        expect(await flagsOf('main nav[aria-label="Economy"] a'), `${where}: the tabs`).toEqual(TABS);
        expect(await flagsOf('main nav[aria-label="Emerging Markets"] a'), `${where}: the group's row`).toEqual(c.group ? GROUP : []);
        await expect(band.getByTestId("flag"), where).toHaveAttribute("src", `/flags/${code}.svg`);
        const flags = await page.getByTestId("flag").evaluateAll((els) =>
          (els as HTMLImageElement[]).map((e) => ({ height: e.getBoundingClientRect().height, off: Math.abs(e.getBoundingClientRect().width - (e.naturalWidth / e.naturalHeight) * e.getBoundingClientRect().height), alt: e.alt, edge: `${getComputedStyle(e).outlineWidth} ${getComputedStyle(e).outlineStyle}`, hidden: e.getAttribute("aria-hidden"), inBand: e.closest(".country-band") !== null })),
        );
        expect(flags, `${where}: flags nowhere else`).toHaveLength(1 + 5 + (c.group ? 5 : 0));
        for (const f of flags) {
          expect([px(f.height), f.alt, f.hidden], where).toEqual([f.inBand ? 20 : 14, "", "true"]);
          expect(f.off, `${where}: the flag's own proportion`).toBeLessThan(1);
          expect(f.edge, `${where}: the thin edge that keeps a white part visible`).toBe("1px solid");
        }

        // the first screen: the first block under the head stands lower by no more than the band is high
        const first = (await page.locator('main [data-block="analysis"], main [data-block="key"]').first().boundingBox())!;
        const before = BEFORE[width]?.[c.group ? "group" : "alone"];
        const lower = before === undefined ? null : first.y - before;
        if (lower !== null) expect(lower, `${where}: the first block stands ${lower} px lower`).toBeLessThanOrEqual(phone ? 70 : BAND[width]);

        const contrast: Record<string, number> = {};
        for (const theme of ["light", "dark"] as const) {
          await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme);
          const photo = await photoOf(page);
          contrast[theme] = Math.round(photo.contrast * 100) / 100;
          expect.soft(contrast[theme], `${where}, ${theme}: the title against the worst pixel under it`).toBeGreaterThanOrEqual(4.5);
          expect(photo.lastRow, `${where}, ${theme}: the photo ends in the page's own colour`).toBeLessThanOrEqual(6);
          if (process.env.FACES_SHOTS && before !== undefined) {
            mkdirSync(SHOTS, { recursive: true });
            await page.screenshot({ path: path.join(SHOTS, `${c.slug}-${width}-${theme}.png`), animations: "disabled" });
          }
        }

        // on paper: the title, no photo
        await page.emulateMedia({ media: "print" });
        await expect(band.locator("picture"), `${where}: no photo on paper`).toBeHidden();
        await expect(page.locator("main h1"), where).toBeVisible();
        await page.emulateMedia({ media: "screen" });

        measured[`${c.slug} ${width}`] = { ...contrast, lower, kb: Math.round(bytes / 100) / 10, lcp: await page.evaluate(() => (window as unknown as { __lcp: string }).__lcp) };
        console.log(`${where}: ${JSON.stringify(measured[`${c.slug} ${width}`])}`);
      }
      await cdp.detach();
    }
    if (process.env.FACES_OUT) writeFileSync(`${process.env.FACES_OUT}-${sizes[0][0]}.json`, JSON.stringify(measured, null, 1));
    await context.close();
  });
}
