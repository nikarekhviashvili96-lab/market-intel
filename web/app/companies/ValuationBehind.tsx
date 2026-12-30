// What opens with "Assumptions" (SPEC-0027 REQ-2705, REQ-2716, REQ-2721, REQ-2723, REQ-2725; PLAN-0018 A1, A3, A5): every input of §4m's
// table in its groups, each with its suggestion, why, where from, and the owner's own value; what follows by calculation; and the other
// methods with the reason why none is chosen here.
import { mineOf } from "@/lib/companies/valuation-address";
import type { Case, Field, Mine, Num, Valuation } from "@/lib/companies/valuation";
import { GROUPS, OTHER_METHODS, reasonOf, SAY, SLIDER_NAMES, unit, warningLines } from "@/lib/companies/valuation-words";
import ValuationField from "./ValuationField";

const HEAD = "type-body font-semibold";
/** The two weights: while one is his, the other follows it. */
const PARTNER: Partial<Record<Field, Field>> = { debt_weight: "equity_weight", equity_weight: "debt_weight" };

type Props = { which: Case; valuation: Valuation; mine: Mine; refusedAt: (field: Field) => string | null; onSet: (field: Field, value: string | null) => void; stands: () => boolean };

export default function ValuationBehind({ which, valuation, mine, refusedAt, onSet, stands }: Props) {
  const { cases, cost, warnings } = valuation;
  if (!cases) return null;
  const { inputs } = cases[which];
  const notesOf = (id: Field) => warningLines({ warnings: warnings.filter((one) => one.id === id && (one.case === which || one.case === "all three")) });
  const filed = inputs.debt.origin === "mine" && inputs.debt.suggestion !== null && typeof inputs.debt.suggestion !== "string" ? inputs.debt.suggestion : null;
  return (
    <div className="flex flex-col gap-6 max-sm:px-3" data-testid="valuation-behind">
      <div>
        <h3 className={HEAD}>{SAY.behind(which)}</h3>
        <p className="type-meta mt-0.5 max-w-3xl text-ink-2">{SAY.behindNote}</p>
      </div>
      <div className="gap-x-10 lg:columns-2">
        {GROUPS.map(({ title, fields }) => (
          <section key={title} aria-label={title} className="mb-6 min-w-0">
            <h4 className="type-meta border-b pb-1.5 font-semibold text-ink-2">{title}</h4>
            {title === "Cost of capital" && cost.line ? (
              <p className="type-body border-b py-2.5" data-testid="valuation-cost-line">
                {cost.line}
              </p>
            ) : null}
            <div className="flex flex-col divide-y divide-[var(--rule)]">
              {fields.map((field) => (
                <div key={field} className="break-inside-avoid">
                  <ValuationField
                    field={field}
                    own={mineOf(mine, field, which) ?? null}
                    input={inputs[field]}
                    {...reasonOf(field, which, valuation)}
                    notes={field === "debt" && filed ? [...notesOf(field), SAY.bridgeDebt(filed.text)] : notesOf(field)}
                    refused={field in SLIDER_NAMES ? null : refusedAt(field)}
                    follows={PARTNER[field] !== undefined && mineOf(mine, PARTNER[field], which) !== undefined}
                    fixed={field in SLIDER_NAMES}
                    onSet={(value) => onSet(field, value)}
                    stands={stands}
                  />
                </div>
              ))}
            </div>
            {title === "Cost of capital" ? <Follows rows={[["beta", SAY.beta, cost.beta, ""], ["cost_of_equity", SAY.equity, cost.equity, "%"], ["wacc_parts", SAY.parts, cost.parts, "%"], ["wacc", SAY.used, cost.used, "%"]]} /> : null}
          </section>
        ))}
        <section aria-labelledby="valuation-methods" className="min-w-0 break-inside-avoid" data-testid="valuation-methods">
          <h4 id="valuation-methods" className="type-meta border-b pb-1.5 font-semibold text-ink-2">
            {SAY.others}
          </h4>
          <ul className="flex flex-col divide-y divide-[var(--rule)]">
            {OTHER_METHODS.map(({ name, why }) => (
              <li key={name} className="type-body py-2.5">
                <span className="font-medium">{name}</span>
                <span className="type-meta block text-ink-2">{why}</span>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}

/** What the parts give: beta, the cost of equity and of all capital cannot be typed. */
function Follows({ rows }: { rows: [id: string, name: string, value: Num | null, of: string][] }) {
  const known = rows.filter(([, , value]) => value !== null);
  if (!known.length) return null;
  return (
    <div className="mt-2 break-inside-avoid rounded-ctl bg-soft px-4 py-3">
      <h5 className="type-meta font-semibold text-ink-2">{SAY.calculated}</h5>
      <dl className="mt-1 flex flex-col">
        {known.map(([id, name, value, of]) => (
          <div key={id} className="type-body flex justify-between gap-4 py-1" data-input={id}>
            <dt>{name}</dt>
            <dd className="font-medium whitespace-nowrap tabular-nums">{unit(value!, of)}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
