// The header's Signal mark while the site waits (owner's decision, 2026-12-15; design/DESIGN.md section 5, "Thinking"):
// it starts 150 ms after a tap on an in-app link or a pending button, never on a faster one, and always stops — when
// the address changes, when the button's wait ends (saved or refused), when the waiting component goes away, and at
// the latest 10 s after a tap that never changed the address. The skeleton half is CSS: e2e/nav-look.spec.ts.
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let path = "/markets";
vi.mock("next/navigation", () => ({
  usePathname: () => path,
  useSearchParams: () => new URLSearchParams(""),
}));

import { BusyWatch, HeaderMark } from "@/app/components/HeaderMark";
import PendingButton from "@/app/components/PendingButton";
import { SignalMark } from "@/app/components/SignalMark";

/** Where the plain link of this small header leads (a real page's link is next/link; the mark listens to any). */
const NEWS = "/news/global";

const Header = ({ saving = false, form = true }: { saving?: boolean; form?: boolean }) => (
  <>
    <HeaderMark />
    <BusyWatch />
    <h1>
      <SignalMark section="news" label="News" className="title-mark" />
    </h1>
    <a href={NEWS} onClick={(e) => e.preventDefault()}>News</a>
    <a href="/markets">Here</a>
    <a href="https://example.com/x" onClick={(e) => e.preventDefault()}>Outside</a>
    {form ? <PendingButton pending={saving} pendingText="Saving…">Save</PendingButton> : null}
  </>
);

const mark = () => document.querySelector("svg.mi-header-mark")!;
const thinking = () => mark().classList.contains("is-thinking");
const status = () => screen.getAllByRole("status").find((e) => e.classList.contains("sr-only"))!.textContent;
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const tap = (name: string) => act(() => screen.getByRole("link", { name }).click());

beforeEach(() => {
  vi.useFakeTimers();
  path = "/markets";
  window.history.replaceState(null, "", "/markets");
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("the header's mark on an in-app move", () => {
  it("starts 150 ms after the tap and stops when the address changes", () => {
    const { rerender } = render(<Header />);
    expect(thinking()).toBe(false);
    tap("News");
    wait(140);
    expect(thinking(), "not yet at 140 ms").toBe(false);
    wait(20);
    expect(thinking(), "running at 160 ms").toBe(true);
    expect(mark().getAttribute("aria-label")).toBe("Thinking");
    expect(status()).toBe("Loading…");
    expect(document.querySelector("svg.title-mark")!.classList.contains("is-thinking"), "the title's mark stays still").toBe(false);
    path = "/news/global";
    rerender(<Header />);
    expect(thinking(), "the page arrived").toBe(false);
    expect(status()).toBe("");
    expect(mark().getAttribute("aria-label")).toBe("Market Intel");
  });

  it("a move faster than 150 ms never starts it", () => {
    const { rerender } = render(<Header />);
    tap("News");
    wait(100);
    path = "/news/global";
    rerender(<Header />);
    wait(1000);
    expect(thinking()).toBe(false);
  });

  it("a move that never changes the address stops after 10 s at the latest", () => {
    render(<Header />);
    tap("News");
    wait(9_900);
    expect(thinking()).toBe(true);
    wait(200);
    expect(thinking()).toBe(false);
  });

  it("a link to the open page, a link to another site and a tap with Ctrl do not start it", () => {
    render(<Header />);
    act(() => void screen.getByRole("link", { name: "Here" }).dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true })));
    tap("Outside");
    act(() => void screen.getByRole("link", { name: "News" }).dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ctrlKey: true })));
    wait(1000);
    expect(thinking()).toBe(false);
  });
});

describe("the header's mark while a form is being saved", () => {
  it("runs with the pending button and stops when the wait ends, saved or refused", () => {
    const { rerender } = render(<Header />);
    rerender(<Header saving />);
    wait(100);
    expect(thinking()).toBe(false);
    wait(100);
    expect(thinking()).toBe(true);
    rerender(<Header saving={false} />); // the action answered — or was rejected: the flag drops either way
    expect(thinking()).toBe(false);
  });

  it("stops when the waiting component goes away (an error page took its place)", () => {
    const { rerender } = render(<Header saving />);
    wait(200);
    expect(thinking()).toBe(true);
    rerender(<Header form={false} />);
    expect(thinking()).toBe(false);
  });

  it("two waits at once: it stops only when both have ended", () => {
    const { rerender } = render(<Header saving />);
    tap("News");
    wait(200);
    expect(thinking()).toBe(true);
    rerender(<Header saving={false} />);
    expect(thinking(), "the move is still on its way").toBe(true);
    path = "/news/global";
    rerender(<Header />);
    expect(thinking()).toBe(false);
  });
});
