// News and Radar items as cards (owner, 2026-12-08): a picture (News, through the image route) or the publisher's
// logo, the headline as a link to the publisher's own page (new tab), then the source with its logo, the
// category or theme as a badge, and how long ago it was published. Only stored facts are shown.
import Link from "next/link";
import { SourceLogo, Thumbnail } from "./Logo";
import PillRow from "./PillRow";
import { ThemeTag } from "./RadarFilters";
import SentimentChip from "./SentimentChip";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { formatDate, timeAgo } from "@/lib/format";
import type { Judgement } from "@/lib/load-digest";
import type { FeedItem } from "@/lib/load-feed";
import { wholeHttps } from "@/lib/main-story";
import { publisherDomain } from "@/lib/radar-institutions";
import type { ThemeName } from "@/lib/radar-theme";
import { cn } from "@/lib/utils";

/** `sentiment`: the AI digest's judgement of a News headline (SPEC-0008), when there is one. */
/** `label`: the topic beside the outlet; an empty one draws none (country news has no stored topic). */
/** `theme`: a Radar item's theme (SPEC-0013), shown as its coloured tag in place of the plain label badge. */
export type CardItem = FeedItem & { label: string; sentiment?: Judgement; theme?: ThemeName };

export default function FeedCards({ items, now, label, pictures }: { items: CardItem[]; now: Date; label: string; pictures: boolean }) {
  return (
    <Card className="gap-0 py-0">
      {/* the card of the owner's order of 2026-12-26: rows parted by a 1 px line, the card's padding at the sides */}
      <ul aria-label={label} className="divide-y divide-[var(--rule)]">
        {items.map((it) => (
          <li key={it.link} className="flex gap-3.5 px-[var(--card-pad)] py-3.5 sm:px-[var(--card-pad-wide)]">
            {pictures ? (
              <Thumbnail src={it.image_url} publisher={it.publisher} domain={publisherDomain(it.publisher)} />
            ) : (
              <SourceLogo name={it.publisher} domain={publisherDomain(it.publisher)} size={36} className="mt-0.5" />
            )}
            <span className="flex min-w-0 flex-col gap-1.5">
              {/* a stored address that is not whole https is no link: the title stands as text */}
              {wholeHttps(it.link) ? (
                <a
                  href={it.link}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block text-base leading-snug font-medium text-foreground decoration-primary/60 underline-offset-2 hover:underline"
                >
                  {/* the clamp is on the text, not on the link: a clamped link would cut off its own 44 px tap area (REQ-1624) */}
                  <span className="line-clamp-3">{it.title}</span>
                </a>
              ) : (
                <span className="line-clamp-3 text-base leading-snug font-medium text-foreground">{it.title}</span>
              )}
              <span className="type-meta flex flex-wrap items-center gap-x-2 gap-y-1 text-ink-2">
                <span className="flex items-center gap-1.5 font-medium text-foreground/80">
                  {pictures ? <SourceLogo name={it.publisher} domain={publisherDomain(it.publisher)} size={16} /> : null}
                  {it.publisher}
                </span>
                {it.theme ? (
                  <ThemeTag theme={it.theme} />
                ) : it.label ? (
                  <Badge variant="secondary" className="font-normal">
                    {it.label}
                  </Badge>
                ) : null}
                {it.sentiment ? <SentimentChip judgement={it.sentiment} /> : null}
                <time dateTime={it.published_at} title={formatDate(it.published_at.slice(0, 10))}>
                  {timeAgo(it.published_at, now)}
                </time>
              </span>
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** A row of filter chips, each a link that keeps the other filters (server-rendered, no script). */
/** `tone`: the surface the row sits on (PillRow's fade ends in its colour). */
export function Chips({ label, chips, tone = "background" }: { label: string; chips: { href: string; text: string; count?: number; current: boolean }[]; tone?: "background" | "card" }) {
  return (
    <nav aria-label={label}>
      <PillRow listClassName="gap-2" tone={tone}>
        {chips.map((c) => (
          <li key={c.href} className="shrink-0">
            <Link
              href={c.href}
              scroll={false}
              aria-current={c.current ? "page" : undefined}
              className={cn(
                "inline-flex min-h-11 items-center gap-1.5 rounded-full border bg-card px-3 text-[13px] whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground sm:min-h-8",
                "aria-[current=page]:border-primary aria-[current=page]:bg-primary aria-[current=page]:text-primary-foreground",
              )}
            >
              {c.text}
              {c.count !== undefined ? <span className="tabular-nums">{c.count}</span> : null}
            </Link>
          </li>
        ))}
      </PillRow>
    </nav>
  );
}
