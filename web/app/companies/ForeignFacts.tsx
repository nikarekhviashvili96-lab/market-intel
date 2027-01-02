// "Its shares and its reports": what a reader must know of a company from outside the United States before he compares its price with its figures
// (SPEC-0028 REQ-2863). Stored text only, every string a text node.
import { CARD } from "@/app/components/CardBlock";
import type { Fact } from "@/lib/companies/foreign-report";
import { cn } from "@/lib/utils";

export default function ForeignFacts({ facts }: { facts: readonly Fact[] }) {
  return (
    <section className={cn(CARD, "flex flex-col gap-2")} data-testid="foreign-facts">
      <h2 className="type-card-title">Its shares and its reports</h2>
      <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
        {facts.map(({ name, text, more }) => (
          <div key={name} className="flex min-w-0 flex-col gap-0.5">
            <dt className="type-meta text-ink-2">{name}</dt>
            <dd className="type-body break-words font-semibold">{text}</dd>
            {more ? <dd className="type-meta break-words text-ink-2">{more}</dd> : null}
          </div>
        ))}
      </dl>
    </section>
  );
}
