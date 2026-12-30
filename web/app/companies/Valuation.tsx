"use client";

// The block "Valuation" of a company's page (SPEC-0027 REQ-2703 to REQ-2705, REQ-2712, REQ-2714, REQ-2716, REQ-2717; PLAN-0018 T4, T5):
// the method with its reason, what weakens the values, Bear, Base and Bull beside the stored close, and four sliders. It asks for one
// calculation when it opens and one after each change; it calculates, rounds and stores nothing. Every figure is the engine's text.
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { SectionCard } from "@/app/components/SectionCard";
import { buttonClass } from "@/app/portfolio/ui";
import { askValuation, CASES, type Case, type Mine, type Valuation } from "@/lib/companies/valuation";
import { mineOf, nothingMine, readAddress, SLIDERS, withMine, writeAddress, type Slider } from "@/lib/companies/valuation-address";
import { places } from "@/lib/companies/valuation-picture";
import { CASE_NAMES, dollars, lastYear, noValue, SAY, SLIDER_NAMES, warningLines } from "@/lib/companies/valuation-words";
import { cn } from "@/lib/utils";
import ValuationBehind from "./ValuationBehind";
import ValuationSlider from "./ValuationSlider";

const TEXT = "type-body max-w-3xl max-sm:px-3";
const MOST_WARNINGS = 3;

/** The refusals that say "no" to a value, not those that name what is missing: "case: sentence". */
const hard = ({ refusals }: Valuation): string[] => refusals.filter(({ sentence }) => !/ is missing$/.test(sentence)).map((one) => `${one.case}: ${one.sentence}`);
type Change = { slider: Slider; which: Case; value: string };
/** `change` null: the refused value stands in the address. */
type Refused = { change: Change | null; sentences: string[] };
type State = {
  phase: "asking" | "ready" | "failed";
  why: string;
  /** The values asked for last. */
  mine: Mine;
  /** The last accepted answer; the first state of a page has none. */
  shown: Valuation | null;
  refused: Refused | null;
};

function write(mine: Mine, which: Case) {
  const { pathname, search, hash } = window.location;
  const next = writeAddress(search, mine, which);
  if (next !== search) window.history.replaceState(null, "", pathname + next + hash);
}

function useValuation(company: string) {
  const [state, setState] = useState<State>({ phase: "asking", why: "", mine: {}, shown: null, refused: null });
  const [which, setWhich] = useState<Case>("base");
  const [wrong, setWrong] = useState<string[]>([]);
  const last = useRef<{ stop: AbortController | null; accepted: Mine; shown: Valuation | null; which: Case }>({ stop: null, accepted: {}, shown: null, which: "base" });

  const ask = useCallback(async (mine: Mine, change: Change | null) => {
    const now = last.current;
    now.stop?.abort();
    const stop = (now.stop = new AbortController());
    setState((s) => ({ ...s, phase: "asking", mine, refused: null }));
    /** null: a newer change took over, or it failed and the page says so with no number left on it. */
    const get = async (values: Mine): Promise<Valuation | null> => {
      const answer = await askValuation(company, values, stop.signal);
      if (stop.signal.aborted) return null;
      if (answer.ok) return answer.valuation;
      now.shown = null;
      setState((s) => ({ ...s, phase: "failed", why: answer.why, shown: null }));
      return null;
    };
    const got = await get(mine);
    if (!got) return;
    if (!nothingMine(mine) && hard(got).length) {
      // held against what stood before; values that came with the address, against the company's own suggestions
      const first = now.shown === null;
      const before = now.shown ?? (await get({}));
      if (!before) return;
      const known = hard(before);
      const fresh = hard(got).filter((one) => !known.includes(one));
      if (fresh.length) {
        if (first) now.accepted = {};
        now.shown = before;
        setState({ phase: "ready", why: "", mine: now.accepted, shown: before, refused: { change, sentences: [...new Set(fresh.map((one) => one.slice(one.indexOf(": ") + 2)))] } });
        return;
      }
    }
    now.shown = got;
    now.accepted = mine;
    write(mine, now.which);
    setState({ phase: "ready", why: "", mine, shown: got, refused: null });
  }, [company]);

  useEffect(() => {
    const now = last.current;
    const from = readAddress(window.location.search);
    now.which = from.which;
    // the address is the browser's own: it is known only once the page stands there
    setWhich(from.which); // eslint-disable-line react-hooks/set-state-in-effect
    setWrong(from.wrong);
    void ask(from.mine, null);
    return () => now.stop?.abort();
  }, [ask]);

  return {
    ...state,
    which,
    wrong,
    choose: (of: Case) => {
      last.current.which = of;
      setWhich(of);
      write(last.current.accepted, of);
    },
    change: (slider: Slider, value: string | null) => {
      setWrong([]);
      void ask(withMine(state.mine, slider, which, value), { slider, which, value: value ?? "" });
    },
    returnAll: () => void ask({}, null),
    again: () => void ask(state.mine, null),
  };
}

export default function ValuationBlock({ company }: { company: string }) {
  const v = useValuation(company);
  const [open, setOpen] = useState(false);
  const panel = useId();
  const { shown, phase, which } = v;
  const waiting = phase === "asking";
  return (
    <SectionCard label={SAY.title} title={SAY.title}>
      <div className="flex flex-col gap-5" data-testid="valuation" data-phase={phase} aria-busy={waiting}>
        {v.wrong.length ? (
          <p className={cn(TEXT, "text-down-text")} role="alert" data-testid="valuation-address">
            {SAY.address(v.wrong)}
          </p>
        ) : null}
        {v.refused && !v.refused.change ? (
          <p role="alert" className={cn(TEXT, "text-down-text")} data-testid="valuation-refused">
            {SAY.address(v.refused.sentences.map((one) => one.replace(/\.$/, "")))}
          </p>
        ) : null}
        {shown ? <Method valuation={shown} /> : null}
        {shown?.cases ? <Weak valuation={shown} /> : null}
        {shown?.cases ? <Values valuation={shown} old={waiting} /> : null}
        <p role="status" className={cn("type-body text-ink-2 max-sm:px-3", !waiting && "sr-only")} data-testid="valuation-status">
          {waiting ? `${SAY.asking}${shown ? ` ${SAY.old}` : ""}` : ""}
        </p>
        {phase === "failed" ? (
          <div className="flex flex-wrap items-center gap-3 max-sm:px-3" role="alert" data-testid="valuation-failed">
            <p className="type-body">{SAY.failed(v.why)}</p>
            <button type="button" onClick={v.again} className={buttonClass("outline")}>
              {SAY.again}
            </button>
          </div>
        ) : null}
        {shown?.cases ? (
          <>
            <Sliders v={v} cases={shown.cases} />
            <div className="flex flex-col gap-4 border-t pt-4">
              <button type="button" aria-expanded={open} aria-controls={panel} onClick={() => setOpen(!open)} className={buttonClass("outline", "self-start max-sm:mx-3")} data-testid="valuation-assumptions">
                {SAY.assumptions}
              </button>
              <div id={panel} hidden={!open}>
                {open ? <ValuationBehind which={which} answer={shown.cases[which]} warnings={shown.warnings} /> : null}
              </div>
            </div>
          </>
        ) : null}
      </div>
    </SectionCard>
  );
}

function Method({ valuation: { kind, cases, refusals } }: { valuation: Valuation }) {
  return (
    <p className={TEXT} data-testid="valuation-method">
      {cases && kind.recommended ? (
        <>
          <span className="font-semibold">
            {SAY.recommended}: {kind.recommended}.
          </span>{" "}
          <span className="text-ink-2">{kind.sentence}</span>
        </>
      ) : (
        (refusals.at(0)?.sentence ?? kind.sentence)
      )}
    </p>
  );
}

/** Weak ground, above the values: at most three lines, the rest behind "N more", and the sentence on an unusual last year. */
function Weak({ valuation }: { valuation: Valuation }) {
  const [all, setAll] = useState(false);
  const lines = warningLines(valuation);
  const rest = lines.length - MOST_WARNINGS;
  const far = lastYear(valuation);
  if (!lines.length && !far) return null;
  return (
    <div className="flex flex-col gap-3 max-sm:px-3">
      {lines.length ? (
        <div className="max-w-3xl rounded-ctl bg-soft px-4 py-3" data-testid="valuation-warnings">
          <h3 className="type-meta font-semibold text-ink-2">{SAY.before}</h3>
          <ul className="type-body mt-1.5 flex list-disc flex-col gap-1.5 pl-4">
            {(all ? lines : lines.slice(0, MOST_WARNINGS)).map((one) => (
              <li key={one} className="break-words" data-testid="valuation-warning">
                {one}
              </li>
            ))}
          </ul>
          {rest > 0 ? (
            <button type="button" aria-expanded={all} onClick={() => setAll(!all)} className="type-body -mb-2 inline-flex min-h-11 min-w-11 items-center font-semibold text-primary underline underline-offset-2" data-testid="valuation-more">
              {all ? SAY.fewer : SAY.more(rest)}
            </button>
          ) : null}
        </div>
      ) : null}
      {far ? (
        <div className="max-w-3xl rounded-ctl bg-soft px-4 py-3">
          <h3 className="type-meta font-semibold text-ink-2">{SAY.lastYear}</h3>
          <p className="type-body mt-1.5" data-testid="valuation-last-year">
            {far}
          </p>
        </div>
      ) : null}
    </div>
  );
}

/** The three values, each on its own line with its mark beside the close: names, places and numbers say it, never a colour alone. */
function Values({ valuation, old }: { valuation: Valuation; old: boolean }) {
  const { cases, price, priceDay, order } = valuation;
  if (!cases) return null;
  const at = places(CASES.map((name) => cases[name].value), price);
  return (
    <div className="flex flex-col gap-3 max-sm:px-3" data-testid="valuation-values" data-old={old}>
      <table className={cn("w-full border-collapse tabular-nums", old && "text-ink-3")}>
        <caption className="type-meta pb-1.5 text-left font-semibold text-ink-2">{SAY.value}</caption>
        <thead className="sr-only">
          <tr>
            <th scope="col">Case</th>
            <th scope="col">{SAY.value}</th>
            <th scope="col">{SAY.difference}</th>
          </tr>
        </thead>
        <tbody>
          {CASES.map((name, i) => {
            const { value, difference } = cases[name];
            return (
              <tr key={name} className="border-t" data-case={name}>
                <th scope="row" className="type-body w-px py-0 pr-3 text-left font-semibold sm:pr-6">
                  {CASE_NAMES[name]}
                </th>
                <td className="w-px py-0 pr-3 text-right whitespace-nowrap">
                  {value ? (
                    <span className={cn("text-[17px] sm:text-[22px]", old ? "font-normal" : "font-semibold")} data-value={value.text}>
                      {dollars(value)}
                    </span>
                  ) : (
                    <span className="type-body font-sans text-ink-2">{SAY.none}</span>
                  )}
                </td>
                <td className="type-body w-px py-0 pr-3 text-right whitespace-nowrap sm:pr-6">{difference ? <span data-difference={difference.text}>{difference.text}%</span> : null}</td>
                <td aria-hidden="true" className="p-0">
                  <Track value={at.values[i]} close={at.price} old={old} base={name === "base"} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {price || CASES.some((name) => cases[name].value) ? (
        <p className="type-meta text-ink-2" data-testid="valuation-close">
          {price ? SAY.close(price, priceDay) : SAY.noClose}
        </p>
      ) : null}
      {CASES.some((name) => cases[name].value?.text.startsWith("\u2212")) ? <p className="type-body max-w-3xl">{SAY.belowZero}</p> : null}
      {noValue(valuation).map(({ why, todo }) => (
        <p key={why} className="type-body max-w-3xl" data-testid="valuation-no-value">
          <span className="font-semibold">{why}</span> {todo}
        </p>
      ))}
      {order ? (
        <p className="type-body max-w-3xl text-ink-2" data-testid="valuation-order">
          {SAY.order}
        </p>
      ) : null}
    </div>
  );
}

function Track({ value, close, old, base }: { value: number | null; close: number | null; old: boolean; base: boolean }) {
  const ink = old ? "var(--ink-3)" : "var(--accent)";
  return (
    <svg className="block h-12 w-full overflow-visible" data-testid="valuation-track" data-at={value ?? undefined} data-close={close ?? undefined}>
      <line x1="0" x2="100%" y1="50%" y2="50%" stroke="var(--rule)" strokeWidth="1" />
      {close !== null ? <line x1={`${close}%`} x2={`${close}%`} y1="0" y2="100%" stroke="var(--ink-2)" strokeWidth="1.5" strokeDasharray="4 3" /> : null}
      {value !== null && close !== null ? <line x1={`${close}%`} x2={`${value}%`} y1="50%" y2="50%" stroke={ink} strokeWidth="2" /> : null}
      {value !== null ? <circle cx={`${value}%`} cy="50%" r={base ? 7 : 5.5} fill={base ? ink : "var(--panel)"} stroke={ink} strokeWidth="2" /> : null}
    </svg>
  );
}

function Sliders({ v, cases }: { v: ReturnType<typeof useValuation>; cases: NonNullable<Valuation["cases"]> }) {
  const { which, mine } = v;
  const group = useId();
  const its = cases[which];
  const told = v.refused?.change ? { ...v.refused.change, sentences: v.refused.sentences } : null;
  return (
    <div className="flex flex-col gap-4 border-t pt-4 max-sm:px-3" data-testid="valuation-sliders">
      <div role="radiogroup" aria-labelledby={`${group}name`} className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span id={`${group}name`} className="type-meta font-semibold text-ink-2">
          {SAY.whose}
        </span>
        <div className="flex rounded-ctl bg-[var(--seg-track)] p-1">
          {CASES.map((name) => (
            <label key={name} className="type-body relative inline-flex min-h-11 min-w-16 cursor-pointer items-center justify-center rounded-ctl px-3 has-checked:bg-[var(--seg-on)] has-checked:font-semibold has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent">
              <input type="radio" name={group} value={name} checked={which === name} onChange={() => v.choose(name)} className="absolute inset-0 cursor-pointer appearance-none rounded-ctl outline-none" />
              {CASE_NAMES[name]}
            </label>
          ))}
        </div>
      </div>
      <div className="grid gap-x-10 gap-y-4 lg:grid-cols-2">
        {SLIDERS.map((slider) => {
          const suggestion = slider === "wacc_direct" ? its.waccParts : its.inputs[slider].suggestion;
          const here = told && told.slider === slider && (slider === "wacc_direct" || told.which === which);
          return (
            <ValuationSlider
              key={`${slider} ${slider === "wacc_direct" ? "" : which}`}
              slider={slider}
              own={mineOf(mine, slider, which) ?? null}
              suggestion={typeof suggestion === "string" ? null : suggestion}
              refused={here ? [SAY.refused(SLIDER_NAMES[slider].name, told.value.replace("-", "\u2212"), SLIDER_NAMES[slider].unit), ...told.sentences, SAY.kept].join(" ") : null}
              onSet={(value) => v.change(slider, value)}
            />
          );
        })}
      </div>
      {nothingMine(mine) ? null : (
        <button type="button" onClick={v.returnAll} className={buttonClass("outline", "self-start")} data-testid="valuation-return-all">
          {SAY.returnAll}
        </button>
      )}
    </div>
  );
}
