// "What this company is" on a company's page (SPEC-0028 REQ-2806): the seven values, each with where it comes from and its mark while it is not
// confirmed. He confirms or corrects with one press (SayTrait.tsx). Folded where the page has figures to show, open where it has none yet.
import { CARD } from "@/app/components/CardBlock";
import FlagMark from "@/app/components/FlagMark";
import type { CompanyRow } from "@/lib/companies/load";
import { COUNTRY, flagOf, KINDS, mainCountry, traitRows, type Traits } from "@/lib/companies/traits";
import { COUNTRY_CHOICES } from "@/lib/companies/trait-countries";
import { cn } from "@/lib/utils";
import SayTrait from "./SayTrait";

const FINANCIAL: Record<string, string> = { bank: "bank", insurer: "insurer", other: "other_financial" };

/** Whether the figures on the page were read for another kind than the one that stands now: they follow with the next reading. */
function waits(company: Pick<CompanyRow, "kind" | "financial_kind">, kind: string | null): boolean {
  if (!kind) return false;
  const read = company.kind === "financial" ? FINANCIAL[company.financial_kind ?? "other"] : "ordinary";
  return read !== (kind === "payment_network" ? "ordinary" : kind);
}

/** `traits` null: they could not be read. */
export default function WhatItIs({ company, traits, open }: { company: Pick<CompanyRow, "id" | "kind" | "financial_kind">; traits: Traits | null; open: boolean }) {
  const rows = traits ? traitRows(traits) : [];
  const country = traits ? mainCountry(traits) : null;
  const short = [country && `${country.title}${country.mark ? " (not confirmed yet)" : ""}`, rows.find((row) => row.trait === "kind")?.value].filter(Boolean).join(" · ");
  return (
    <details open={open} className={cn(CARD, "group/what")} data-testid="what-it-is">
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
        <span className="type-card-title">What this company is</span>
        <span className="type-meta text-right text-ink-2 group-open/what:hidden">{short}</span>
      </summary>
      {rows.length ? (
        <ul className="mt-2 flex flex-col divide-y divide-[var(--rule)]">
          {rows.map(({ trait, name, value, raw, mark, source, open: toConfirm, his }) => {
            const flag = raw && COUNTRY.test(raw) ? flagOf(raw) : null;
            return (
              <li key={trait} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start sm:justify-between sm:gap-4" data-trait={trait}>
                <div className="flex min-w-0 flex-col gap-0.5">
                  <h3 className="type-meta text-ink-2">{name}</h3>
                  <p className="type-body">
                    {flag ? (
                      <span className="mr-1.5 inline-block align-[-1px]">
                        <FlagMark flag={flag} height={12} />
                      </span>
                    ) : null}
                    <span className={raw === null ? "text-ink-3" : "font-semibold"}>{value}</span>
                    {mark ? (
                      <span className="type-meta text-ink-2" data-testid="trait-mark">
                        {" "}
                        ({mark})
                      </span>
                    ) : null}
                  </p>
                  <p className="type-meta max-w-2xl break-words text-ink-2">{source}</p>
                  {trait === "sector" ? <p className="type-meta max-w-2xl text-ink-2">The list&rsquo;s sector follows the playbook, not these words.</p> : null}
                  {trait === "kind" && waits(company, raw) ? <p className="type-meta max-w-2xl text-ink-2">The figures of this page were read for another kind. They follow with the next reading of the company.</p> : null}
                </div>
                {his ? (
                  <SayTrait company={company.id} trait={trait} name={name} value={raw} shown={value} confirm={toConfirm} choices={trait === "sector" ? null : trait === "kind" ? Object.entries(KINDS) : COUNTRY_CHOICES} />
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="type-body mt-2 text-ink-2">{traits ? "Not read yet: the next reading of the company finds it." : "Could not be read just now."}</p>
      )}
    </details>
  );
}
