// What opens with "Assumptions" (SPEC-0027 REQ-2705, REQ-2716, REQ-2721, REQ-2723, REQ-2725; PLAN-0018 A1, A3, A5): every input of §4m's
// table in its groups, each with its suggestion, why, where from, and the owner's own value; what follows by calculation; and the other
// methods with the reason why none is chosen here.
import { mineOf } from "@/lib/companies/valuation-address";
import type { Case, Field, Mine, Num, Valuation } from "@/lib/companies/valuation";
import { GROUPS, OTHER_METHODS, outsideOf, reasonOf, SAY, SLIDER_NAMES, unit, warningLines } from "@/lib/companies/valuation-words";
import { cn } from "@/lib/utils";
import ValuationField from "./ValuationField";
import { Sensitivity } from "./ValuationPrice";

const HEAD = "type-body font-semibold";
const TITLE = "type-meta border-b pb-1.5 font-semibold text-ink-2";
/** The two weights: while one is his, the other follows it. */
const PARTNER: Partial<Record<Field, Field>> = { debt_weight: "equity_weight", equity_weight: "debt_weight" };
/** The two ways to the cost of debt: of both, the one set last counts (§4m, rule 5). */
const OTHER: Partial<Record<Field, Field>> = { debt_spread: "cost_of_debt", cost_of_debt: "debt_spread" };

type Rest = { which: Case; valuation: Valuation; mine: Mine; refusedAt: (field: Field) => string | null; onSet: (field: Field, value: string | null) => void; cleared: number; stands: () => boolean; /** A calculation runs: the figures shown are from before it. */ old: boolean };

/** These inputs, one under the other, each with its suggestion, why, where from, his own value and the way back. */
export function InputRows({ fields, which, valuation, mine, refusedAt, onSet, cleared, stands, old }: Rest & { fields: readonly Field[] }) {
  const { cases, warnings } = valuation;
  if (!cases) return null;
  const { inputs } = cases[which];
  const notesOf = (id: Field) => warningLines({ warnings: warnings.filter((one) => one.id === id && (one.case === which || one.case === "all three")) });
  const besideOf = (id: Field) => [id === "growth" ? cases[which].growthLine : null, outsideOf(valuation, which, id)].flatMap((one) => (one ? [one] : []));
  const his = (field?: Field) => field !== undefined && mineOf(mine, field, which) !== undefined;
  // with a weight of his own the filing's debt sets no weight
  const filed = inputs.debt_weight.origin !== "mine" && inputs.equity_weight.origin !== "mine" && inputs.debt.origin === "mine" && inputs.debt.suggestion !== null && typeof inputs.debt.suggestion !== "string" ? inputs.debt.suggestion : null;
  return (
    <div className="flex flex-col divide-y divide-[var(--rule)]">
      {fields.map((field) => (
        <ValuationField
          key={field}
          field={field}
          own={mineOf(mine, field, which) ?? null}
          input={inputs[field]}
          {...reasonOf(field, which, valuation)}
          notes={field === "debt" && filed ? [...notesOf(field), SAY.bridgeDebt(filed.text)] : [...besideOf(field), ...notesOf(field)]}
          refused={field in SLIDER_NAMES ? null : refusedAt(field)}
          follows={his(PARTNER[field])}
          counts={his(OTHER[field])}
          fixed={field in SLIDER_NAMES}
          onSet={(value) => onSet(field, value)}
          cleared={cleared}
          old={old}
          stands={stands}
        />
      ))}
    </div>
  );
}

/** What the parts of the cost of capital give. */
export function CostFollows({ cost, old }: { cost: Valuation["cost"]; old: boolean }) {
  return <Follows old={old} rows={[["beta", SAY.beta, cost.beta, ""], ["cost_of_equity", SAY.equity, cost.equity, "%"], ["wacc_parts", SAY.parts, cost.parts, "%"], ["wacc", SAY.used, cost.used, "%"]]} />;
}

export default function ValuationBehind(rest: Rest) {
  const { which, valuation, old } = rest;
  const { cases, cost, table } = valuation;
  if (!cases) return null;
  const group = ({ title, fields }: (typeof GROUPS)[number]) => (
    <section key={title} aria-label={title}>
      <h4 className={TITLE}>{title}</h4>
      {title === "Cost of capital" && cost.line ? (
        <p className="type-body border-b py-2.5" data-testid="valuation-cost-line">
          {cost.line}
        </p>
      ) : null}
      <InputRows {...rest} fields={fields} />
      {title === "Cost of capital" ? <CostFollows cost={cost} old={old} /> : null}
    </section>
  );
  return (
    <div className="flex flex-col gap-6 max-sm:px-3" data-testid="valuation-behind">
      <div>
        <h3 className={HEAD}>{SAY.behind(which)}</h3>
        <p className="type-meta mt-0.5 max-w-3xl text-ink-2">{SAY.behindNote}</p>
      </div>
      <div className="grid gap-x-10 gap-y-7 lg:grid-cols-2">
        {/* two columns that never share a group; on a phone one under the other */}
        <div className="flex min-w-0 flex-col gap-7">{GROUPS.slice(0, 2).map(group)}</div>
        <div className="flex min-w-0 flex-col gap-7">
          {GROUPS.slice(2).map(group)}
          <section aria-label={SAY.others} data-testid="valuation-methods">
            <h4 className={TITLE}>{SAY.others}</h4>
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
      {table ? <Sensitivity table={table} price={valuation.price} old={old} under={valuation.under} /> : null}
    </div>
  );
}

/** What the parts give: beta, the cost of equity and of all capital cannot be typed. */
function Follows({ rows, old }: { rows: [id: string, name: string, value: Num | null, of: string][]; old: boolean }) {
  const known = rows.filter(([, , value]) => value !== null);
  if (!known.length) return null;
  return (
    <div className={cn("mt-2 rounded-ctl bg-soft px-4 py-3", old && "text-ink-3")} data-testid="valuation-follows" data-old={old}>
      <h5 className={cn("type-meta font-semibold", !old && "text-ink-2")}>{SAY.calculated}</h5>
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
