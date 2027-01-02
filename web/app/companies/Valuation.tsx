"use client";

// No page draws this block since 2027-01-01 (the small card ./PriceCard took its place, D-782); the unit tests of what it shares with the lab
// (./useValuation, ./ValuationSlider, ./ValuationBehind) still run through it.
// The block "Valuation" of a company's page (SPEC-0027 REQ-2703 to REQ-2705, REQ-2712, REQ-2714, REQ-2716, REQ-2717; PLAN-0018 T4, T5):
// the method with its reason, what weakens the values, Bear, Base and Bull beside the stored close, and four sliders. It asks for one
// calculation when it opens and one after each change; it calculates, rounds and stores nothing. Every figure is the engine's text.
import { useId, useState } from "react";
import { SectionCard } from "@/app/components/SectionCard";
import { buttonClass } from "@/app/portfolio/ui";
import { askValuation, CASES, type Field, type Valuation } from "@/lib/companies/valuation";
import { inAddress, mineOf, nothingMine, sameField, SLIDERS } from "@/lib/companies/valuation-address";
import { CASE_NAMES, lastYear, missingLines, outsideOf, SAY, warningLines } from "@/lib/companies/valuation-words";
import { cn } from "@/lib/utils";
import ValuationBehind from "./ValuationBehind";
import { Distance } from "./ValuationGap";
import ValuationSlider from "./ValuationSlider";
import { Values } from "./ValuationValues";
import { fromAddress, refusedAt, refusedLine, useValuation } from "./useValuation";

const TEXT = "type-body max-w-3xl max-sm:px-3";
const MOST_WARNINGS = 3;

/** One company's block: on another company's page nothing of this one stays. */
export default function ValuationBlock({ company }: { company: string }) {
  return <Block key={company} company={company} />;
}

function Block({ company }: { company: string }) {
  const v = useValuation(company, askValuation);
  const [open, setOpen] = useState(false);
  const panel = useId();
  const { shown, phase, which } = v;
  const waiting = phase === "asking";
  const notUsed = fromAddress(v.refused);
  return (
    <SectionCard label={SAY.title} title={SAY.title}>
      <div className="flex flex-col gap-5" data-testid="valuation" data-phase={phase} aria-busy={waiting}>
        {v.wrong.length || notUsed.length ? (
          <p className={cn(TEXT, "text-down-text")} role="alert" data-testid="valuation-address">
            {SAY.address(v.wrong, notUsed)}
          </p>
        ) : null}
        {shown?.cases && Object.keys(v.older).length ? (
          <p className={TEXT} data-testid="valuation-older">
            {SAY.olderGrowth([...new Set(Object.values(v.older))])}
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
            <Sliders v={v} cases={shown.cases} cost={shown.cost} alike={shown.alike} old={waiting} open={open} />
            <div className="flex flex-col gap-4 border-t pt-4">
              <button type="button" aria-expanded={open} aria-controls={panel} onClick={() => setOpen(!open)} className={buttonClass("outline", "self-start max-sm:mx-3")} data-testid="valuation-assumptions">
                {SAY.assumptions}
              </button>
              <div id={panel} hidden={!open}>
                {open ? <ValuationBehind which={which} valuation={shown} mine={v.mine} refusedAt={(field) => refusedAt(v.refused, field, which)} onSet={(field, value) => v.change({ field, which, value })} cleared={v.cleared} stands={v.stands} old={waiting} /> : null}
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
            {lines.map((one, i) =>
              all || i < MOST_WARNINGS ? (
                <li key={one} className="break-words" data-testid="valuation-warning">
                  {one}
                </li>
              ) : (
                // on paper nobody can press "N more": every line is printed
                <li key={one} className="hidden break-words print:list-item" data-testid="valuation-warning-behind">
                  {one}
                </li>
              ),
            )}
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

function Sliders({ v, cases, cost, alike, old, open }: { v: ReturnType<typeof useValuation>; cases: NonNullable<Valuation["cases"]>; cost: Valuation["cost"]; alike: Valuation["alike"]; old: boolean; /** The list of the other assumptions stands open below. */ open: boolean }) {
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
              outside={outsideOf({ alike }, which, slider)}
              path={slider === "growth" ? its.growthLine : null}
              old={old}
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
