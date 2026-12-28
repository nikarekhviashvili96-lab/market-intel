// D-739, pictures on request (NEWS_SHOTS=before|after), against the production build and the fake Supabase (sample data):
// News → Global, News → Georgia and Today at 375 and 1440 px, light and dark, with a wire whose items all carry its logo.
// Also prints what each page loads (all requests, and the pictures alone) before anybody scrolls and after.
//
//   NEWS_SHOTS=after npx playwright test news-photos-shots
import { mkdirSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { FAKE_URL, TEST_EMAIL, TEST_PASSWORD } from "./fake-supabase";

const WHEN = process.env.NEWS_SHOTS;
const OUT = process.env.NEWS_SHOTS_OUT || "test-results/news-photos";
const fake = (path: string) => fetch(`${FAKE_URL}/__fake/${path}`, { method: "POST" });
const svg = (inner: string) => ({ contentType: "image/svg+xml", body: `<svg xmlns="http://www.w3.org/2000/svg" width="384" height="256">${inner}</svg>` });
/** Stand-ins for what the image route would send: the wire's logo, and a story's own picture. Nothing leaves the machine. */
const LOGO = svg('<rect width="384" height="256" fill="#fff"/><circle cx="96" cy="128" r="40" fill="none" stroke="#e07b00" stroke-width="14" stroke-dasharray="10 9"/><text x="156" y="142" font-family="sans-serif" font-size="40" font-weight="700" fill="#555">SAMPLE WIRE</text>');
const OWN = svg('<defs><linearGradient id="g" x2="0" y2="1"><stop stop-color="#7fa3c0"/><stop offset="1" stop-color="#e4d6bd"/></linearGradient></defs><rect width="384" height="256" fill="url(#g)"/><path d="M0 200 90 120l70 60 80-90 144 110v56H0z" fill="#49636f"/>');

test.skip(!WHEN, "pictures are taken on request: NEWS_SHOTS=before or after");
test.describe.configure({ mode: "serial" });

for (const width of [375, 1440] as const) {
  for (const theme of ["light", "dark"] as const) {
    test(`news pictures ${width} ${theme}`, async ({ browser }) => {
      test.setTimeout(180_000);
      mkdirSync(OUT, { recursive: true });
      const context = await browser.newContext({ viewport: { width, height: width === 375 ? 812 : 900 }, isMobile: width === 375 });
      await context.addInitScript((t) => localStorage.setItem("theme", t), theme);
      await context.route(/\/_next\/image/, (r) => {
        const of = decodeURIComponent(r.request().url());
        return r.fulfill(of.includes("wire.png") ? LOGO : /sample\/(one|two)|story/.test(of) ? OWN : { status: 404, body: "" });
      });
      const page = await context.newPage();
      await page.goto("/login");
      await page.getByLabel("Email").fill(TEST_EMAIL);
      await page.getByLabel("Password").fill(TEST_PASSWORD);
      await page.getByRole("button", { name: "Log in" }).click();
      await page.waitForURL((u) => !u.pathname.startsWith("/login"));
      await fake("news?pictures=1");
      await fake("today?digest=today&radar=1&story=logo&lari=full&rates=pce");
      try {
        for (const [name, path] of [["global", "/news/global"], ["georgia", "/news/georgia"], ["today", "/"]] as const) {
          const loaded: { url: string; type: string; bytes: number }[] = [];
          const sizes: Promise<unknown>[] = [];
          const note = (r: import("@playwright/test").Request) => sizes.push(r.sizes().then((s) => loaded.push({ url: r.url(), type: r.resourceType(), bytes: s.responseBodySize })).catch(() => undefined));
          page.on("requestfinished", note);
          await page.goto(path, { waitUntil: "load" });
          await expect(page.getByTestId("skeleton")).toHaveCount(0, { timeout: 30_000 });
          await page.waitForLoadState("networkidle");
          await Promise.all(sizes);
          const sum = (of: typeof loaded) => `${of.length} requests, ${(of.reduce((a, r) => a + r.bytes, 0) / 1000).toFixed(1)} KB`;
          const own = () => loaded.filter((r) => /\/news\/(small|large)\//.test(r.url));
          console.log(`${WHEN} ${name} ${theme} ${width}: ${sum(loaded)}; topic photos ${sum(own())}`);
          await page.evaluate(async () => {
            for (let y = 0; y < document.body.scrollHeight; y += 500) {
              window.scrollTo(0, y);
              await new Promise((r) => setTimeout(r, 60));
            }
            window.scrollTo(0, 0);
          });
          await page.waitForLoadState("networkidle");
          await page.waitForTimeout(500);
          await Promise.all(sizes);
          console.log(`   … scrolled: ${sum(loaded)}; topic photos ${sum(own())}`);
          page.off("requestfinished", note);
          await page.screenshot({ path: `${OUT}/${name}-${WHEN}-${width}-${theme}.png`, fullPage: name !== "today" });
        }
      } finally {
        await fake("news");
        await fake("today?digest=sample&radar=0&story=plain&lari=default&rates=none");
        await context.close();
      }
    });
  }
}
