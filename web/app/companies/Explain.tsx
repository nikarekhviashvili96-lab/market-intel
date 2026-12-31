"use client";

// A row's name or one of its figures, which a tap opens (SPEC-0026 REQ-2603, REQ-2615, REQ-2616): what the measure is, in the words of its stored
// definition, and for each period its value or the reason why there is none, the figures it was worked out from, and the reports
// they stand in with their dates and links. One native <dialog> for the page: focus moves in, Escape or a tap beside it closes it,
// and focus returns to the name. The reports come to the browser once, in the frame around the page.
// On a company's page a calculated measure opens its formula instead (./FormulaPanel); where that cannot be drawn, this window says why.
import { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from "react";
import type { Formula } from "@/lib/companies/formula";
import type { Detail, Report } from "@/lib/companies/view";
import { FormulaPanel, Sign, type Opened } from "./FormulaPanel";
import { ReportLine } from "./ReportLine";

export { ReportLine };

type Asked = { label: string; /** The exact name, where `label` is an everyday one. */ exact?: string; words: string; details: Detail[]; /** The period whose figure was tapped: it stands first. */ period?: string; /** The registry's name of the measure, where it is one of the whole company. */ measure?: string };
const Reports = createContext<Report[]>([]);
const Ask = createContext<(asked: Asked, from: HTMLElement) => void>(() => {});
const Formulas = createContext<Record<string, Formula>>({});
const NONE: Record<string, Formula> = {};

export function ExplainFrame({ reports, formulas = NONE, children }: { reports: Report[]; formulas?: Record<string, Formula>; children: React.ReactNode }) {
  const [asked, setAsked] = useState<(Asked & { /** Why its formula is not drawn. */ why?: string }) | null>(null);
  const [opened, setOpened] = useState<Opened | null>(null);
  const close = useCallback(() => {
    // the place goes back to the figure, unless another control has it by now
    const now = document.activeElement;
    if (opened && (!now || now === document.body || now.closest('[data-testid="formula-panel"]'))) opened.from.focus({ preventScroll: true });
    setOpened(null);
  }, [opened]);
  const ask = useCallback((one: Asked, from: HTMLElement) => {
    const formula = one.measure ? formulas[one.measure] : undefined;
    // a press on the name alone is about the newest period that has a value
    const period = one.period ?? one.details.find((d) => formula?.at[d.period])?.period;
    const at = period === undefined ? undefined : formula?.at[period];
    if (!formula || !period || !at || "why" in at) return setAsked({ ...one, why: at && "why" in at ? at.why : undefined });
    // a second press on the same figure closes it
    const notes = one.details.find((d) => d.period === period)?.notes ?? [];
    // why another period of the row has no figure is told here too: on the main view it waits behind the row's name
    const empty = one.details.filter((d) => d.empty).map((d) => `${d.period}: ${d.text.replace(/\.$/, "")}.`);
    setOpened((now) => (now?.from === from ? null : { formula, period, ...at, notes: [...notes, ...empty], from }));
  }, [formulas]);
  const box = useRef<HTMLDialogElement | null>(null);
  const title = useId();
  useEffect(() => {
    if (asked && !box.current?.open) box.current?.showModal();
  }, [asked]);
  return (
    <Reports value={reports}>
      <Formulas value={formulas}>
        <Ask value={ask}>{children}</Ask>
      </Formulas>
      {opened ? <FormulaPanel key={`${opened.formula.id} ${opened.period}`} opened={opened} reports={reports} onClose={close} /> : null}
      <dialog
        ref={box}
        aria-labelledby={title}
        onClose={() => setAsked(null)}
        onClick={(e) => e.target === e.currentTarget && box.current?.close()}
        className="m-auto max-h-[80dvh] w-[min(560px,calc(100vw-32px))] overflow-y-auto overscroll-contain rounded-panel border bg-card p-0 text-foreground backdrop:bg-[color-mix(in_srgb,var(--ink)_40%,transparent)] max-sm:mb-4"
        data-testid="explain"
      >
        {asked ? (
          <div className="type-body flex flex-col gap-3 p-[var(--card-pad)] leading-relaxed sm:p-[var(--card-pad-wide)]">
            <div className="flex items-start justify-between gap-3">
              <h2 id={title} className="type-card-title pt-2.5 sm:pt-1">
                {asked.label}
              </h2>
              <button type="button" onClick={() => box.current?.close()} className="inline-flex min-h-11 shrink-0 items-center rounded-ctl border border-ctl-border bg-ctl px-3 text-[13px] font-semibold hover:bg-ctl-hover sm:min-h-[var(--ctl-h-sm)]">
                Close
              </button>
            </div>
            {asked.exact ? <p className="type-meta -mt-2 text-ink-2" data-testid="explain-exact">{asked.exact}</p> : null}
            <p>{asked.words}</p>
            {asked.why ? <p className="text-ink-2" data-testid="explain-why">{asked.why}</p> : null}
            <ul className="flex flex-col divide-y divide-[var(--rule)] border-t">
              {[...asked.details.filter((d) => d.period === asked.period), ...asked.details.filter((d) => d.period !== asked.period)].map((d) => (
                <li key={d.period} className="flex flex-col gap-1 py-3 last:pb-0" data-testid="explain-period">
                  <span className="type-meta text-ink-2">{d.period}</span>
                  <span className={d.empty ? "text-ink-2" : "font-semibold"}>{d.text}</span>
                  {d.from.length ? (
                    <span className="type-meta flex flex-col gap-0.5 text-ink-2" data-testid="explain-from">
                      Worked out from:
                      {d.from.map(([line, value]) => (
                        <span key={line} className="flex justify-between gap-4">
                          <span>{line}</span>
                          <span className="text-right whitespace-nowrap">{value}</span>
                        </span>
                      ))}
                    </span>
                  ) : null}
                  {d.notes.map((note) => (
                    <span key={note} className="type-meta text-ink-2">
                      {note}
                    </span>
                  ))}
                  <Links reports={d.reports} />
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </dialog>
    </Reports>
  );
}

function Links({ reports }: { reports: number[] }) {
  const all = useContext(Reports);
  return reports.map((i) => (
    <span key={i} className="type-meta">
      <ReportLine report={all[i]} />
    </span>
  ));
}

/** A figure that a tap opens: the window of its row, with this figure's period first. `className` gives it its look and its room
 *  for a finger; what it shows are its children, and `shown` is their text: the spoken name holds it beside the whole figure, so
 *  that a reader who speaks what he sees reaches it. Without `shown` the children are the name (a large figure says its own). */
export function FigureButton({ label, exact, measure, words, details, period, shown, className, children, ...rest }: Asked & { shown?: string; className?: string; children: React.ReactNode; "data-testid"?: string }) {
  const ask = useContext(Ask);
  const whole = details.find((d) => d.period === period)?.text ?? "";
  const name = shown === undefined ? undefined : `${label}${period ? `, ${period}` : ""}: ${whole}${whole.includes(shown) ? "" : `, ${shown}`}`;
  return (
    <button type="button" aria-haspopup="dialog" aria-label={name} onClick={(e) => ask({ label, exact, measure, words, details, period }, e.currentTarget)} className={className} data-figure={period ?? ""} data-of={measure} {...rest}>
      {children}
    </button>
  );
}

export function ExplainButton({ label, exact, measure, words, details }: Asked) {
  const ask = useContext(Ask);
  return (
    <button
      type="button"
      aria-haspopup="dialog"
      onClick={(e) => ask({ label, exact, measure, words, details }, e.currentTarget)}
      data-of={measure}
      className="inline-flex min-h-11 items-center text-left font-medium normal-nums text-foreground underline decoration-ctl-border decoration-dotted underline-offset-4 hover:decoration-solid sm:min-h-9"
    >
      <span>
        {label}
        <FormulaSign measure={measure} />
      </span>
    </button>
  );
}

/** Beside a measure whose formula a press opens; nothing beside every other one. */
export function FormulaSign({ measure }: { measure?: string }) {
  return useContext(Formulas)[measure ?? ""]?.tree ? <Sign /> : null;
}
