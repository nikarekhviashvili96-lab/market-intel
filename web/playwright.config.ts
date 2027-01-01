// Browser checks (PLAN-0001 T8): the production build, served on 127.0.0.1:3100, talking to the fake Supabase of
// e2e/fake-supabase.ts — never to the live project. Chromium only (approved), a phone-sized screen by default.
import { randomBytes } from "node:crypto";
import { defineConfig, devices } from "@playwright/test";
import { E2E_REVALIDATE_VALUE, E2E_SITE_PORT, E2E_SITE_URL, FAKE_URL } from "./e2e/fake-supabase";

// The port: E2E_SITE_PORT in the environment, 3100 without it (e2e/fake-supabase.ts reads it, and E2E_FAKE_PORT).
export const SITE_URL = E2E_SITE_URL;

export default defineConfig({
  testDir: "./e2e",
  outputDir: "./test-results",
  fullyParallel: false,
  workers: 1,
  forbidOnly: true,
  retries: 0,
  reporter: [["list"], ["./e2e/failure-lines.ts"]], // the second prints each failure's first line last (D-086)
  globalSetup: "./e2e/global-setup.ts",
  use: {
    baseURL: SITE_URL,
    ...devices["iPhone 13"],
    browserName: "chromium",
    viewport: { width: 375, height: 812 },
  },
  webServer: {
    command: `npx next build && npx next start -H 127.0.0.1 -p ${E2E_SITE_PORT}`,
    url: `${SITE_URL}/login`,
    timeout: 300_000,
    reuseExistingServer: false,
    env: {
      NEXT_PUBLIC_SUPABASE_URL: FAKE_URL,
      NEXT_PUBLIC_SUPABASE_ANON_KEY: "fake-publishable-key",
      // the add flow's outside calls (Yahoo search and quote, NBG's rate of the day) go to the fake too: no network
      E2E_YAHOO_BASE_URL: `${FAKE_URL}/yahoo`,
      E2E_NBG_BASE_URL: `${FAKE_URL}/nbg`,
      // D-065: Kenneth French's factor library (the Performance tab's factor exposure)
      E2E_FRENCH_BASE_URL: `${FAKE_URL}/yahoo/french`,
      // ADR-0104, the cross-request cache: the revalidate endpoint is on with a made-up bearer value (the fake calls
      // it whenever a check switches its data), and each run gets entries of its own — `.next/cache` outlives a run
      REVALIDATE_TOKEN: E2E_REVALIDATE_VALUE,
      E2E_CACHE_RUN: String(Date.now()),
      // no start token, whatever the machine holds: no browser check can ever start a run on GitHub (PLAN-0017 T9)
      GITHUB_DISPATCH_TOKEN: "",
      // PLAN-0018 T4: the valuation block stands on these invented companies alone. Its base value is made anew for each run and
      // signs nothing: the browser checks answer the calculation themselves (e2e/companies-valuation.spec.ts)
      VALUATION_COMPANIES: "ZZFORG,ZZLOSS,ZZMILL",
      VALUATION_BASE_KEY: randomBytes(32).toString("base64"),
      // the deployment's own address, as the host names it: without it the routes of the valuation refuse every request (ownOrigin)
      VERCEL_URL: `127.0.0.1:${E2E_SITE_PORT}`,
      VERCEL_BRANCH_URL: `localhost:${E2E_SITE_PORT}`, // the framework writes this machine's name so in a request's address
    },
  },
});
