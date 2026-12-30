// What opens with "Assumptions" (SPEC-0027 REQ-2705, REQ-2716, §4a): the other assumptions of the chosen case as the calculation used
// them, each with its source and date, and the other methods with the reason why none is chosen here. The fields to change each one
// (REQ-2725) take the place of the first list when they are built.
import type { Case, CaseAnswer, Input } from "@/lib/companies/valuation";
import { INPUT_NAMES, OTHER_METHODS, SAY, unit } from "@/lib/companies/valuation-words";

const HEAD = "type-body font-semibold";
/** The source without its long web address, and the date where the source does not name it. */
const source = ({ source, date }: Input): string => {
  const words = (source ?? "").replace(/, https:\/\/[^\s,]+/g, "");
  return [words, date && !words.includes(date) ? date : ""].filter(Boolean).join(", ");
};

export default function ValuationBehind({ which, answer: { inputs, waccParts } }: { which: Case; answer: CaseAnswer }) {
  const rows = INPUT_NAMES.flatMap(({ id, name, unit: of }) => (inputs[id] ? [{ id, name, of, row: inputs[id] }] : []));
  return (
    <div className="grid gap-x-10 gap-y-6 max-sm:px-3 lg:grid-cols-2" data-testid="valuation-behind">
      <div className="min-w-0">
        <h3 className={HEAD}>{SAY.behind(which)}</h3>
        <p className="type-meta mt-0.5 mb-2 text-ink-2">{SAY.behindNote}</p>
        <dl className="flex flex-col divide-y divide-[var(--rule)] border-t">
          {waccParts ? <Row name={SAY.parts} value={unit(waccParts, "%")} from="" /> : null}
          {rows.map(({ id, name, of, row }) => (
            <Row key={id} name={name} value={row.used === null ? row.origin : unit(row.used, of)} from={source(row)} />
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

function Row({ name, value, from }: { name: string; value: string; from: string }) {
  return (
    <div className="type-body grid grid-cols-[1fr_auto] gap-x-4 py-2">
      <dt>{name}</dt>
      <dd className="text-right font-medium whitespace-nowrap tabular-nums">{value}</dd>
      {from ? <dd className="type-meta col-span-2 break-words text-ink-2">{from}</dd> : null}
    </div>
  );
}
