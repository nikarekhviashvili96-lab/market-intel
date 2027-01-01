// Bear, Base and Bull beside the stored close, and the lines under them (SPEC-0027 REQ-2705, REQ-2716): the block on a company's page shows
// all of it, the valuation lab the table alone. Every figure is the engine's text.
import { CASES, type Valuation } from "@/lib/companies/valuation";
import { places } from "@/lib/companies/valuation-picture";
import { CASE_NAMES, dollars, noValue, SAY, weakLines } from "@/lib/companies/valuation-words";
import { cn } from "@/lib/utils";
import { Keeps } from "./ValuationGap";
import { Implies } from "./ValuationPrice";

/** The three values, each on its own line with its mark beside the close: names, places and numbers say it, never a colour alone. */
export function Values({ valuation, old }: { valuation: Valuation; old: boolean }) {
  const { cases, price, priceDay, order } = valuation;
  if (!cases) return null;
  return (
    <div className="flex flex-col gap-3 max-sm:px-3" data-testid="valuation-values" data-old={old}>
      <CasesTable valuation={valuation} old={old} />
      <Implies implied={valuation.implied} old={old} />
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

/** The three values alone, each with its mark beside the close: the block and the lab show the same. */
export function CasesTable({ valuation: { cases, price, weak, range, alike, steady }, old }: { valuation: Valuation; old: boolean }) {
  if (!cases) return null;
  const marks = weakLines({ weak });
  const at = places(CASES.map((name) => cases[name].value), price);
  return (
    <>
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
    {range ? (
      <p className={cn("type-body max-w-3xl", old ? "text-ink-3" : "text-ink-2")} data-testid="valuation-range">
        {range}
      </p>
    ) : null}
    {alike ? (
      <p className={cn("type-body max-w-3xl", old ? "text-ink-3" : "text-ink-2")} data-testid="valuation-two-in-three">
        {alike.line}
      </p>
    ) : null}
    {steady ? (
      <p className={cn("type-body max-w-3xl", old ? "text-ink-3" : "text-ink-2")} data-testid="valuation-steady">
        {steady}
      </p>
    ) : null}
    {marks.map((line) => (
      <p key={line} className={cn("type-body max-w-3xl", old && "text-ink-3")} data-testid="valuation-weak">
        {line}
      </p>
    ))}
    </>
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
