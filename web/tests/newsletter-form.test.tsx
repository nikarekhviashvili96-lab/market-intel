// PLAN-0007 T3, review F4: a page left open while the pause runs asks once more when the pause has ended, and not again.
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import GenerateNewsletter from "@/app/components/GenerateNewsletter";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const NOW = new Date("2027-01-14T12:00:00Z");
const PAUSED = { remaining: 2, reason: "cooldown", nextAt: "2027-01-14T12:20:00.000Z", latest: null, phase: null };
const OPEN = { ...PAUSED, reason: "ok", nextAt: null };
let state: object = PAUSED;
let asked = 0;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  [state, asked] = [PAUSED, 0];
  vi.stubGlobal("fetch", vi.fn(async () => { asked++; return new Response(JSON.stringify(state)); }));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const MINUTE = 60_000;

it("asks for the state again when the pause ends, once", async () => {
  const { getByTestId } = render(<GenerateNewsletter />);
  await pass(0);
  expect(getByTestId("generate-left").textContent).toBe("2 runs left today, both kinds · next at 16:20");
  await pass(19 * MINUTE);
  expect(asked, "nothing is asked while the pause runs").toBe(1);
  state = OPEN;
  await pass(2 * MINUTE);
  expect(asked).toBe(2);
  expect(getByTestId("generate-left").textContent).toBe("2 runs left today, both kinds");
  await pass(120 * MINUTE);
  expect(asked, "no loop").toBe(2);
});

it("an answer that still names the same moment is not asked for again and again", async () => {
  render(<GenerateNewsletter />);
  await pass(0);
  await pass(180 * MINUTE);
  expect(asked).toBe(2);
});

it("a page that is left asks nothing more", async () => {
  const { unmount } = render(<GenerateNewsletter />);
  await pass(0);
  unmount();
  expect(vi.getTimerCount(), "the timer is gone with the page").toBe(0);
  await pass(180 * MINUTE);
  expect(asked).toBe(1);
});
