// The small card "Valuation" of a company's page (D-772 point 1, D-782 point 3): the newest stored close and the way to the lab. Drawn on the
// server; opening the page calculates nothing. No valuation is saved yet, so the card has no place for one.
import Link from "next/link";
import { KPI_VALUE, SectionCard } from "@/app/components/SectionCard";
import { buttonClass } from "@/app/portfolio/ui";
import { LAB } from "@/lib/companies/lab-words";
import type { CardPrice } from "@/lib/companies/price-card";
import { SAY } from "@/lib/companies/valuation-words";

export default function PriceCard({ price, href }: { price: CardPrice; /** The address of the company's valuation. */ href: string }) {
  return (
    <SectionCard label={SAY.title} title={SAY.title}>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 max-sm:px-3" data-testid="price-card">
        {typeof price === "string" ? (
          <p className="type-body max-w-3xl min-w-0">{price}</p>
        ) : (
          <p className="flex min-w-0 flex-col gap-0.5">
            <span className={KPI_VALUE} data-price="">
              {price.text}
            </span>
            <span className="type-meta text-ink-2">Stored close of {price.day}, in US dollars</span>
          </p>
        )}
        <div className="flex flex-col gap-1 sm:items-end print:hidden">
          <Link href={href} prefetch={false} className={buttonClass("primary", "max-sm:self-start")} data-testid="generate-valuation">
            {LAB.generate}
          </Link>
          <p className="type-meta text-ink-2">{SAY.opensLab}</p>
        </div>
      </div>
    </SectionCard>
  );
}
