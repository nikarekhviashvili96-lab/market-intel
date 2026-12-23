// SPEC-0016 REQ-1601: what can be measured on the live site WITHOUT a login — the login page (time to first byte,
// largest paint, page JavaScript as sent) and the redirect each main page answers to a visitor with no session — on a
// throttled phone (375 px, 4G-like network, 4× slower CPU) and on a desktop, each twice (first and second visit), with
// the Vercel region that answered (`x-vercel-id`). The pages behind the login are NOT measured here: that needs the
// owner's session, which no script holds. Run: `node scripts/measure-live.mjs https://<site> [out.json]`.
import { writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";

const SITE = process.argv[2];
if (!SITE) {
  console.error("usage: node scripts/measure-live.mjs https://<site> [out.json]");
  process.exit(2);
}
const OUT = process.argv[3] ?? "test-results/live.json";
const PAGES = [
  "/markets", "/economy/united-states", "/economy/georgia", "/news/global", "/regulatory/radar", "/markets/digest",
  "/company/MSFT", "/series/DGS10", "/portfolio", "/portfolio/portfolios", "/portfolio/analytics",
  "/portfolio/analytics/factsheet",
];
// the same throttle as e2e/speed.spec.ts
const PHONE_NET = { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 };

const observe = () => {
  window.__lcp = 0;
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) window.__lcp = Math.max(window.__lcp, e.startTime);
  }).observe({ type: "largest-contentful-paint", buffered: true });
};

const browser = await chromium.launch();
const out = { site: SITE, at: new Date().toISOString(), login: [], redirects: [] };
for (const profile of ["phone-4g-cpu4x", "desktop-1440"]) {
  const phone = profile.startsWith("phone");
  const context = await browser.newContext(
    phone ? { viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true } : { viewport: { width: 1440, height: 900 } },
  );
  await context.addInitScript(observe);
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send("Network.enable");
  if (phone) {
    await cdp.send("Network.emulateNetworkConditions", PHONE_NET);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  }
  for (const visit of ["first", "second"]) {
    if (visit === "first") await cdp.send("Network.clearBrowserCache");
    const response = await page.goto(`${SITE}/login`, { waitUntil: "load" });
    await page.waitForTimeout(1500);
    const m = await page.evaluate(() => {
      const nav = performance.getEntriesByType("navigation")[0];
      const scripts = performance.getEntriesByType("resource").filter((r) => r.initiatorType === "script" || /\.js(\?|$)/.test(r.name));
      return {
        ttfbMs: Math.round(nav.responseStart - nav.startTime),
        lcpMs: Math.round(window.__lcp),
        loadMs: Math.round(nav.loadEventEnd - nav.startTime),
        // encodedBodySize: the bytes as sent (compressed), also when the browser cache answered
        jsKb: Math.round(scripts.reduce((s, r) => s + r.encodedBodySize, 0) / 102.4) / 10,
        jsFiles: scripts.length,
      };
    });
    out.login.push({ profile, visit, status: response?.status(), vercelId: response?.headers()["x-vercel-id"] ?? null, ...m });
  }
  await context.close();
}

// the redirect a visitor without a session gets (the proxy's answer): plain requests from this machine, no throttle
for (const path of PAGES) {
  for (const visit of ["first", "second"]) {
    const t0 = performance.now();
    const r = await fetch(`${SITE}${path}`, { redirect: "manual" });
    const ttfbMs = Math.round(performance.now() - t0);
    await r.arrayBuffer();
    out.redirects.push({ path, visit, status: r.status, location: r.headers.get("location"), ttfbMs, vercelId: r.headers.get("x-vercel-id") });
  }
}
await browser.close();
writeFileSync(OUT, JSON.stringify(out, null, 1));
console.log(JSON.stringify(out, null, 1));
