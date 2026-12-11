// SPEC-0008 REQ-815 — how fast the pages answer, measured, not guessed: time to first byte and load time of four pages at
// 1440 px and on a throttled phone (Slow 4G-like network, 4× slower CPU), each visited cold (a fresh browser, the
// route's first render since the server started) and warm (the second visit). Runs only with TIMING=1, against the
// production build and the fake Supabase, whose answers wait FAKE_LATENCY_MS each — a stand-in for the network between
// Vercel and Supabase, so the number of round trips a page makes one after another shows in its time. Writes
// test-results/timing-<TIMING_LABEL>.json. Live pages need the owner's login and are not measured here.
import { writeFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { TEST_EMAIL, TEST_PASSWORD } from "./fake-supabase";

const PAGES = ["/markets", "/markets/digest", "/markets/news", "/portfolio"];
const LABEL = process.env.TIMING_LABEL ?? "run";

type Sample = { profile: string; path: string; visit: "cold" | "warm"; ttfbMs: number; loadMs: number };

async function logIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(TEST_EMAIL);
  await page.getByLabel("Password").fill(TEST_PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}

async function measure(page: Page, path: string): Promise<{ ttfbMs: number; loadMs: number }> {
  await page.goto(path, { waitUntil: "load" });
  await expect(page.locator("main").filter({ visible: true }).first()).toBeVisible();
  return page.evaluate(() => {
    const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming;
    return { ttfbMs: Math.round(nav.responseStart - nav.startTime), loadMs: Math.round(nav.loadEventEnd - nav.startTime) };
  });
}

test.skip(!process.env.TIMING, "timing runs only with TIMING=1");

const samples: Sample[] = [];

for (const profile of ["desktop-1440", "phone-throttled"] as const) {
  test(`timing ${profile}`, async ({ browser }) => {
    test.setTimeout(300_000);
    const phone = profile === "phone-throttled";
    const context = await browser.newContext(
      phone
        ? { viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true }
        : { viewport: { width: 1440, height: 900 }, isMobile: false },
    );
    const page = await context.newPage();
    await logIn(page);
    if (phone) {
      const cdp = await context.newCDPSession(page);
      await cdp.send("Network.enable");
      // Slow 4G-like: 150 ms round trip, 1.6 Mbit/s down, 750 kbit/s up; and a 4× slower CPU
      await cdp.send("Network.emulateNetworkConditions", {
        offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8,
      });
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    }
    for (const path of PAGES) {
      for (const visit of ["cold", "warm"] as const) {
        samples.push({ profile, path, visit, ...(await measure(page, path)) });
      }
    }
    await context.close();
    writeFileSync(`test-results/timing-${LABEL}.json`, JSON.stringify(samples, null, 1));
  });
}
