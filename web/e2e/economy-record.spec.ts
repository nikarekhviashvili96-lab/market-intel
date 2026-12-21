// SPEC-0017 AC-1703 / PLAN-0004 T1 — the "before" record. The two OLD pages (/markets/us-economy, /markets/georgia)
// are read as owner and as viewer, on an ordinary day and on a late one (e2e/economy-record.ts STATES), and what they
// show is compared with the committed record, tests/fixtures/economy-before.json. The record was written once, from
// the old pages, before any page was moved (2026-12-21); it is the yardstick for the new pages and is not written
// again. (Writing it needed ECONOMY_RECORD=write; a run without it only compares.)
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { collect, enter, items, leave, missing, OLD_PAGES, open, shape, STATE_NAMES, type OldPage, type PageRecord, type StateName } from "./economy-record";
import { TEST_EMAIL, TEST_PASSWORD } from "./fake-supabase";

const FIXTURE = path.resolve(__dirname, "../tests/fixtures/economy-before.json");
type Before = { note: string; states: Record<StateName, Record<OldPage, PageRecord>> };

test.afterEach(leave);

test("the old pages show what the record of 2026-12-21 holds — owner and viewer, an ordinary day and a late one", async ({ page }) => {
  test.setTimeout(300_000);
  await page.goto("/login");
  await page.getByLabel("Email").fill(TEST_EMAIL);
  await page.getByLabel("Password").fill(TEST_PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));

  const now = {} as Before["states"];
  for (const state of STATE_NAMES) {
    await enter(state);
    now[state] = {} as Record<OldPage, PageRecord>;
    for (const old of OLD_PAGES) {
      await open(page, old);
      now[state][old] = shape(await collect(page));
    }
  }

  if (process.env.ECONOMY_RECORD === "write") {
    expect(existsSync(FIXTURE), "the record exists already: it is written once and never again").toBe(false);
    mkdirSync(path.dirname(FIXTURE), { recursive: true });
    const note =
      "SPEC-0017 AC-1703: what /markets/us-economy and /markets/georgia showed before the move, read by e2e/economy-record.spec.ts from the sample data on 2026-12-21. Written once; never regenerated. Texts are kept as shapes (digits '#', month names 'Mon', no signs): the sample data moves with the calendar.";
    writeFileSync(FIXTURE, `${JSON.stringify({ note, states: now }, null, 1)}\n`);
    return;
  }

  const before = (JSON.parse(readFileSync(FIXTURE, "utf-8")) as Before).states;
  for (const state of STATE_NAMES) {
    for (const old of OLD_PAGES) {
      const was = items(before[state][old]);
      const is = items(now[state][old]);
      expect(missing(was, is), `${old} as ${state}: in the record, not on the page`).toEqual([]);
      expect(missing(is, was), `${old} as ${state}: on the page, not in the record`).toEqual([]);
    }
  }
});
