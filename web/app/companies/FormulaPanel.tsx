"use client";

// The formula of a figure, one press away (the owner's order of 2026-12-31, D-762): on a computer a panel beside the figure
// (lib/companies/place.ts), on a phone a sheet from below, over which the page is moved so that the pressed figure stays in sight. Closed by
// "Close", Escape, a press outside or a swipe down; the focus goes back to the figure and the page to its place. Top to bottom: the
// everyday name and the exact one, the result with its period; the formula as a fraction in words; the same with the company's
// figures; the parts, each of which opens its line in the report, its period and its filing; what the measure tells; the last
// periods; the notes, when there are any. All of it is lib/companies/formula.ts' reading of the definition the job calculates with.
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { lowered, type Drawn, type Filled, type Formula, type Op } from "@/lib/companies/formula";
import { linePath } from "@/lib/companies/line-path";
import { around, place, type Box, type Placed } from "@/lib/companies/place";
import type { Report } from "@/lib/companies/view";
import { cn } from "@/lib/utils";
import { ReportLine } from "./ReportLine";

export type Opened = { formula: Formula; period: string; result: string; parts: Filled[]; said?: string; notes: string[]; /** What was pressed. */ from: HTMLElement };

const SIGNS: Record<Op, string> = { "+": "+", "-": "−", "*": "×", "/": "÷" };
const BETTER = { high: "Higher is better.", low: "Lower is better.", none: "Whether higher is better depends on the company." };
const PHONE = "(max-width: 639px)";
const WIDTH = 420;

/** The formula as a drawing: a division is a real fraction, and a sum inside a product stands in brackets. `values`: the figures in
 *  place of the names. */
function Drawing({ tree, formula, values, inside = false, after = false }: { tree: Drawn; formula: Formula; values: Filled[] | null; /** In a product, or after a minus. */ inside?: boolean; /** Something stands before it. */ after?: boolean }) {
  const go = (one: Drawn, more: { inside?: boolean; after?: boolean } = {}) => <Drawing tree={one} formula={formula} values={values} {...more} />;
  if (tree.is === "number") return <span>{tree.value}</span>;
  if (tree.is === "part") {
    const text = values?.[tree.part].text;
    return text === undefined ? <span>{formula.parts[tree.part].label}</span> : <span className="font-semibold whitespace-nowrap">{after && text.startsWith("−") ? `(${text})` : text}</span>;
  }
  if (tree.is === "average") {
    return values ? (
      <span>
        ({go(tree.opening)} + {go(tree.closing, { after: true })}) ÷ 2
      </span>
    ) : (
      <span>Average of opening and closing {lowered(tree.what)}</span>
    );
  }
  if (tree.is === "root") {
    return (
      <span className="inline-flex items-center">
        <span className="sr-only">the root of {tree.steps} yearly steps of </span>
        <span aria-hidden="true" className="text-[1.6em] leading-none font-light"><sup className="text-[0.5em]">{tree.steps}</sup>√</span>
        <span aria-hidden="true" className="px-0.5">(</span>
        {go(tree.of)}
        <span aria-hidden="true" className="px-0.5">)</span>
      </span>
    );
  }
  if (tree.op === "/") {
    return (
      <span className="inline-flex max-w-full flex-col items-stretch text-center align-middle" data-fraction="">
        <span className="px-2 pb-1.5">{go(tree.left)}</span>
        <span aria-hidden="true" className="border-t border-foreground" />
        <span className="sr-only"> divided by </span>
        <span className="px-2 pt-1.5">{go(tree.right)}</span>
      </span>
    );
  }
  const sum = tree.op !== "*";
  const negative = tree.op === "-" && tree.left.is === "number" && tree.left.value === 0; // a line with a minus before it
  return (
    <span>
      {inside && sum ? "(" : ""}
      {negative ? null : <>{go(tree.left, { inside: !sum, after })} </>}
      {SIGNS[tree.op]} {go(tree.right, { inside: tree.op !== "+", after: true })}
      {inside && sum ? ")" : ""}
    </span>
  );
}

/** The same measure over the last periods: a small line, each point with its figure under it. */
function History({ history, period }: { history: Formula["history"]; period: string }) {
  const known = history.flatMap((h) => h.value ?? []);
  if (known.length < 2) return null;
  const [lo, hi, n] = [Math.min(...known), Math.max(...known), history.length];
  const points = history.map((h, i) => (h.value === null ? null : ([((i + 0.5) / n) * 100, 30 - ((h.value - lo) / (hi - lo || 1)) * 24] as const)));
  const quarters = history.some((h) => h.head.startsWith("Q"));
  return (
    <div className="flex flex-col gap-1" data-testid="formula-history">
      <span className="type-meta text-ink-2">The last {n} {quarters ? "quarters" : "years"}</span>
      <p className="sr-only">{history.map((h) => `${h.head}: ${h.text ?? "no figure"}`).join("; ")}.</p>
      <div className="relative h-9" aria-hidden="true">
        <svg viewBox="0 0 100 36" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
          <path d={linePath(points)} fill="none" stroke="var(--line-a)" strokeWidth={1.5} vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
        </svg>
        {points.map((p, i) => (p ? <span key={i} data-point="" className="absolute size-[6px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--line-a)]" style={{ left: `${p[0]}%`, top: `${(p[1] / 36) * 100}%` }} /> : null))}
      </div>
      <div aria-hidden="true" className={cn("grid text-center", n > 5 ? "text-[11px] leading-tight" : "type-meta")} style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
        {history.map((h) => (
          <span key={h.head} className="flex flex-col">
            <span className={cn("tabular-nums", h.name === period ? "font-semibold text-foreground" : "text-ink-2")}>{h.text ?? "none"}</span>
            {h.head.split(" ").map((word) => <span key={word} className="text-ink-2">{word}</span>)}
          </span>
        ))}
      </div>
    </div>
  );
}

function Parts({ opened: { formula, parts }, reports }: { opened: Opened; reports: Report[] }) {
  const [open, setOpen] = useState<number | null>(null);
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <span className="type-meta text-ink-2">The parts: press one for its source</span>
      <ul className="flex flex-col divide-y divide-[var(--rule)] border-y" data-testid="formula-parts">
        {parts.map((part, i) => {
          const { label, exact, how } = formula.parts[i];
          const said: [string, string | null][] = [["Exact name", exact], ["Line in the report", part.place], ["Calculated", part.place ? null : (part.made ?? how)], ["Period", part.period]];
          return (
            <li key={label}>
              <button type="button" aria-expanded={open === i} aria-controls={`${id}-${i}`} onClick={() => setOpen(open === i ? null : i)} className="flex min-h-11 w-full items-center justify-between gap-3 py-1.5 text-left hover:bg-ctl-hover">
                <span className="flex min-w-0 items-center gap-1.5">
                  <span aria-hidden="true" className={cn("inline-block w-3 shrink-0 text-ink-2", open === i && "rotate-90")}>
                    ›
                  </span>
                  <span>{label}</span>
                </span>
                <span className="font-semibold whitespace-nowrap tabular-nums">{part.text}</span>
              </button>
              <div id={`${id}-${i}`} hidden={open !== i} className="type-meta flex-col gap-1 pb-3 pl-[18px] text-ink-2 [&:not([hidden])]:flex" data-testid="formula-part">
                {said.map(([name, text]) => (text ? <span key={name}>{name}: <span className="break-words text-foreground">{text}</span></span> : null))}
                {part.reports.map((n) => <ReportLine key={n} report={reports[n]} />)}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Body({ opened, reports, title, close }: { opened: Opened; reports: Report[]; title: string; close: () => void }) {
  const { formula, period, result, parts, said, notes } = opened;
  const tree = formula.tree!;
  return (
    <div className="type-body flex flex-col gap-4 p-[var(--card-pad)] sm:p-[var(--card-pad-wide)]">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h2 id={title} className="type-card-title">
            {formula.short}
          </h2>
          {formula.label === formula.short ? null : <span className="type-meta text-ink-2" data-testid="formula-exact">{formula.label}</span>}
          <span className="type-figure tabular-nums" data-testid="formula-result">{result}</span>
          {said ? <span className="font-semibold" data-testid="formula-said">{said}</span> : null}
          <span className="type-meta text-ink-2">{period}</span>
        </div>
        <button type="button" onClick={close} className="inline-flex min-h-11 shrink-0 items-center rounded-ctl border border-ctl-border bg-ctl px-3 text-[13px] font-semibold hover:bg-ctl-hover sm:min-h-[var(--ctl-h-sm)]">
          Close
        </button>
      </div>
      <div className="flex flex-col items-center gap-4 rounded-ctl bg-[var(--hover)] px-3 py-4 text-center leading-snug" data-testid="formula-drawn">
        <div className="max-w-full" data-testid="formula-words">
          <Drawing tree={tree} formula={formula} values={null} />
        </div>
        <div className="flex max-w-full flex-wrap items-center justify-center gap-x-2 gap-y-1 tabular-nums" data-testid="formula-figures">
          <Drawing tree={tree} formula={formula} values={parts} />
          <span className="text-[17px] font-semibold whitespace-nowrap">{`= ${result}`}</span>
        </div>
        <span className="type-meta text-ink-2">Rounded for reading; calculated with the exact figures.</span>
      </div>
      <Parts opened={opened} reports={reports} />
      <p data-testid="formula-tells">
        {formula.tells ?? formula.words}{said ? null : ` ${BETTER[formula.better]}`}
      </p>
      <History history={formula.history} period={period} />
      {notes.length ? (
        <ul className="type-meta flex flex-col gap-1 border-t pt-3 text-ink-2" data-testid="formula-notes">
          {notes.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** What must stay in sight: the figure the panel is about, first, and its name, wherever of the two was pressed. */
function guarded({ from, period }: Pick<Opened, "from" | "period">): Box[] {
  const scope = from.closest("tr, [data-end], [data-picture], figure");
  const figure = [...(scope?.querySelectorAll<HTMLElement>("[data-figure]") ?? [])].find((el) => el.dataset.figure === period && (el.dataset.of === from.dataset.of));
  const name = scope?.matches("tr") ? scope.querySelector("th") : scope?.matches("figure") ? scope.querySelector("figcaption button") : scope;
  return [from, figure, name].flatMap((el) => (el && el.checkVisibility() ? [el.getBoundingClientRect()] : []));
}
/** Where the bars end that stay on top of the page: the site's own, and the line of sections once it is up there. `always`: as if it
 *  were, because the page is about to be moved. */
function barsEnd(always = false): number {
  const [bar, line] = ["header", "[data-section-line]"].map((s) => document.querySelector(s)?.getBoundingClientRect());
  const end = Math.max(0, bar?.bottom ?? 0);
  return line && (always || line.top <= end + 1) ? end + line.height : end;
}

/** Calls `settle` when the panel's body has another size. A part that opens makes it higher at once, and a ResizeObserver speaks only when the
 *  screen is drawn next: until then the panel would lie over the figure. */
function whenGrown(body: Element, settle: () => void): () => void {
  const size = new ResizeObserver(settle);
  const parts = new MutationObserver(settle);
  size.observe(body);
  parts.observe(body, { attributeFilter: ["hidden"], subtree: true });
  return () => {
    size.disconnect();
    parts.disconnect();
  };
}

type Frame = { opened: Opened; reports: Report[]; close: () => void };

/** A computer: a panel laid on the page beside the figure. It scrolls away with it, and the page stays in use. */
function Beside({ opened, reports, close }: Frame) {
  const box = useRef<HTMLDivElement | null>(null);
  const [at, setAt] = useState<(Placed & { width: number }) | null>(null);
  const title = useId();
  const settle = useCallback(() => {
    const el = box.current;
    if (!el) return;
    const width = Math.min(WIDTH, window.innerWidth - 32);
    // its own height, whatever it is held to now: the body's, and the border
    const height = (el.firstElementChild as HTMLElement).offsetHeight + 2;
    const found = place(guarded(opened), { width, height }, { width: document.documentElement.clientWidth, height: window.innerHeight, top: barsEnd() });
    const parent = (el.offsetParent ?? document.body).getBoundingClientRect();
    setAt({ left: found.left - parent.left, top: found.top - parent.top, maxHeight: found.maxHeight, width });
  }, [opened]);
  useLayoutEffect(() => {
    settle();
    // it grows when a part is opened: then it is placed again
    const done = whenGrown(box.current!.firstElementChild!, settle);
    window.addEventListener("resize", settle);
    return () => {
      done();
      window.removeEventListener("resize", settle);
    };
  }, [settle]);
  // only what is shown can take the focus: not before it has its place
  const placed = at !== null;
  useLayoutEffect(() => {
    if (placed) box.current?.focus({ preventScroll: true });
  }, [placed, opened]);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") return close();
      // Tab past either end leads back to the figure, not to whatever stands behind the panel in the page
      const el = box.current;
      if (e.key !== "Tab" || !el?.contains(document.activeElement)) return;
      const stops = [...el.querySelectorAll<HTMLElement>("button, a[href]")].filter((one) => one.checkVisibility());
      if (document.activeElement !== (e.shiftKey ? stops[0] : stops.at(-1)) && !(e.shiftKey && document.activeElement === el)) return;
      e.preventDefault();
      close();
    };
    const away = (e: FocusEvent) => e.target instanceof Node && !box.current?.contains(e.target) && !opened.from.contains(e.target) && close();
    // a press on the same figure closes it too, in the button itself (./Explain)
    const press = (e: MouseEvent) => e.target instanceof Node && !box.current?.contains(e.target) && !opened.from.contains(e.target) && close();
    document.addEventListener("keydown", key);
    document.addEventListener("focusin", away);
    document.addEventListener("click", press, true);
    return () => {
      document.removeEventListener("keydown", key);
      document.removeEventListener("focusin", away);
      document.removeEventListener("click", press, true);
    };
  }, [close, opened]);
  return (
    <div
      ref={box}
      role="dialog"
      tabIndex={-1}
      aria-labelledby={title}
      style={at ? { left: at.left, top: at.top, width: at.width, maxHeight: at.maxHeight } : { left: 0, top: 0, width: WIDTH, visibility: "hidden" }}
      className="absolute z-30 overflow-y-auto overscroll-contain rounded-panel border border-ctl-border bg-card text-foreground outline-none"
      data-formula-panel=""
      data-testid="formula-panel"
      data-shape="panel"
    >
      <Body opened={opened} reports={reports} title={title} close={close} />
    </div>
  );
}

/** A phone: a sheet from below. The page is moved under it so that the figure stays in sight above, and back when it closes. */
function Below({ opened, reports, close }: Frame) {
  const box = useRef<HTMLDialogElement | null>(null);
  const start = useRef<number | null>(null);
  const [pulled, setPulled] = useState(0);
  const title = useId();
  useLayoutEffect(() => {
    const el = box.current!;
    const { body } = document;
    const [before, room] = [window.scrollY, body.style.paddingBottom];
    let moved = before;
    const settle = () => {
      const whole = around(guarded(opened));
      el.style.maxHeight = `${Math.max(280, Math.min(window.innerHeight * 0.88, window.innerHeight - barsEnd(true) - (whole.bottom - whole.top) - 20))}px`;
      const by = Math.ceil(whole.bottom + 8 - (window.innerHeight - el.offsetHeight));
      if (by <= 0) return;
      // near the end of the page there is nothing left to scroll: room is added for as long as the sheet is open,
      // to what an earlier turn added
      const left = document.documentElement.scrollHeight - window.innerHeight - window.scrollY;
      if (left < by) body.style.paddingBottom = `${(parseFloat(getComputedStyle(body).paddingBottom) || 0) + by - left}px`;
      window.scrollBy(0, by);
      moved = window.scrollY;
    };
    el.showModal();
    settle();
    const done = whenGrown(el.lastElementChild!, settle);
    return () => {
      done();
      if (el.open) el.close();
      // back to where the reader was, unless he moved the page himself
      if (moved !== before && Math.abs(window.scrollY - moved) < 2) window.scrollTo(0, before);
      body.style.paddingBottom = room;
    };
  }, [opened]);
  return (
    <dialog
      ref={box}
      aria-labelledby={title}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => e.target === e.currentTarget && close()}
      style={{ transform: pulled ? `translateY(${pulled}px)` : undefined }}
      className="fixed inset-x-0 top-auto bottom-0 m-0 w-full max-w-none overflow-y-auto overscroll-contain rounded-t-panel border border-b-0 bg-card p-0 text-foreground outline-none backdrop:bg-[color-mix(in_srgb,var(--ink)_40%,transparent)]"
      data-formula-panel=""
      data-testid="formula-panel"
      data-shape="sheet"
    >
      {/* the handle: a swipe down on it closes the sheet */}
      <div
        className="sticky top-0 z-10 -mb-3 flex h-8 touch-none items-center justify-center bg-card"
        onTouchStart={(e) => { start.current = e.touches[0].clientY; }}
        onTouchMove={(e) => start.current !== null && setPulled(Math.max(0, e.touches[0].clientY - start.current))}
        onTouchEnd={() => {
          start.current = null;
          if (pulled > 80) close();
          else setPulled(0);
        }}
        data-testid="formula-handle"
      >
        <span aria-hidden="true" className="h-1 w-10 rounded-full bg-[var(--ctl-border)]" />
      </div>
      <Body opened={opened} reports={reports} title={title} close={close} />
    </dialog>
  );
}

export function FormulaPanel({ opened, reports, onClose }: { opened: Opened; reports: Report[]; onClose: () => void }) {
  const [phone] = useState(() => window.matchMedia(PHONE).matches);
  const Shape = phone ? Below : Beside;
  // the panel's shape is that of the screen it was opened on: when that changes, it closes
  useEffect(() => {
    const screen = window.matchMedia(PHONE);
    screen.addEventListener("change", onClose);
    return () => screen.removeEventListener("change", onClose);
  }, [onClose]);
  return <Shape opened={opened} reports={reports} close={onClose} />;
}

/** The small, quiet sign that a press opens a formula: a fraction. */
export function Sign() {
  return (
    <svg viewBox="0 0 10 12" className="ml-1.5 inline-block h-3 w-2.5 shrink-0 text-ink-3" aria-hidden="true" data-testid="formula-sign">
      <path d="M2.5,2 h5 M1,6 h8 M2.5,10 h5" fill="none" stroke="currentColor" strokeWidth={1.4} strokeLinecap="round" />
    </svg>
  );
}
