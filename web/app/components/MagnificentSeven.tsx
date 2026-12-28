// The rows of "Magnificent 7" on the page Today (lib/magnificent-seven.ts): the day and the average once above them, then
// seven rows, each one link to the company's page. From 1024 px the card stands beside the taller comparison chart: the
// rows are equal and fill its height, so both cards end level; on a phone they stand compact under each other.
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { badgeOf } from "@/lib/change-tone";
import { companyHref } from "@/lib/company/format";
import { formatDate } from "@/lib/format";
import type { LogoProfile } from "@/lib/logos";
import { SEVEN, type SevenCard, type SevenRow } from "@/lib/magnificent-seven";
import { money, signedPct, signOf } from "@/lib/money-format";
import { TickerLogo } from "./Logo";
import Sparkline from "./Sparkline";

const Change = ({ pct, testId }: { pct: number | null; testId: string }) => (
  <Badge variant={badgeOf("owned", signOf(pct))} data-testid={testId}>{signedPct(pct)}</Badge>
);

function Row({ row, logo }: { row: SevenRow; logo?: LogoProfile }) {
  return (
    <li data-testid="seven-row" data-symbol={row.symbol} className="flex">
      <Link
        href={companyHref(row.symbol)}
        className="-mx-2 grid min-h-12 flex-1 grid-cols-[auto_minmax(0,1fr)_3rem_4.25rem] items-center gap-x-2.5 rounded-md px-2 py-1 hover:bg-hover/60 focus-visible:bg-hover/60 max-[359px]:grid-cols-[auto_minmax(0,1fr)_4.25rem] xl:grid-cols-[auto_minmax(0,1fr)_4.5rem_4.25rem] xl:gap-x-3"
      >
        <TickerLogo ticker={row.symbol} name={row.name} profile={logo} />
        <span className="flex min-w-0 flex-col">
          <span className="type-body truncate font-semibold">{row.name}</span>{" "}
          <span className="type-meta text-ink-3">{row.symbol}</span>{" "}
          {row.state !== "current" && row.date ? (
            <span className="type-meta text-ink-2" data-testid="seven-older">
              {row.state === "older" ? "close of" : "no close since"} <time dateTime={row.date}>{formatDate(row.date)}</time>
            </span>
          ) : null}
        </span>
        <span className="max-[359px]:hidden" data-testid="seven-line">
          <Sparkline points={row.line} />
        </span>
        <span className="flex flex-col items-end gap-0.5 tabular-nums">
          <span className="type-body font-medium" data-testid="seven-close">{money(row.close)}</span>{" "}
          {row.close === null ? null : <Change pct={row.pct} testId="seven-pct" />}
        </span>
      </Link>
    </li>
  );
}

export default function MagnificentSeven({ card, logos }: { card: SevenCard; logos: ReadonlyMap<string, LogoProfile> }) {
  return (
    <>
      {card.day ? (
        <p className="type-meta mb-1 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-ink-2" data-testid="seven-head">
          <span>
            Close of <time dateTime={card.day}>{formatDate(card.day)}</time>
          </span>
          {card.average === null ? null : (
            <span className="flex items-center gap-2">
              Average{card.counted < SEVEN.length ? ` of ${card.counted}` : ""} <Change pct={card.average} testId="seven-average" />
            </span>
          )}
        </p>
      ) : null}
      <ul className="flex flex-col divide-y divide-[var(--rule)] lg:grid lg:flex-1 lg:auto-rows-fr [--spark-surface:var(--card)]">
        {card.rows.map((row) => (
          <Row key={row.symbol} row={row} logo={logos.get(row.symbol)} />
        ))}
      </ul>
    </>
  );
}
