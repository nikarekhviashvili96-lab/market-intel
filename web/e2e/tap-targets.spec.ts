// SPEC-0016 REQ-1624, measured with the finger's own test — with the production build and the fake Supabase:
//   "On a phone every control is at least 44 × 44 px to the finger, whatever its drawn size; a text link inside a
//    sentence is exempt (WCAG 2.5.8)."
//
// What is measured. At 375 px, on every page the sample data can show (signed in as the owner; then the pages a viewer
// has), every drawn control — button, a[href], input, select, textarea, summary, [role=button|tab|switch|checkbox|link]
// and [tabindex="0"] — is brought to the middle of the screen and asked with document.elementFromPoint what a finger
// would hit 21.5 px left, right, above and below its centre and at the four corners of that 43 px square. (The half
// pixel on each side is the browser's own rounding: a native <select> drawn exactly 44 px tall at a half-pixel
// position does not answer in the last quarter pixel of its own box.) Each point must answer with the control itself, something
// inside it (its ::before / ::after hit layer answers as the control), or a <label> that belongs to it. So a hit layer
// that a neighbour covers, or that a card's edge clips, does not count — the declared size is not trusted.
// Second rule: the 44 px area of one control (its box, widened to 44 px about its centre) must not lie over the drawn
// box of another control.
//
// EXEMPT — exactly REQ-1624's exemption and no wider: a text link inside a sentence, that is an <a> whose parent
// element holds, as its own direct text, at least two letters or digits beside the link (the same rule as
// e2e/nav-interaction.spec.ts). The exempt links are counted and written to the result file by page.
// NOT MEASURED, because no finger can reach them: what is not drawn (no box, hidden, inside aria-hidden or inert), a
// disabled control, and a control whose own centre is clipped away (the part of a sideways-scrolling row or table
// that cannot be brought into view) — these are written to the result file as "out of reach", never silently dropped.
//
// The full measurement of the last run: test-results/tap-targets.json.
import { mkdirSync, writeFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { FAKE_URL } from "./fake-supabase";
import { logIn } from "./session";

const DEMO = "00000000-0000-4000-8000-0000000000d1";
const ANALYTICS = `/portfolio/analytics?p=${DEMO}`;

/** Every page the sample data shows to the owner. */
const OWNER_PAGES = [
  "/account/password",
  "/",
  "/markets",
  "/markets/digest",
  "/markets/weekly",
  "/economy/united-states",
  "/economy/georgia",
  "/economy/kazakhstan",
  "/news/global",
  "/news/georgia",
  "/news/ai",
  "/regulatory/radar",
  "/regulatory/newsletter",
  "/regulatory/research",
  "/series/DGS10",
  "/company/MSFT",
  "/company/BGEO.L",
  "/companies",
  "/companies/ZZTOOL",
  "/companies/compare?companies=ZZTOOL,ZZBANK&angle=profitability",
  "/portfolio",
  "/portfolio/portfolios",
  "/portfolio/portfolios?lots=MSFT",
  ANALYTICS,
  `${ANALYTICS}&tab=performance`,
  `${ANALYTICS}&tab=risk`,
  `${ANALYTICS}&tab=exposures`,
  `${ANALYTICS}&tab=scenarios`,
  `${ANALYTICS}&tab=planning`,
  `/portfolio/analytics/factsheet?p=${DEMO}`,
];
/** What a viewer has: the shared pages (the portfolio and the owner's letters answer with their "not shared" page). */
const VIEWER_PAGES = ["/", "/markets", "/markets/digest", "/economy/georgia", "/economy/kazakhstan", "/news/global", "/regulatory/radar", "/regulatory/newsletter", "/portfolio", "/series/DGS10"];

type Measured = { controls: number; small: string[]; overlaps: string[]; exempt: string[]; outOfReach: string[]; detail: string[] };

/** Runs in the page. */
async function measure(): Promise<Measured> {
  const HALF = 21.5;
  const SELECTOR = 'button, a[href], input:not([type="hidden"]), select, textarea, summary, [role="button"], [role="tab"], [role="switch"], [role="checkbox"], [role="link"], [tabindex="0"]';
  const nameOf = (el: Element) => {
    const text = (el.getAttribute("aria-label") ?? el.textContent ?? el.getAttribute("name") ?? "").replace(/\s+/g, " ").trim().slice(0, 40);
    const type = el.getAttribute("type");
    return `<${el.tagName.toLowerCase()}${type ? ` type=${type}` : ""}> "${text}"`;
  };
  const drawn = (el: HTMLElement) => {
    const box = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    if (box.width <= 1 || box.height <= 1 || style.visibility === "hidden" || style.display === "none") return false;
    if ((el as HTMLButtonElement).disabled || el.closest('[aria-hidden="true"], [inert]')) return false;
    if (!el.checkVisibility()) return false; // inside a closed <details>: it has a box, and is not drawn
    return true;
  };
  /** REQ-1624's exemption: a text link inside a sentence. */
  const inSentence = (el: HTMLElement) => {
    if (el.tagName !== "A") return false;
    const around = [...(el.parentElement?.childNodes ?? [])].filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.textContent ?? "").join("");
    return /[\p{L}\p{N}]{2,}/u.test(around);
  };
  /** The point answers for the control: the control, something inside it, or a label that belongs to it. */
  const owns = (el: HTMLElement, hit: Element | null) => {
    if (!hit) return false;
    if (hit === el || el.contains(hit)) return true;
    const label = hit.closest("label");
    return !!label && (label.contains(el) || (label as HTMLLabelElement).control === el);
  };
  const pinned = (el: HTMLElement) => {
    for (let e: HTMLElement | null = el; e; e = e.parentElement) {
      const p = getComputedStyle(e).position;
      if (p === "fixed" || p === "sticky") return true;
    }
    return false;
  };

  const out: Measured = { controls: 0, small: [], overlaps: [], exempt: [], outOfReach: [], detail: [] };
  window.scrollTo(0, 0);
  const all = [...document.querySelectorAll<HTMLElement>(SELECTOR)].filter(drawn);
  // where each control is drawn on the page as it opens, before anything is scrolled: the second rule reads these
  const drawnAt = new Map(all.map((el) => [el, el.getBoundingClientRect()]));
  const settled = () => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done, 0))));
  const measured: { el: HTMLElement; left: number; top: number; right: number; bottom: number; pinned: boolean }[] = [];
  for (const el of all) {
    if (inSentence(el)) {
      out.exempt.push(nameOf(el));
      continue;
    }
    el.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
    window.scrollTo(Math.round(scrollX), Math.round(scrollY)); // a whole pixel: no rounding between the box and the hit test
    // a sideways row shows and hides its arrows after the scroll: measure what stands once the page has drawn again
    await settled();
    if (!el.isConnected || !drawn(el)) {
      out.outOfReach.push(`${nameOf(el)} — no longer drawn once its row was scrolled (a row's arrow shows only on a side that has more)`);
      continue;
    }
    const box = el.getBoundingClientRect();
    const cx = box.left + box.width / 2;
    const cy = box.top + box.height / 2;
    const at = (dx: number, dy: number) => owns(el, document.elementFromPoint(cx + dx, cy + dy));
    if (!at(0, 0)) {
      out.outOfReach.push(`${nameOf(el)} — at its centre: ${document.elementFromPoint(cx, cy) ? nameOf(document.elementFromPoint(cx, cy)!) : "outside the screen"}`);
      continue;
    }
    out.controls++;
    const first = drawnAt.get(el)!;
    measured.push({ el, left: first.left, top: first.top, right: first.right, bottom: first.bottom, pinned: pinned(el) });
    const points: [number, number][] = [[-HALF, 0], [HALF, 0], [0, -HALF], [0, HALF], [-HALF, -HALF], [HALF, -HALF], [-HALF, HALF], [HALF, HALF]];
    if (points.every(([dx, dy]) => at(dx, dy))) continue;
    // how far the finger's area reaches from the centre, for the report
    const reach = (dx: number, dy: number) => {
      let far = 0;
      for (let k = 0.5; k <= 22; k += 0.25) {
        if (!at(dx * k, dy * k)) break;
        far = k;
      }
      return far;
    };
    const width = reach(-1, 0) + reach(1, 0);
    const height = reach(0, -1) + reach(0, 1);
    const corner = width >= 43 && height >= 43 ?" (a corner of the square is not its own)" : "";
    out.small.push(`${nameOf(el)} drawn ${Math.round(box.width)}×${Math.round(box.height)}, to the finger ${width}×${height}${corner}`);
    // for the one who repairs it: the control's classes, and what answers at each point that is not its own
    const others = points.filter(([dx, dy]) => !at(dx, dy)).map(([dx, dy]) => {
      const hit = document.elementFromPoint(cx + dx, cy + dy);
      return `${dx},${dy}: ${hit ? `${nameOf(hit)} .${String(hit.getAttribute("class") ?? "").slice(0, 60)}` : "outside the screen"}`;
    });
    out.detail.push(`${nameOf(el)} .${String(el.getAttribute("class") ?? "").slice(0, 160)} — box ${box.width.toFixed(1)}×${box.height.toFixed(1)} at ${box.left.toFixed(1)},${box.top.toFixed(1)} — ${others.join(" | ")}`);
  }
  // the 44 px area of one control over the drawn box of another (not for a control inside the other, nor for what is
  // pinned to the screen: the menu bar passes over the page as it scrolls)
  for (const a of measured) {
    if (a.pinned) continue;
    const cx = (a.left + a.right) / 2;
    const cy = (a.top + a.bottom) / 2;
    const area = { left: Math.min(a.left, cx - 22), right: Math.max(a.right, cx + 22), top: Math.min(a.top, cy - 22), bottom: Math.max(a.bottom, cy + 22) };
    for (const b of measured) {
      if (a === b || b.pinned || a.el.contains(b.el) || b.el.contains(a.el)) continue;
      const w = Math.min(area.right, b.right) - Math.max(area.left, b.left);
      const h = Math.min(area.bottom, b.bottom) - Math.max(area.top, b.top);
      if (w > 1 && h > 1) out.overlaps.push(`the area of ${nameOf(a.el)} lies ${Math.round(w)}×${Math.round(h)} px over ${nameOf(b.el)}`);
    }
  }
  window.scrollTo(0, 0);
  return { ...out, small: [...new Set(out.small)], overlaps: [...new Set(out.overlaps)] };
}

const post = (path: string) => fetch(`${FAKE_URL}${path}`, { method: "POST" });

// Pictures for the eye, only on request (TAP_SHOTS=1): three phone pages, each as it is drawn and once more with every
// control's tap layer outlined — test-results/tap-targets/. Nothing here is a check.
test("pictures of the tap areas", async ({ browser }) => {
  test.skip(!process.env.TAP_SHOTS, "pictures are taken on request: TAP_SHOTS=1");
  test.setTimeout(300_000);
  mkdirSync("test-results/tap-targets", { recursive: true });
  const context = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
  await context.addInitScript(() => localStorage.setItem("theme", "light"));
  const page = await context.newPage();
  await logIn(page);
  for (const [name, path] of [["news", "/news/global"], ["markets", "/markets"], ["analytics-risk", `${ANALYTICS}&tab=risk`]] as const) {
    await page.goto(path, { waitUntil: "load" });
    await expect(page.getByTestId("skeleton")).toHaveCount(0, { timeout: 60_000 });
    await page.waitForLoadState("networkidle");
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: `test-results/tap-targets/${name}-375-light.png`, fullPage: true });
    await page.addStyleTag({ content: ":is(a[href], button, summary, [role=button])::before { outline: 1px dashed #d6336c; outline-offset: -1px; } :is(input, select, textarea) { outline: 1px dashed #d6336c; }" });
    await page.screenshot({ path: `test-results/tap-targets/${name}-375-light-tap-areas.png`, fullPage: true });
  }
  await context.close();
});

test("REQ-1624: at 375 px every control takes the finger over at least 44 × 44 px, and no control's area lies over another", async ({ browser }) => {
  test.setTimeout(600_000);
  const result: Record<string, Measured> = {};
  const context = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
  const page = await context.newPage();
  const visit = async (who: string, path: string) => {
    await page.goto(path, { waitUntil: "load" });
    await expect(page.getByTestId("skeleton"), `${path}: its data has arrived`).toHaveCount(0, { timeout: 60_000 });
    await page.waitForLoadState("networkidle");
    await page.evaluate(() => document.fonts.ready);
    result[`${who} ${path.replace(DEMO, "…")}`] = await page.evaluate(measure);
  };
  try {
    await visit("guest", "/login");
    // the United States page and the countries of the emerging-markets group have their sample data only on request
    await post("/__fake/economy?us=1&emerging=1");
    await post("/__fake/peers?n=6"); // the peers of an invented company, on request too
    await logIn(page);
    for (const path of OWNER_PAGES) await visit("owner", path);
    // Compare with a company that waits and one whose reading never came ("Try again"), and the page of one that is not on the list ("Add to my list")
    const companies = (body: object) => fetch(`${FAKE_URL}/__fake/companies`, { method: "POST", body: JSON.stringify(body) });
    await post("/__fake/compare"); // the companies of Compare, ZZMILL among them
    await companies({ hide: "ZZMILL", listings: [["ZZMILL", "INVENTED ROLLING MILLS", "NYSE", "990003"], ["ZZOTC", "INVENTED OVER THE COUNTER INC", null, "990502"]] });
    await companies({ wish: "ZZOTC", comparison: true, minutes: 20 });
    await companies({ wish: "ZZMILL", comparison: true });
    await visit("owner", "/companies/compare?companies=ZZTOOL,ZZMILL,ZZOTC");
    await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
    await companies({ revealed: true, reading: { outcome: "stored" } });
    await visit("owner", "/companies/ZZMILL");
    await expect(page.getByRole("button", { name: "Add to my list" })).toBeVisible();
    // the quarters: eight columns beside a name that stays, and two companies' quarters side by side
    await post("/__fake/quarters");
    for (const path of ["/companies/ZZGRID?period=quarter", "/companies/ZZGRID?period=twelve", "/companies/compare?companies=ZZGRID,ZZVALE,ZZTOOL,ZZMILL&angle=growth&period=quarter"]) {
      await visit("owner", path);
      await expect(page.locator(`[data-testid="period-switch"][data-view="${path.split("period=")[1]}"]`)).toBeVisible();
    }
    await post("/__fake/today?role=viewer");
    for (const path of VIEWER_PAGES) await visit("viewer", path);
  } finally {
    await post("/__fake/today?role=owner");
    await post("/__fake/economy");
    await post("/__fake/reset?quiet=1");
    await context.close();
    mkdirSync("test-results", { recursive: true });
    writeFileSync("test-results/tap-targets.json", JSON.stringify(result, null, 2));
  }
  const list = (key: "small" | "overlaps") => Object.entries(result).flatMap(([where, m]) => m[key].map((line) => `${where}: ${line}`));
  for (const [where, m] of Object.entries(result)) expect(m.controls, `${where}: controls were measured`).toBeGreaterThan(0);
  expect(list("small"), "controls under 44 × 44 px to the finger").toEqual([]);
  expect(list("overlaps"), "a control's 44 px area over another control").toEqual([]);
});
