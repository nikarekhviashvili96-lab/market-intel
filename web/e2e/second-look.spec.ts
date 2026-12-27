// A second look over the whole site (D-719): what the pages SAY and DO, not how they are drawn. Taken only on request
// — LOOK2=1 — against the production build and the fake Supabase (sample data, never the live site). Nothing here is a
// check of the site: it writes what it finds to a folder, for a person to read.
//
// For every page of e2e/tap-targets.spec.ts (the owner's pages, a viewer's pages, the login page) and one address that
// does not exist, at 1440 px light and at 375 px dark:
//   - the page's whole visible text                          → <name>-<width>.txt
//   - every link: an inner one is asked for once, signed in as the same reader, and must answer without an error and
//     without the not-found page; an outer one is only read (https, a well-formed address) — no other site is asked
//   - every control: the name a person can read, and whether a handler or a form stands behind it (read from the
//     element, not pressed). At 1440 px a control that is safe to press is pressed, and whether anything changed is
//     noted: the page's own tree, the address, or a request. NEVER pressed: anything inside a form, a submit, and any
//     name that starts a job or writes (Generate, Regenerate, Sign out, Save, Add, Delete, ...).
//
//   LOOK2=1 LOOK2_OUT=<folder outside test-results> ./node_modules/.bin/playwright test second-look -g "group A"
import { mkdirSync, writeFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { FAKE_URL, TEST_EMAIL, TEST_PASSWORD } from "./fake-supabase";

const OUT = process.env.LOOK2_OUT || "test-results/second-look";
const DEMO = "00000000-0000-4000-8000-0000000000d1";
const ANALYTICS = `/portfolio/analytics?p=${DEMO}`;
const IDLE = { remaining: 9, nextAt: null, reason: "ok", phase: null };
// as drawn text (">…<"): the same sentence also travels inside every page's data, where it means nothing
const NOT_FOUND = ">This page could not be found.<";
/** Names that start a job, write, or end the session: read from the code, never pressed. */
const NEVER_PRESS = /generate|sign out|log ?out|log in|save|add|delete|remove|submit|send|create|update|change|import|upload|confirm|approve|reset|buy|sell|record|apply|run\b/i;

type Who = "guest" | "owner" | "viewer";
const GROUPS: Record<string, [Who, string, string][]> = {
  A: [
    ["guest", "login", "/login"],
    ["owner", "account-password", "/account/password"],
    ["owner", "today", "/"],
    ["owner", "markets", "/markets"],
    ["owner", "digest", "/markets/digest"],
    ["owner", "weekly", "/markets/weekly"],
    ["owner", "not-found", "/no-such-page-here"],
  ],
  B: [
    ["owner", "economy-united-states", "/economy/united-states"],
    ["owner", "economy-georgia", "/economy/georgia"],
    ["owner", "economy-kazakhstan", "/economy/kazakhstan"],
    ["owner", "series-dgs10", "/series/DGS10"],
    ["owner", "company-msft", "/company/MSFT"],
    ["owner", "company-bgeo", "/company/BGEO.L"],
  ],
  C: [
    ["owner", "news-global", "/news/global"],
    ["owner", "news-georgia", "/news/georgia"],
    ["owner", "news-ai", "/news/ai"],
    ["owner", "radar", "/regulatory/radar"],
    ["owner", "newsletter", "/regulatory/newsletter"],
    ["owner", "research", "/regulatory/research"],
  ],
  D: [
    ["owner", "portfolio", "/portfolio"],
    ["owner", "portfolios", "/portfolio/portfolios"],
    ["owner", "portfolios-lots", "/portfolio/portfolios?lots=MSFT"],
    ["owner", "analytics", ANALYTICS],
    ["owner", "analytics-performance", `${ANALYTICS}&tab=performance`],
    ["owner", "analytics-risk", `${ANALYTICS}&tab=risk`],
  ],
  E: [
    ["owner", "analytics-exposures", `${ANALYTICS}&tab=exposures`],
    ["owner", "analytics-scenarios", `${ANALYTICS}&tab=scenarios`],
    ["owner", "analytics-planning", `${ANALYTICS}&tab=planning`],
    ["owner", "factsheet", `/portfolio/analytics/factsheet?p=${DEMO}`],
  ],
  F: [
    ["viewer", "today", "/"],
    ["viewer", "markets", "/markets"],
    ["viewer", "digest", "/markets/digest"],
    ["viewer", "economy-georgia", "/economy/georgia"],
    ["viewer", "economy-kazakhstan", "/economy/kazakhstan"],
    ["viewer", "news-global", "/news/global"],
    ["viewer", "radar", "/regulatory/radar"],
    ["viewer", "newsletter", "/regulatory/newsletter"],
    ["viewer", "portfolio", "/portfolio"],
    ["viewer", "series-dgs10", "/series/DGS10"],
  ],
};

type Control = { index: number; tag: string; name: string; type: string; inForm: boolean; handler: boolean; disabled: boolean; inHeader: boolean; shown: boolean; chosen: boolean };
type Read = { text: string; links: { href: string; text: string }[]; controls: Control[] };

/** Runs in the page: its text, its links and its controls. */
function read(): Read {
  const shown = (el: Element) => {
    const box = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    return box.width > 1 && box.height > 1 && style.visibility !== "hidden" && style.display !== "none" && !el.closest('[aria-hidden="true"], [inert]');
  };
  const clean = (s: string | null | undefined) => (s ?? "").replace(/\s+/g, " ").trim();
  const nameOf = (el: Element) => {
    const labelled = clean(el.getAttribute("aria-labelledby")?.split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? "").join(" "));
    const own = el.id ? clean(document.querySelector(`label[for="${CSS.escape(el.id)}"]`)?.textContent) : "";
    return clean(el.getAttribute("aria-label")) || labelled || own || clean(el.closest("label")?.textContent) || clean(el.textContent) || clean(el.getAttribute("title")) || clean(el.getAttribute("placeholder")) || clean((el as HTMLInputElement).value);
  };
  const handled = (el: Element) => {
    const key = Object.keys(el).find((k) => k.startsWith("__reactProps$"));
    const props = key ? ((el as unknown as Record<string, Record<string, unknown>>)[key] ?? {}) : {};
    return ["onClick", "onChange", "onInput", "onPointerDown", "onMouseDown", "onKeyDown", "onSubmit"].some((p) => typeof props[p] === "function");
  };
  const links = [...document.querySelectorAll<HTMLAnchorElement>("a[href]")].map((a) => ({ href: a.getAttribute("href") ?? "", text: nameOf(a).slice(0, 80) }));
  const controls = [...document.querySelectorAll<HTMLElement>('button, select, input:not([type="hidden"]), textarea, summary, [role="button"], [role="tab"], [role="switch"], [role="checkbox"], [role="menuitem"], [role="radio"]')].map((el, index) => ({
    index,
    tag: el.tagName.toLowerCase() + (el.getAttribute("role") ? `[${el.getAttribute("role")}]` : ""),
    name: nameOf(el).slice(0, 80),
    type: el.getAttribute("type") ?? "",
    inForm: !!el.closest("form"),
    handler: handled(el) || el.tagName === "SUMMARY",
    disabled: (el as HTMLButtonElement).disabled === true || el.getAttribute("aria-disabled") === "true",
    inHeader: !!el.closest("header, nav"),
    shown: shown(el),
    // the option that is already chosen: pressing it again rightly changes nothing
    chosen: ["aria-pressed", "aria-selected", "aria-current", "aria-checked"].some((at) => ["true", "page"].includes(el.getAttribute(at) ?? "")),
  }));
  return { text: document.body.innerText, links, controls };
}

const SELECTOR = 'button, select, input:not([type="hidden"]), textarea, summary, [role="button"], [role="tab"], [role="switch"], [role="checkbox"], [role="menuitem"], [role="radio"]';

async function logIn(page: Page) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(TEST_EMAIL);
  await page.getByLabel("Password").fill(TEST_PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}
const post = (path: string) => fetch(`${FAKE_URL}${path}`, { method: "POST" });

async function open(page: Page, path: string) {
  await page.goto(path, { waitUntil: "load" });
  await expect(page.getByTestId("skeleton")).toHaveCount(0, { timeout: 45_000 });
  await page.waitForLoadState("networkidle").catch(() => {});
}

test.skip(!process.env.LOOK2, "the second look is taken on request: LOOK2=1");
test.describe.configure({ mode: "serial" });

const ONLY = (process.env.LOOK2_ONLY ?? "").split(",").filter(Boolean);

for (const [group, all] of Object.entries(GROUPS)) {
  const pages = ONLY.length ? all.filter(([as, name]) => ONLY.includes(`${as}-${name}`)) : all;
  if (!pages.length) continue;
  test(`the second look, group ${group}`, async ({ browser }) => {
    test.setTimeout(590_000);
    mkdirSync(OUT, { recursive: true });
    const report: Record<string, unknown> = {};
    const pressedInHeader = new Set<string>();
    const inner = new Map<string, string[]>(); // address → the pages it stands on
    const outer = new Map<string, string[]>();
    await post("/__fake/economy?us=1&emerging=1");
    const who = pages.find(([as]) => as !== "guest")?.[0] ?? "owner";
    await post(`/__fake/today?role=${who}`);
    try {
      for (const [width, theme] of [[1440, "light"], [375, "dark"]] as const) {
        const context = await browser.newContext({ viewport: { width, height: width === 375 ? 812 : 900 }, hasTouch: width === 375 });
        await context.addInitScript((t) => localStorage.setItem("theme", t), theme);
        const page = await context.newPage();
        await page.route("**/api/economy/analysis**", (route) => (route.request().method() === "GET" ? route.fulfill({ json: IDLE }) : route.fulfill({ status: 405, json: {} })));
        let requests = 0;
        page.on("request", () => requests++);
        let signedIn = false;
        for (const [as, name, path] of pages) {
          const key = `${as}-${name}-${width}`;
          try {
            if (as !== "guest" && !signedIn) {
              await logIn(page);
              signedIn = true;
            }
            await open(page, path);
            const seen = await page.evaluate(read);
            writeFileSync(`${OUT}/${key}.txt`, seen.text);
            if (process.env.LOOK2_SHOTS) await page.screenshot({ path: `${OUT}/${key}.png`, fullPage: true });
            for (const link of seen.links) {
              const isInner = link.href.startsWith("/") || link.href.startsWith("#") || link.href.startsWith("?");
              const book = isInner ? inner : outer;
              book.set(link.href, [...(book.get(link.href) ?? []), `${key} "${link.text}"`]);
            }
            // a sentiment label keeps its reason in a tooltip: does the pointer (1440) or a finger's tap (375) show it?
            const chip = page.getByTestId("sentiment").filter({ visible: true }).first();
            let reason: string | null = null;
            if (await chip.count()) {
              try {
                if (width === 375) await chip.tap({ timeout: 3000 });
                else await chip.hover({ timeout: 3000 });
                await page.waitForTimeout(700);
                const shown = await page.locator('[data-slot="tooltip-content"]').filter({ visible: true }).count();
                reason = `${width === 375 ? "tapped" : "pointed at"}: the reason ${shown ? "is shown" : "IS NOT SHOWN"}`;
              } catch (error) {
                reason = `could not be tried: ${String(error).split("\n")[0].slice(0, 120)}`;
              }
              await open(page, path);
            }
            const controls: (Control & { pressed?: string })[] = seen.controls;
            const nameless = controls.filter((c) => c.shown && !c.name).map((c) => `${c.tag} #${c.index}`);
            if (width === 1440) {
              for (const control of controls) {
                if (!control.shown || control.disabled) continue;
                if (control.inForm || control.type === "submit" || NEVER_PRESS.test(control.name) || !["button", "summary"].includes(control.tag.split("[")[0]) && !control.tag.includes("[")) {
                  control.pressed = "not pressed (read from the code)";
                  continue;
                }
                const headerKey = `${control.tag}|${control.name}`;
                if (control.inHeader && pressedInHeader.has(headerKey)) {
                  control.pressed = "pressed on an earlier page";
                  continue;
                }
                if (control.inHeader) pressedInHeader.add(headerKey);
                try {
                  const target = page.locator(SELECTOR).nth(control.index);
                  const before = { url: page.url(), requests };
                  await page.evaluate(() => {
                    const w = window as unknown as { __changes: number; __watch?: MutationObserver };
                    w.__changes = 0;
                    w.__watch?.disconnect();
                    w.__watch = new MutationObserver((list) => (w.__changes += list.length));
                    w.__watch.observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true });
                  });
                  await target.click({ timeout: 3000 });
                  await page.waitForTimeout(500);
                  const changes = await page.evaluate(() => (window as unknown as { __changes?: number }).__changes ?? -1).catch(() => -1);
                  const moved = page.url() !== before.url;
                  const asked = requests - before.requests;
                  control.pressed = moved ? `address changed to ${page.url().replace(/^https?:\/\/[^/]+/, "")}` : changes !== 0 ? `page changed (${changes < 0 ? "a new page" : `${changes} changes`})` : asked > 0 ? `${asked} requests` : "NOTHING HAPPENED";
                  // back to the page as it was, so that the next control is the one that was listed
                  await open(page, path);
                } catch (error) {
                  control.pressed = `could not be pressed: ${String(error).split("\n")[0].slice(0, 120)}`;
                  await open(page, path).catch(() => {});
                }
              }
            }
            report[key] = { nameless, ...(reason ? { sentimentLabel: reason } : {}), controls: controls.filter((c) => c.shown).map((c) => `${c.tag}${c.type ? `(${c.type})` : ""} "${c.name}"${c.inForm ? " in a form" : ""}${c.handler ? " handler" : ""}${c.disabled ? " disabled" : ""}${c.chosen ? " (the chosen one)" : ""}${c.pressed ? ` → ${c.pressed}` : ""}`) };
          } catch (error) {
            report[key] = { error: String(error).slice(0, 300) };
          }
        }
        // every inner link once, as the same reader (the browser's own session)
        if (width === 375) {
          const answers: Record<string, string> = {};
          for (const href of inner.keys()) {
            if (href.startsWith("#") || href.startsWith("?")) {
              answers[href] = "a place on its own page (not asked for)";
              continue;
            }
            try {
              const response = await page.request.get(href, { maxRedirects: 5, timeout: 30_000 });
              const body = await response.text();
              const end = response.url().replace(/^https?:\/\/[^/]+/, "");
              answers[href] = `${response.status()}${end !== href ? ` at ${end}` : ""}${body.includes(NOT_FOUND) ? " NOT FOUND PAGE" : ""}`;
            } catch (error) {
              answers[href] = `ERROR ${String(error).split("\n")[0].slice(0, 120)}`;
            }
          }
          // the control: an address that does not exist must be told apart by the same test, or the test proves nothing
          const control = await page.request.get("/no-such-page-here", { maxRedirects: 5, timeout: 30_000 });
          report.linkControl = `${control.status()}${(await control.text()).includes(NOT_FOUND) ? " NOT FOUND PAGE" : ""}`;
          report.innerLinks = Object.fromEntries([...inner.entries()].map(([href, where]) => [href, { answer: answers[href], on: [...new Set(where)].slice(0, 6) }]));
          report.outerLinks = Object.fromEntries(
            [...outer.entries()].map(([href, where]) => {
              let verdict = "not a well-formed address";
              try {
                const url = new URL(href);
                verdict = url.protocol === "https:" ? "https, well formed" : `${url.protocol} (not https)`;
              } catch {}
              return [href, { verdict, on: [...new Set(where)].slice(0, 3) }];
            }),
          );
        }
        await context.close();
      }
    } finally {
      await post("/__fake/today?role=owner");
      await post("/__fake/economy");
      writeFileSync(`${OUT}/report-${group}.json`, JSON.stringify(report, null, 2));
    }
  });
}
