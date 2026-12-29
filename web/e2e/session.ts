// One sign-in for the checks that open a page of their own straight after it. The form is filled in once in a run of the
// test program; the session it gives is then handed to each new browser. The sign-in itself, and what follows it, is
// checked where it is the subject (e2e/site.spec.ts). Every form costs the login page and the whole home page, about 290
// times in a full run, and the browser checks have one time limit together.
import type { Page } from "@playwright/test";
import { TEST_EMAIL, TEST_PASSWORD } from "./fake-supabase";

let held: Awaited<ReturnType<ReturnType<Page["context"]>["cookies"]>> | null = null;

/** Signs the page's browser in. The page may still be empty afterwards: open what you check. */
export async function logIn(page: Page): Promise<void> {
  if (held) return page.context().addCookies(held);
  await page.goto("/login");
  await page.getByLabel("Email").fill(TEST_EMAIL);
  await page.getByLabel("Password").fill(TEST_PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
  held = await page.context().cookies();
}
