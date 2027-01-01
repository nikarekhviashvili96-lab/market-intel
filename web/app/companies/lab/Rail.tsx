"use client";

// The rail of the lab (D-772, D-773): today's Assumptions, moved and grouped, with the same components, so suggestion, reason, source and the
// way back are the block's own (../ValuationSlider, ../ValuationBehind). On a computer it stands open and scrolls by itself; below that it is
// a sheet behind one press. Under it: what he changed and what each change did, in the engine's figures.
import { useEffect, useId, useRef, useSyncExternalStore } from "react";
import { CARD } from "@/app/components/CardBlock";
import { buttonClass } from "@/app/portfolio/ui";
import type { LabValuation } from "@/lib/companies/lab-ask";
import { LAB, PAPER, RAIL, TO_ONE_SHARE } from "@/lib/companies/lab-words";
import { CASES, type Case, type Field, type Num } from "@/lib/companies/valuation";
import { inAddress, mineOf, nothingMine, sameField, type Change } from "@/lib/companies/valuation-address";
import { CASE_NAMES, dollars, FIELD_NAMES, outsideOf, reasonOf, SAY, unit } from "@/lib/companies/valuation-words";
import { cn } from "@/lib/utils";
import { refusedAt, refusedLine, type useValuation } from "../useValuation";
import { CostFollows, InputRows } from "../ValuationBehind";
import ValuationSlider from "../ValuationSlider";
import { useOnPaper } from "./on-paper";

type Its = { v: ReturnType<typeof useValuation<LabValuation>>; valuation: LabValuation; old: boolean };

const WIDE = "(min-width: 1024px)";
const watch = (done: () => void) => {
  const query = window.matchMedia(WIDE);
  query.addEventListener("change", done);
  return () => query.removeEventListener("change", done);
};

/** Brings one slider of the rail into reach from another place of the page, by one press: below a computer's width the sheet is opened first. */
export function reach(slider: string): void {
  document.querySelector<HTMLButtonElement>("[data-testid=lab-assumptions]")?.click();
  const bar = document.querySelector<HTMLInputElement>(`:is([data-testid=lab-rail], [data-testid=lab-sheet]) [data-slider=${slider}] input[type=range]`);
  bar?.scrollIntoView({ block: "center" });
  bar?.focus({ preventScroll: true });
}

export default function Rail(its: Its) {
  const wide = useSyncExternalStore(watch, () => window.matchMedia(WIDE).matches, () => true);
  return wide ? (
    <aside aria-label={LAB.assumptions} className={cn(CARD, "sticky top-[calc(var(--site-bar-h)+92px)] max-h-[calc(100dvh-var(--site-bar-h)-108px)] overflow-y-auto overscroll-contain")} data-testid="lab-rail">
      <h2 className="type-card-title">{LAB.assumptions}</h2>
      <p className="type-meta mt-0.5 mb-3 text-ink-2">{LAB.move}</p>
      <Inputs {...its} />
    </aside>
  ) : (
    <Sheet {...its} />
  );
}

/** Below a computer's width: one button at the foot of the screen, and the same rail as a sheet from below. */
function Sheet(its: Its) {
  const { valuation, v, old } = its;
  const box = useRef<HTMLDialogElement | null>(null);
  const title = useId();
  const now = valuation.cases![v.which];
  // the page behind the sheet does not scroll with it
  const hold = (on: boolean) => void (document.documentElement.style.overflow = on ? "hidden" : "");
  useEffect(() => () => void (document.documentElement.style.overflow = ""), []);
  return (
    <>
      <div className="fixed inset-x-0 bottom-0 z-20 border-t bg-card px-4 py-2.5 max-sm:bottom-[calc(var(--menu-bar-h)+var(--safe-bottom))]">
        <button
          type="button"
          aria-haspopup="dialog"
          onClick={() => {
            box.current?.showModal();
            hold(true);
          }}
          className={buttonClass("primary", "w-full")}
          data-testid="lab-assumptions"
        >
          {LAB.assumptions}
        </button>
      </div>
      <dialog
        ref={box}
        aria-labelledby={title}
        onClose={() => hold(false)}
        onClick={(e) => e.target === e.currentTarget && box.current?.close()}
        className="mt-auto mb-0 max-h-[88dvh] w-full max-w-none overflow-y-auto overscroll-contain rounded-t-panel border-t bg-card p-0 text-foreground backdrop:bg-[color-mix(in_srgb,var(--ink)_40%,transparent)] sm:mx-auto sm:max-w-[640px]"
        data-testid="lab-sheet"
      >
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b bg-card px-4 py-3">
          <div className="min-w-0">
            <h2 id={title} className="type-card-title">
              {LAB.assumptions}
            </h2>
            <p className={cn("type-meta", old ? "text-ink-3" : "text-ink-2")} aria-live="polite">
              <span className={cn("text-[19px] font-semibold", !old && "text-foreground")}>{now.value ? dollars(now.value) : SAY.none}</span> {CASE_NAMES[v.which]}
              {now.difference ? `, ${now.difference.text}% from the price` : ""}
              {old ? `. ${SAY.asking}` : ""}
            </p>
          </div>
          <button type="button" onClick={() => box.current?.close()} className={buttonClass("outline")}>
            Close
          </button>
        </div>
        <div className="p-4">
          <Inputs {...its} />
        </div>
      </dialog>
    </>
  );
}

const text = (one: Num | string | null, of: string): string => (one === null ? SAY.notSet : unit(one, of));

function Inputs({ v, valuation, old }: Its) {
  const { which, mine } = v;
  const { cost } = valuation;
  const cases = valuation.cases!;
  const group = useId();
  const refused = (field: Field) => refusedAt(v.refused, field, which);
  const set = (field: Field) => (value: string | null) => v.change({ field, which, value });
  const rest = { which, valuation, mine, refusedAt: refused, onSet: (field: Field, value: string | null) => set(field)(value), cleared: v.cleared, stands: v.stands, old };
  // a change of another case that was refused has no field here to stand at
  const elsewhere = v.refused.filter(({ change }) => !change.address && !sameField(change, { field: change.field, which }));
  return (
    <div className="flex flex-col gap-4">
      <div role="radiogroup" aria-label={SAY.whose} className="flex self-start rounded-ctl bg-[var(--seg-track)] p-1">
        {CASES.map((name) => (
          <label key={name} className="type-body relative inline-flex min-h-11 min-w-16 cursor-pointer items-center justify-center rounded-ctl px-4 has-checked:bg-[var(--seg-on)] has-checked:font-semibold has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent lg:min-h-9">
            <input type="radio" name={group} value={name} checked={which === name} onChange={() => v.choose(name)} className="absolute inset-0 cursor-pointer appearance-none rounded-ctl outline-none" />
            {CASE_NAMES[name]}
          </label>
        ))}
      </div>
      {elsewhere.map((one) => (
        <p key={inAddress(one.change)} role="alert" className="type-body text-down-text" data-testid="valuation-refused">
          {CASE_NAMES[one.change.which]}: {refusedLine(one)}
        </p>
      ))}
      {RAIL.map(({ title, sliders, fields }) => (
        <section key={title} aria-label={title} className="flex flex-col gap-3 border-t pt-3.5" data-group={title}>
          <h3 className="type-body font-semibold text-ink-2">{title}</h3>
          {sliders.map((slider) => {
            const suggestion = slider === "wacc_direct" ? cost.parts : cases[which].inputs[slider].suggestion;
            const { why, source } = reasonOf(slider, which, valuation);
            const of = FIELD_NAMES[slider].unit;
            return (
              <div key={`${slider} ${slider === "wacc_direct" || slider === "growth_forever" ? "" : which}`} className="flex flex-col">
                <ValuationSlider slider={slider} own={mineOf(mine, slider, which) ?? null} suggestion={typeof suggestion === "string" ? null : suggestion} refused={refused(slider)} onSet={set(slider)} cleared={v.cleared} stands={v.stands} outside={outsideOf(valuation, which, slider)} path={slider === "growth" ? cases[which].growthLine : null} old={old}>
                  <dl className={cn("type-meta mb-1 grid grid-cols-3 rounded-ctl bg-[var(--seg-track)] p-0.5 text-center", old && "text-ink-3")}>
                    {CASES.map((name) => (
                      <div key={name} className={cn("flex justify-center gap-1 rounded-[7px] px-1 py-1", name === which ? "bg-[var(--seg-on)]" : !old && "text-ink-2")}>
                        <dt>{CASE_NAMES[name]}</dt>
                        <dd className="font-semibold">{text(slider === "wacc_direct" ? cost.used : cases[name].inputs[slider].used, of)}</dd>
                      </div>
                    ))}
                  </dl>
                </ValuationSlider>
                <p className="type-meta break-words text-ink-2">
                  {why} {source ? <span className="text-ink-3">{source}.</span> : null}
                </p>
              </div>
            );
          })}
          {title === "Discount rate" && cost.line ? (
            <p className="type-body" data-testid="valuation-cost-line">
              {cost.line}
            </p>
          ) : null}
          <InputRows {...rest} fields={fields} />
          {title === "Discount rate" ? <CostFollows cost={cost} old={old} /> : null}
        </section>
      ))}
      <details className="group border-t pt-2">
        <summary className="type-body flex min-h-11 cursor-pointer flex-wrap items-center gap-x-1.5 font-semibold">
          {LAB.toOneShare} <span className="type-meta font-normal text-ink-2">cash, debt, shares {"\u00b7"} {TO_ONE_SHARE.length} inputs</span>
          <span aria-hidden="true" className="ml-auto text-ink-2 transition-transform group-open:rotate-90">{"\u203a"}</span>
        </summary>
        <InputRows {...rest} fields={TO_ONE_SHARE} />
      </details>
      <Changed v={v} valuation={valuation} old={old} />
    </div>
  );
}

const isCase = (scope: string): scope is Case => CASES.some((name) => name === scope);
type Effect = { id: string; scope: string; measured_on: string; dollars: Num | null; value: Num | null };

/** What he changed, each with its effect in dollars a share, and the way back; on paper without the way back. */
export function Changed({ v, valuation, old }: { v: Pick<Its["v"], "mine"> & Partial<Pick<Its["v"], "change" | "returnAll">>; valuation: LabValuation; old: boolean }) {
  const paper = useOnPaper();
  const { change } = v;
  const all = (valuation.lab?.views?.scenarios.mine?.changes ?? []) as Effect[];
  const mine: Change[] = all.flatMap(({ id, scope }) => (id in FIELD_NAMES ? [{ field: id as Field, which: isCase(scope) ? scope : "base", value: null }] : []));
  return (
    <section aria-label={LAB.changed} className={cn("rounded-ctl bg-soft px-4 py-3", old && "text-ink-3")} data-testid="lab-changed" data-old={old}>
      <h3 className="type-body font-semibold">{LAB.changed}</h3>
      {nothingMine(v.mine) || !all.length ? (
        <p className={cn("type-meta mt-0.5", !old && "text-ink-2")}>{paper ? PAPER.changed : LAB.nothing}</p>
      ) : (
        <ul className="mt-1 flex flex-col divide-y divide-[var(--rule)]">
          {all.map(({ id, scope, measured_on, dollars: by }, i) => {
            const field = id in FIELD_NAMES ? (id as Field) : null;
            const its = mine.find((one) => one.field === field && (!isCase(scope) || one.which === scope));
            const own = field && its ? mineOf(v.mine, field, its.which) : undefined;
            return (
              <li key={`${id} ${scope} ${i}`} className="type-body py-2">
                <span className="flex justify-between gap-3">
                  <span className="font-medium">
                    {field ? FIELD_NAMES[field].name : id}
                    {isCase(scope) ? `, ${CASE_NAMES[scope]}` : ""}
                    {own === undefined || !field ? "" : `: ${unit({ exact: own, text: own.replace("-", "\u2212") }, FIELD_NAMES[field].unit)}`}
                  </span>
                  <span className="font-semibold whitespace-nowrap">{by ? dollars(by) : SAY.none}</span>
                </span>
                <span className="type-meta flex flex-wrap items-center gap-x-3">
                  <span className={cn(!old && "text-ink-2")}>a share, in {isCase(measured_on) ? CASE_NAMES[measured_on] : "Base"}</span>
                  {its && change ? (
                    <button type="button" onClick={() => change(its)} aria-label={`${SAY.back}: ${FIELD_NAMES[its.field].name}`} className="inline-flex min-h-11 items-center font-semibold text-primary underline underline-offset-2 lg:min-h-6">
                      {SAY.back}
                    </button>
                  ) : null}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {nothingMine(v.mine) || !v.returnAll ? null : (
        <button type="button" onClick={v.returnAll} className={buttonClass("outline", "mt-2")} data-testid="lab-return-all">
          {SAY.returnAll}
        </button>
      )}
    </section>
  );
}
