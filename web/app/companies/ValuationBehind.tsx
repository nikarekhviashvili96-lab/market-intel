// What opens with "Assumptions" (SPEC-0027 REQ-2705, REQ-2716, §4a): the other assumptions of the chosen case as the calculation used
// them, each with its source and date, and the other methods with the reason why none is chosen here. The fields to change each one
// (REQ-2725) take the place of the first list when they are built.
import type { Case, CaseAnswer, Input, Line, Valuation } from "@/lib/companies/valuation";
import { INPUT_NAMES, OTHER_METHODS, SAY, unit, warningLines } from "@/lib/companies/valuation-words";

const HEAD = "type-body font-semibold";
/** The source without its long web address, and its day. */
const source = ({ source, date }: Input): string => [(source ?? "").replace(/, https:\/\/[^\s,]+/g, ""), date].filter(Boolean).join(", ");
const worth = ({ used, origin }: Input, of: string): string => (used !== null ? unit(used, of) : origin === "not counted" ? SAY.notStored : origin);

export default function ValuationBehind({ which, answer: { inputs }, cost, warnings }: { which: Case; answer: CaseAnswer; cost: Valuation["cost"]; warnings: Line[] }) {
  const rows = INPUT_NAMES.flatMap(({ id, name, unit: of }) => (inputs[id] ? [{ id, name, of, row: inputs[id] }] : []));
  return (
    <div className="grid gap-x-10 gap-y-6 max-sm:px-3 lg:grid-cols-2" data-testid="valuation-behind">
      <div className="min-w-0">
        <h3 className={HEAD}>{SAY.behind(which)}</h3>
        <p className="type-meta mt-0.5 mb-2 text-ink-2">{SAY.behindNote}</p>
        {cost.line ? (
          <p className="type-body mb-2" data-testid="valuation-cost-line">
            {cost.line}
          </p>
        ) : null}
        <dl className="flex flex-col divide-y divide-[var(--rule)] border-t">
          {cost.parts ? <Row id="wacc_parts" name={SAY.parts} value={unit(cost.parts, "%")} /> : null}
          {rows.map(({ id, name, of, row }) => (
            <Row key={id} id={id} name={name} value={worth(row, of)} from={source(row)} notes={warningLines({ warnings: warnings.filter((one) => one.id === id && (one.case === which || one.case === "all three")) })} />
          ))}
        </dl>
      </div>
      <div className="min-w-0" data-testid="valuation-methods">
        <h3 className={HEAD}>{SAY.others}</h3>
        <ul className="mt-2 flex flex-col divide-y divide-[var(--rule)] border-t">
          {OTHER_METHODS.map(({ name, why }) => (
            <li key={name} className="type-body py-2.5">
              <span className="font-medium">{name}</span>
              <span className="type-meta block text-ink-2">{why}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** One input: its name and value, its source, and what the rules or the engine say of this very input (a note with the input's id). */
function Row({ id, name, value, from = "", notes = [] }: { id: string; name: string; value: string; from?: string; notes?: string[] }) {
  return (
    <div className="type-body grid grid-cols-[1fr_auto] gap-x-4 py-2" data-input={id}>
      <dt>{name}</dt>
      <dd className="text-right font-medium whitespace-nowrap tabular-nums">{value}</dd>
      {from ? <dd className="type-meta col-span-2 break-words text-ink-2">{from}</dd> : null}
      {notes.map((one) => (
        <dd key={one} className="col-span-2 mt-1 break-words" data-note>
          {one}
        </dd>
      ))}
    </div>
  );
}
