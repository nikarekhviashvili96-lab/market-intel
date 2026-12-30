"use client";

// The block "Valuation" of a company's page (SPEC-0027 REQ-2703 to REQ-2705, REQ-2712, REQ-2714, REQ-2716, REQ-2717; PLAN-0018 T4, T5):
// the method with its reason, what weakens the values, Bear, Base and Bull beside the stored close, and four sliders. It asks for one
// calculation when it opens and one after each change; it calculates, rounds and stores nothing. Every figure is the engine's text.
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { SectionCard } from "@/app/components/SectionCard";
import { buttonClass } from "@/app/portfolio/ui";
import { askValuation, CASES, type Case, type Field, type Gap, type Line, type Mine, type Valuation } from "@/lib/companies/valuation";
import { causeOf, changesOf, inAddress, mineOf, nothingMine, readAddress, sameField, sameMine, SLIDERS, withAll, writeAddress, type Change } from "@/lib/companies/valuation-address";
import { places } from "@/lib/companies/valuation-picture";
import { CASE_NAMES, dollars, FIELD_NAMES, lastYear, missingLines, noValue, SAY, warningLines } from "@/lib/companies/valuation-words";
import { cn } from "@/lib/utils";
import ValuationBehind from "./ValuationBehind";
import { Distance, Keeps } from "./ValuationGap";
import ValuationSlider from "./ValuationSlider";

const TEXT = "type-body max-w-3xl max-sm:px-3";
const MOST_WARNINGS = 3;

/** The refusals that say "no" to a value, not those that state a fact of the company: what is missing, or a split after its balance sheet. */
const hard = ({ refusals }: Valuation): Line[] => refusals.filter(({ sentence }) => !/ is missing$|^the number of shares changed by a factor of /.test(sentence));
/** A change not accepted yet; `address`: it came with the address, not from a slider. */
type Pending = Change & { address?: true };
type Refused = { change: Pending; sentences: string[]; /** Other changes made with it are used. */ rest: boolean };
type State = {
  phase: "asking" | "ready" | "failed";
  why: string;
  /** The values asked for last, or the accepted ones. */
  mine: Mine;
  /** The last accepted answer; the first state of a page has none. */
  shown: Valuation | null;
  refused: Refused[];
};

function write(mine: Mine, which: Case) {
  const { pathname, search, hash } = window.location;
  const next = writeAddress(search, mine, which);
  if (next !== search) window.history.replaceState(null, "", pathname + next + hash);
}

function useValuation(company: string) {
  const [state, setState] = useState<State>({ phase: "asking", why: "", mine: {}, shown: null, refused: [] });
  const [which, setWhich] = useState<Case>("base");
  const [wrong, setWrong] = useState<string[]>([]);
  const [cleared, setCleared] = useState(0);
  /** `accepted`: the values the address holds and the last shown answer is of. `pending`: what was changed since and is not judged yet; a
   *  failure keeps both, so that "Try again" asks for the same. */
  const last = useRef<{ stop: AbortController | null; here: boolean; accepted: Mine; pending: Pending[]; shown: Valuation | null; which: Case }>({ stop: null, here: true, accepted: {}, pending: [], shown: null, which: "base" });

  const ask = useCallback(async () => {
    const now = last.current;
    if (!now.here) return; // the page was left
    now.stop?.abort();
    const stop = (now.stop = new AbortController());
    const { accepted } = now;
    const changes = now.pending.filter((one) => !sameMine(withAll(accepted, [one]), accepted)); // the mark of the cost in use is a difference too
    const target = withAll(accepted, changes);
    setState((s) => ({ ...s, phase: "asking", mine: target, refused: [] }));
    /** null: a newer change took over, or it failed and the page says so with no number left on it. */
    const get = async (values: Mine): Promise<Valuation | null> => {
      const answer = await askValuation(company, values, stop.signal);
      if (stop.signal.aborted) return null;
      if (answer.ok) return answer.valuation;
      now.shown = null;
      setState((s) => ({ ...s, phase: "failed", why: answer.why, shown: null }));
      return null;
    };
    const settle = (mine: Mine, shown: Valuation, refused: Refused[] = []) => {
      Object.assign(now, { accepted: mine, pending: [], shown });
      write(mine, now.which);
      setState({ phase: "ready", why: "", mine, shown, refused });
      if (shown.gap?.reach.waiting) void search(mine, shown, shown.gap);
    };
    /** What alone would give the price takes the engine longer: asked once the values stand, and only where Base stands far from the price.
     *  A newer change stops it, and its late answer lands nowhere. */
    const search = async (mine: Mine, of: Valuation, gap: Gap) => {
      const answer = await askValuation(company, mine, stop.signal, true);
      if (stop.signal.aborted || now.shown !== of) return;
      const sentence = answer.ok ? (answer.valuation.gap?.reach.sentence ?? null) : null;
      const shown = (now.shown = { ...of, gap: { ...gap, reach: { waiting: false, sentence } } });
      setState((s) => ({ ...s, shown }));
    };
    const got = await get(target);
    if (!got) return;
    // the company's own suggestions are never refused, and neither is what was accepted before
    if (nothingMine(target) || !changes.length || !hard(got).length) return settle(target, got);
    const before = now.shown ?? (await get(accepted));
    if (!before) return;
    // held against what stood before, by the sentence alone: the engine may say one matter of all three cases, or of each
    const known = new Set(hard(before).map((one) => one.sentence));
    const fresh = (one: Valuation) => hard(one).filter(({ sentence }) => !known.has(sentence));
    const said = fresh(got);
    if (!said.length) return settle(target, got);
    const refuse = (out: Pending[], by: Line[], of: Mine, rest: boolean): Refused[] =>
      out.map((change) => {
        const its = by.filter((one) => causeOf(one, changes, of) === change);
        return { change, sentences: [...new Set((its.length ? its : by).map((one) => one.sentence))], rest };
      });
    // one more question, so that a valid change is kept: without those the refusals speak of, or else without the newest
    const named = changes.filter((change) => said.some((one) => causeOf(one, changes, target) === change));
    const out = named.length ? named : changes.slice(-1);
    const kept = changes.filter((change) => !out.includes(change));
    if (kept.length) {
      const mine = withAll(accepted, kept);
      const second = await get(mine);
      if (!second) return;
      const again = fresh(second);
      if (nothingMine(mine) || !again.length) return settle(mine, second, refuse(out, said, target, true));
      // and the other half by itself, before all of them are dropped
      const other = withAll(accepted, out);
      const third = await get(other);
      if (!third) return;
      if (nothingMine(other) || !fresh(third).length) return settle(other, third, refuse(kept, again, mine, true));
      return settle(accepted, before, [...refuse(kept, again, mine, false), ...refuse(out, said, target, false)]);
    }
    settle(accepted, before, refuse(changes, said, target, false));
  }, [company]);

  useEffect(() => {
    const now = last.current;
    const from = readAddress(window.location.search);
    Object.assign(now, { here: true, which: from.which, accepted: {}, pending: changesOf(from.mine).map((one) => ({ ...one, address: true })) });
    // the address is the browser's own: it is known only once the page stands there
    setWhich(from.which); // eslint-disable-line react-hooks/set-state-in-effect
    setWrong(from.wrong);
    void ask();
    return () => {
      now.here = false;
      now.stop?.abort();
    };
  }, [ask]);

  const change = (...changes: Change[]) => {
    const now = last.current;
    now.pending = [...now.pending.filter((one) => !changes.some((newer) => sameField(one, newer))), ...changes];
    setWrong([]);
    void ask();
  };
  return {
    ...state,
    which,
    wrong,
    cleared,
    choose: (of: Case) => {
      last.current.which = of;
      setWhich(of);
      write(last.current.accepted, of);
    },
    change,
    returnAll: () => {
      setCleared((n) => n + 1);
      change(...changesOf(withAll(last.current.accepted, last.current.pending)).map((one) => ({ ...one, value: null })));
    },
    again: () => void ask(),
    /** False once a failure has taken the values, and the sliders with them, off the page. */
    stands: () => last.current.shown !== null,
  };
}

/** A refused change at its slider or field, or above the sliders when that is not on the screen. */
function refusedLine({ change: { field, value }, sentences, rest }: Refused): string {
  const { name, unit } = FIELD_NAMES[field];
  return [value === null ? SAY.notBack(name) : SAY.refused(name, value.replace("-", "\u2212"), /^\w/.test(unit) ? ` ${unit}` : unit), ...sentences, rest ? SAY.restKept : SAY.kept].join(" ");
}

const refusedAt = (refused: Refused[], field: Field, which: Case): string | null => {
  const here = refused.find(({ change }) => !change.address && sameField(change, { field, which }));
  return here ? refusedLine(here) : null;
};

/** One company's block: on another company's page nothing of this one stays. */
export default function ValuationBlock({ company }: { company: string }) {
  return <Block key={company} company={company} />;
}

function Block({ company }: { company: string }) {
  const v = useValuation(company);
  const [open, setOpen] = useState(false);
  const panel = useId();
  const { shown, phase, which } = v;
  const waiting = phase === "asking";
  const fromAddress = v.refused.filter((one) => one.change.address).map(({ change, sentences }) => `${inAddress(change)}: ${sentences.join(" ").replace(/\.$/, "")}`);
  return (
    <SectionCard label={SAY.title} title={SAY.title}>
      <div className="flex flex-col gap-5" data-testid="valuation" data-phase={phase} aria-busy={waiting}>
        {v.wrong.length || fromAddress.length ? (
          <p className={cn(TEXT, "text-down-text")} role="alert" data-testid="valuation-address">
            {SAY.address(v.wrong, fromAddress)}
          </p>
        ) : null}
        {shown ? shown.noFigures ? <Missing valuation={shown} /> : <Method valuation={shown} /> : null}
        {shown?.cases ? <Weak valuation={shown} /> : null}
        {shown?.cases ? <Values valuation={shown} old={waiting} /> : null}
        {shown?.cases && shown.gap ? <Distance gap={shown.gap} old={waiting} /> : null}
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
            <Sliders v={v} cases={shown.cases} cost={shown.cost} open={open} />
            <div className="flex flex-col gap-4 border-t pt-4">
              <button type="button" aria-expanded={open} aria-controls={panel} onClick={() => setOpen(!open)} className={buttonClass("outline", "self-start max-sm:mx-3")} data-testid="valuation-assumptions">
                {SAY.assumptions}
              </button>
              <div id={panel} hidden={!open}>
                {open ? <ValuationBehind which={which} valuation={shown} mine={v.mine} refusedAt={(field) => refusedAt(v.refused, field, which)} onSet={(field, value) => v.change({ field, which, value })} cleared={v.cleared} stands={v.stands} /> : null}
              </div>
            </div>
          </>
        ) : null}
      </div>
    </SectionCard>
  );
}

/** A company with nothing to start from: what is missing, and nothing to set. */
function Missing({ valuation }: { valuation: Valuation }) {
  return (
    <div className={TEXT} data-testid="valuation-missing">
      <p>{SAY.noFigures}</p>
      <ul className="mt-1.5 flex list-disc flex-col gap-1.5 pl-4">
        {missingLines(valuation).map((one) => (
          <li key={one} className="break-words">
            {one}
          </li>
        ))}
      </ul>
    </div>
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
  const far = [lastYear(valuation), valuation.asIf.sales].filter((one) => one !== null);
  if (!lines.length && !far.length) return null;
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
      {far.length ? (
        <div className="max-w-3xl rounded-ctl bg-soft px-4 py-3">
          <h3 className="type-meta font-semibold text-ink-2">{SAY.lastYear}</h3>
          {far.map((one) => (
            <p key={one} className="type-body mt-1.5" data-testid="valuation-last-year">
              {one}
            </p>
          ))}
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
      <Keeps keeps={valuation.keeps} old={old} />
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

function Sliders({ v, cases, cost, open }: { v: ReturnType<typeof useValuation>; cases: NonNullable<Valuation["cases"]>; cost: Valuation["cost"]; /** The list of the other assumptions stands open below. */ open: boolean }) {
  const { which, mine } = v;
  const group = useId();
  const its = cases[which];
  const shared = (field: Field) => !CASES.some((name) => name !== which && !sameField({ field, which }, { field, which: name }));
  const elsewhere = v.refused.filter(({ change }) => !change.address && !SLIDERS.some((field) => sameField(change, { field, which })) && !(open && shared(change.field)));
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
      {elsewhere.map((one) => (
        <p key={inAddress(one.change)} role="alert" className="type-body max-w-3xl text-down-text" data-testid="valuation-refused">
          {shared(one.change.field) ? "" : `${CASE_NAMES[one.change.which]}: `}
          {refusedLine(one)}
        </p>
      ))}
      <div className="grid gap-x-10 gap-y-4 lg:grid-cols-2">
        {SLIDERS.map((slider) => {
          const suggestion = slider === "wacc_direct" ? cost.parts : its.inputs[slider].suggestion;
          return (
            <ValuationSlider
              key={`${slider} ${slider === "wacc_direct" ? "" : which}`}
              slider={slider}
              own={mineOf(mine, slider, which) ?? null}
              suggestion={typeof suggestion === "string" ? null : suggestion}
              refused={refusedAt(v.refused, slider, which)}
              onSet={(value) => v.change({ field: slider, which, value })}
              cleared={v.cleared}
              stands={v.stands}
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
