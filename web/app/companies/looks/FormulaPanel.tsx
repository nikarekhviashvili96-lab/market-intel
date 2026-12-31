"use client";

// The formula of a ratio, one press away (the owner's order of 2026-12-31, points 2 and 3; PICTURES ONLY, D-762). One component:
// on a computer a panel beside the figure, on a phone a sheet from below; closed with a press outside, Esc or a swipe down. The
// page does not move: the panel is laid over it. Top to bottom: the name and the result with the period; the formula as a fraction
// in words; the same fraction with the company's figures; the parts, each of which opens its line in the report, its period and
// the link to the filing; one sentence; the last five years; a note when there is one. Everything shown is lib/companies/formula.ts'
// reading of the definition the job calculates with.
import { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import type { Drawn, Formula, Op } from "@/lib/companies/formula";
import type { Report } from "@/lib/companies/view";
import { cn } from "@/lib/utils";
import { ReportLine } from "../Explain";

/** What the panel shows of one ratio: the formula, the reports of its parts in the page's own list, and what is said beside it. */
export type Opened = { formula: Formula; reports: Record<string, Report>; tells: string | null; notes: string[] };
type Ask = (id: string, from: HTMLElement) => void;
const Asking = createContext<Ask>(() => {});

const SIGNS: Record<Op, string> = { "+": "+", "-": "−", "*": "×", "/": "÷" };
const BETTER = { high: "Higher is better.", low: "Lower is better.", none: "Whether higher is better depends on the company." };
const WIDTH = 420;

/** The formula as a drawing: a division at the top is a real fraction; a sum inside a product stands in brackets. */
function Fraction({ tree, formula, figures, inside = false }: { tree: Drawn; formula: Formula; figures: boolean; inside?: boolean }) {
  const text = (n: number) => (figures ? formula.parts[n].text : formula.parts[n].label);
  if (tree.is === "number") return <span>{tree.value}</span>;
  if (tree.is === "part") return <span className={figures ? "font-semibold whitespace-nowrap" : undefined}>{text(tree.part)}</span>;
  if (tree.is === "average") {
    return figures ? (
      <span>
        (<span className="font-semibold whitespace-nowrap">{text(tree.opening)}</span> + <span className="font-semibold whitespace-nowrap">{text(tree.closing)}</span>) ÷ 2
      </span>
    ) : (
      <span>Average of opening and closing {tree.label.charAt(0).toLowerCase() + tree.label.slice(1)}</span>
    );
  }
  if (tree.op === "/") {
    return (
      <span className="inline-flex max-w-full flex-col items-stretch text-center align-middle" data-fraction="">
        <span className="px-2 pb-1.5">
          <Fraction tree={tree.left} formula={formula} figures={figures} />
        </span>
        <span aria-hidden="true" className="border-t border-foreground" />
        <span className="sr-only"> divided by </span>
        <span className="px-2 pt-1.5">
          <Fraction tree={tree.right} formula={formula} figures={figures} />
        </span>
      </span>
    );
  }
  const sum = tree.op === "+" || tree.op === "-";
  return (
    <span>
      {inside && sum ? "(" : ""}
      <Fraction tree={tree.left} formula={formula} figures={figures} inside={!sum} /> {SIGNS[tree.op]} <Fraction tree={tree.right} formula={formula} figures={figures} inside={!sum || tree.op === "-"} />
      {inside && sum ? ")" : ""}
    </span>
  );
}

/** The last five years as a small line, each year with its figure under it. */
function History({ formula }: { formula: Formula }) {
  const known = formula.history.flatMap((h) => h.value ?? []);
  const [lo, hi] = [Math.min(...known), Math.max(...known)];
  const n = formula.history.length;
  const x = (i: number) => ((i + 0.5) / n) * 100;
  const y = (v: number) => 30 - ((v - lo) / (hi - lo || 1)) * 24;
  const points = formula.history.map((h, i) => (h.value === null ? null : ([x(i), y(h.value)] as const)));
  const d = points.map((p, i) => (p ? `${points[i - 1] ? "L" : "M"}${p[0].toFixed(2)},${p[1].toFixed(2)}` : "")).join(" ").trim();
  return (
    <div className="flex flex-col gap-1" data-testid="formula-history">
      <span className="type-meta text-ink-2">The last {n === 1 ? "year" : `${n} years`}</span>
      <p className="sr-only">{formula.history.map((h) => `${h.head}: ${h.text ?? "no figure"}`).join("; ")}.</p>
      <div className="relative h-9" aria-hidden="true">
        <svg viewBox="0 0 100 36" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
          <path d={d} fill="none" stroke="var(--line-a)" strokeWidth={1.5} vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
        </svg>
        {points.map((p, i) => (p ? <span key={i} className="absolute size-[6px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--line-a)]" style={{ left: `${p[0]}%`, top: `${(p[1] / 36) * 100}%` }} /> : null))}
      </div>
      <div aria-hidden="true" className="type-meta grid text-center" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
        {formula.history.map((h, i) => (
          <span key={h.head} className="flex flex-col">
            <span className={cn("tabular-nums", i === n - 1 ? "font-semibold text-foreground" : "text-ink-2")}>{h.text ?? "–"}</span>
            <span className="text-ink-3">{h.head}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

function Parts({ opened: { formula, reports } }: { opened: Opened }) {
  const [open, setOpen] = useState<number | null>(null);
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <span className="type-meta text-ink-2">The parts: press one for its source</span>
      <ul className="flex flex-col divide-y divide-[var(--rule)] border-y" data-testid="formula-parts">
        {formula.parts.map((part, i) => (
          <li key={part.label}>
            <button type="button" aria-expanded={open === i} aria-controls={`${id}-${i}`} onClick={() => setOpen(open === i ? null : i)} className="flex min-h-11 w-full items-center justify-between gap-3 py-1.5 text-left hover:bg-ctl-hover">
              <span className="flex min-w-0 items-center gap-1.5">
                <span aria-hidden="true" className={cn("inline-block w-3 shrink-0 text-ink-2", open === i && "rotate-90")}>
                  ›
                </span>
                <span>{part.label}</span>
              </span>
              <span className="font-semibold whitespace-nowrap tabular-nums">{part.text}</span>
            </button>
            <div id={`${id}-${i}`} hidden={open !== i} className="type-meta flex flex-col gap-1 pb-3 pl-[18px] text-ink-2" data-testid="formula-part">
              <span>{part.kind === "line" ? "Line in the report" : "Calculated"}: <span className="break-words text-foreground">{part.kind === "line" ? part.place : part.how}</span></span>
              <span>Period: <span className="text-foreground">{part.period}</span></span>
              {part.documents.flatMap((document) => (reports[document] ? [<ReportLine key={document} report={reports[document]} />] : []))}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Body({ opened, title, close }: { opened: Opened; title: string; close: () => void }) {
  const { formula, tells, notes } = opened;
  return (
    <div className="type-body flex flex-col gap-4 p-[var(--card-pad)] pt-2 sm:p-[var(--card-pad-wide)]">
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-0.5">
          <h2 id={title} className="type-card-title">
            {formula.label}
          </h2>
          <span className="type-figure tabular-nums" data-testid="formula-result">{formula.result}</span>
          <span className="type-meta text-ink-2">{formula.period}</span>
        </div>
        <button type="button" onClick={close} className="inline-flex min-h-11 shrink-0 items-center rounded-ctl border border-ctl-border bg-ctl px-3 text-[13px] font-semibold hover:bg-ctl-hover sm:min-h-[var(--ctl-h-sm)]">
          Close
        </button>
      </div>
      <div className="flex flex-col items-center gap-4 rounded-ctl bg-[var(--hover)] px-3 py-4 text-center leading-snug" data-testid="formula-drawn">
        <div data-testid="formula-words">
          <Fraction tree={formula.tree} formula={formula} figures={false} />
        </div>
        <div className="flex max-w-full flex-wrap items-center justify-center gap-x-2 gap-y-1" data-testid="formula-figures">
          <Fraction tree={formula.tree} formula={formula} figures />
          <span className="text-[17px] font-semibold whitespace-nowrap">{`= ${formula.result}`}</span>
        </div>
      </div>
      <Parts opened={opened} />
      <p data-testid="formula-tells">
        {tells ?? formula.words} {BETTER[formula.better]}
      </p>
      <History formula={formula} />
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

export function FormulaFrame({ formulas, children }: { formulas: Record<string, Opened>; children: React.ReactNode }) {
  const [asked, setAsked] = useState<{ id: string; from: HTMLElement; phone: boolean } | null>(null);
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);
  const [pulled, setPulled] = useState(0);
  const box = useRef<HTMLDialogElement | null>(null);
  const start = useRef<number | null>(null);
  const title = useId();
  const close = useCallback(() => box.current?.close(), []);
  const ask = useCallback<Ask>((id, from) => {
    if (formulas[id]) setAsked({ id, from, phone: window.matchMedia("(max-width: 639px)").matches });
  }, [formulas]);

  // a phone: a sheet over the page, with its veil; a computer: a panel beside the figure, and the page stays in use
  useLayoutEffect(() => {
    const el = box.current;
    if (!asked || !el) return;
    if (el.open) el.close();
    if (asked.phone) {
      el.showModal();
      return;
    }
    el.show();
    // beside the figure itself: in a row as wide as the page the name stays in sight at its other end
    const [from, own] = [(asked.from.querySelector("[data-key]") ?? asked.from).getBoundingClientRect(), el.getBoundingClientRect()];
    const right = from.right + 12 + own.width <= window.innerWidth - 16;
    const left = right ? from.right + 12 : Math.max(16, from.left - 12 - own.width);
    const top = Math.max(16, Math.min(from.top, window.innerHeight - own.height - 16));
    // laid on the page, not on the screen: it scrolls away with its figure
    const parent = (el.offsetParent ?? document.body).getBoundingClientRect();
    setAt({ left: left - parent.left, top: top - parent.top });
    el.focus({ preventScroll: true });
  }, [asked]);
  useEffect(() => {
    if (!asked || asked.phone) return;
    const key = (e: KeyboardEvent) => e.key === "Escape" && close();
    const press = (e: PointerEvent) => {
      const on = e.target as Node;
      if (!box.current?.contains(on) && !(on instanceof Element && on.closest("[data-formula]"))) close();
    };
    document.addEventListener("keydown", key);
    document.addEventListener("pointerdown", press);
    return () => {
      document.removeEventListener("keydown", key);
      document.removeEventListener("pointerdown", press);
    };
  }, [asked, close]);

  const opened = asked ? formulas[asked.id] : null;
  return (
    <Asking value={ask}>
      {children}
      <dialog
        ref={box}
        tabIndex={-1}
        aria-labelledby={title}
        onClose={() => {
          asked?.from.focus({ preventScroll: true });
          setAsked(null);
          setAt(null);
          setPulled(0);
        }}
        onClick={(e) => asked?.phone && e.target === e.currentTarget && close()}
        style={asked?.phone ? { transform: pulled ? `translateY(${pulled}px)` : undefined } : { left: at?.left ?? 0, top: at?.top ?? 0, width: WIDTH, visibility: at ? undefined : "hidden" }}
        className={cn(
          "overflow-y-auto overscroll-contain border bg-card p-0 text-foreground outline-none",
          asked?.phone
            ? "fixed inset-x-0 top-auto bottom-0 m-0 max-h-[88dvh] w-full max-w-none rounded-t-panel border-b-0 backdrop:bg-[color-mix(in_srgb,var(--ink)_40%,transparent)]"
            : "absolute z-20 m-0 max-h-[calc(100dvh-32px)] rounded-panel",
        )}
        data-testid="formula-panel"
        data-shape={asked?.phone ? "sheet" : "panel"}
      >
        {opened && asked ? (
          <>
            {asked.phone ? (
              // the handle: a swipe down on it closes the sheet
              <div
                className="flex h-7 touch-none items-center justify-center"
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
            ) : null}
            <Body opened={opened} title={title} close={close} />
          </>
        ) : null}
      </dialog>
    </Asking>
  );
}

/** The small, quiet sign that a formula can be opened: a fraction. */
export function FormulaSign() {
  return (
    <svg viewBox="0 0 10 12" className="inline-block h-3 w-2.5 shrink-0 text-ink-3" aria-hidden="true" data-testid="formula-sign">
      <path d="M2.5,2 h5 M1,6 h8 M2.5,10 h5" fill="none" stroke="currentColor" strokeWidth={1.4} strokeLinecap="round" />
    </svg>
  );
}

/** The name of a ratio and its figure: one button that opens the formula. */
export function FormulaButton({ id, className, children }: { id: string; className?: string; children: React.ReactNode }) {
  const ask = useContext(Asking);
  return (
    <button type="button" aria-haspopup="dialog" onClick={(e) => ask(id, e.currentTarget)} className={className} data-formula={id}>
      {children}
      <span className="sr-only">, show the formula</span>
    </button>
  );
}
