// SPEC-0016 AC-1615 and AC-1613: the Signal icons and the manifest are reachable without login; a stored dark theme
// is on <html> before the first paint.
import { expect, test } from "@playwright/test";

test("icons and manifest answer 200 without login, and the manifest lists the three icons (AC-1615)", async ({ request }) => {
  for (const path of ["/favicon.ico", "/brand/mark.svg", "/brand/apple-touch-icon.png", "/brand/icon-192.png", "/brand/icon-512.png", "/brand/icon-512-maskable.png", "/manifest.webmanifest"]) {
    const res = await request.get(path, { maxRedirects: 0 });
    expect(res.status(), path).toBe(200);
  }
  const manifest = await (await request.get("/manifest.webmanifest")).json();
  expect(manifest.name).toBe("Market Intel");
  const icons: { src: string; sizes: string; purpose?: string }[] = manifest.icons;
  expect(icons.map((i) => `${i.sizes} ${i.purpose}`).sort()).toEqual(["192x192 any", "512x512 any", "512x512 maskable"]);
  for (const icon of icons) expect((await request.get(icon.src, { maxRedirects: 0 })).status(), icon.src).toBe(200);
});

test("the page links the SVG icon and the Apple touch icon (AC-1615)", async ({ page }) => {
  await page.goto("/login");
  await expect(page.locator('link[rel="icon"][href="/brand/mark.svg"]')).toHaveCount(1);
  await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute("href", /apple-touch-icon\.png/);
  await expect(page.locator('link[rel="manifest"]')).toHaveCount(1);
});

test("a stored theme is on <html> before the first paint (AC-1613)", async ({ browser }) => {
  for (const theme of ["dark", "light"] as const) {
    const context = await browser.newContext();
    await context.addInitScript((t) => localStorage.setItem("theme", t), theme);
    const page = await context.newPage();
    // the inline script in <head> runs before the body exists: look at the attribute the moment the body appears
    await page.addInitScript(() => {
      const w = window as unknown as { __themeAtBody?: string };
      const note = () => {
        if (document.body && w.__themeAtBody === undefined) w.__themeAtBody = document.documentElement.dataset.theme ?? "none";
      };
      new MutationObserver(note).observe(document, { childList: true, subtree: true });
    });
    await page.goto("/login");
    expect(await page.evaluate(() => (window as unknown as { __themeAtBody?: string }).__themeAtBody)).toBe(theme);
    await context.close();
  }
});
