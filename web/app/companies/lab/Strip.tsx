// The strip on top of the lab (D-772 point 3): it stays in view under the site's own bar. On a phone the first three figures stand large and
// the others in one line that scrolls inside itself. What the price implies is Base's, whichever case is shown, and says so.
import { CARD } from "@/app/components/CardBlock";
import ScrollHint from "@/app/components/ScrollHint";
import type { LabValuation } from "@/lib/companies/lab-ask";
import type { Case, Num } from "@/lib/companies/valuation";
import { CASE_NAMES, dollars, SAY, weakShort } from "@/lib/companies/valuation-words";
import { cn } from "@/lib/utils";

const DRIVEN: Record<string, string> = { growth: "average growth a year", margin: "margin" };
const percent = (one: Num | string | null | undefined): string | null => (one && typeof one !== "string" ? `${one.text}%` : null);
type Cell = { id: string; name: string; value: string | null; after?: string };

export default function Strip({ valuation, which, implied, old }: { valuation: LabValuation; which: Case; implied: boolean; old: boolean }) {
  const { cases, price, priceDay, impliedAt, lab } = valuation;
  const its = cases![which];
  const end = lab?.views?.cases[which]?.discounting?.terminal;
  const first: Cell[] = [
    { id: "value", name: `Value, ${CASE_NAMES[which]}`, value: its.value && dollars(its.value) },
    { id: "price", name: priceDay && price ? `Price, ${priceDay}` : "Price", value: price && dollars(price) },
    { id: "difference", name: "Difference", value: percent(its.difference) },
  ];
  const rest: Cell[] = [
    { id: "wacc", name: "WACC", value: percent(valuation.cost.used) },
    { id: "growth_forever", name: "Growth for ever", value: percent(its.inputs.growth_forever.used) },
    ...(implied ? [{ id: "implied", name: "Price implies", value: percent(impliedAt?.at), after: impliedAt ? `${DRIVEN[impliedAt.driver] ?? impliedAt.driver}${which === "base" ? "" : ", in Base"}` : undefined }] : []),
    { id: "terminal", name: "Terminal value", value: percent(end?.share), after: "of the value" },
  ];
  const none = <span className="type-body font-normal text-ink-2">none</span>;
  const weak = weakShort(valuation, which);
  return (
    <div className="sticky top-[var(--site-bar-h)] z-20 bg-background max-sm:-mx-4 sm:pt-1" data-testid="lab-strip" data-old={old}>
      <dl className={cn(CARD, "grid grid-cols-[1fr_1.25fr_0.9fr] p-0! max-sm:rounded-none max-sm:border-x-0 lg:flex", old && "text-ink-3")}>
        {[...first, ...rest].map(({ id, name, value, after }, i) => (
          <div key={id} className={cn("flex min-w-0 flex-col px-3 py-2.5 sm:px-4", i ? "border-l" : "", i ? "lg:flex-1" : "lg:flex-[1.25]", i > 2 && "max-lg:hidden")} data-strip={id}>
            <dt className={cn("type-meta", !old && "text-ink-2")}>{name}</dt>
            <dd className={cn("leading-tight font-semibold", i ? "text-[16px] lg:text-[19px]" : "text-[20px] lg:text-[25px]", i && "lg:mt-0.5")}>
              {value ?? none}{value && after ? " " : null}
              {value && after ? <span className={cn("type-meta ml-0.5 font-normal", !old && "text-ink-2")}>{after}</span> : null}
            </dd>
          </div>
        ))}
      </dl>
      <div className={cn("border-b bg-card lg:hidden", old && "text-ink-3")}>
        <ScrollHint>
          <dl className="flex w-max">
            {rest.map(({ id, name, value, after }) => (
              <div key={id} className="type-meta flex gap-1 px-3 py-2 whitespace-nowrap sm:px-4" data-strip={`${id}-small`}>
                <dt className={cn(!old && "text-ink-2")}>{name}</dt>
                <dd>
                  <span className="font-semibold">{value ?? "none"}</span>
                  {value && after ? ` ${after}` : ""}
                </dd>
              </div>
            ))}
          </dl>
        </ScrollHint>
      </div>
      {its.day === "balance sheet" ? <p className="type-meta bg-card px-4 pb-2 text-ink-2">{SAY.noClose}</p> : null}
      {weak ? (
        <p className={cn("type-meta border-b bg-card px-3 py-1.5 sm:px-4", old ? "text-ink-3" : "text-ink-2")} data-testid="lab-strip-weak">
          {weak}
        </p>
      ) : null}
    </div>
  );
}
