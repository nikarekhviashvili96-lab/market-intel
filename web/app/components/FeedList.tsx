// A list of News or Radar items (SPEC-0004): the headline as a link to the publisher's own page (new tab), then the
// source, the category as a pill, and how long ago it was published. Only the five stored facts are shown. `category`
// replaces the stored category with one worked out from the headline (News: lib/news-category.ts, D-040).
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { formatDate, timeAgo } from "@/lib/format";
import type { FeedItem } from "@/lib/load-feed";

export default function FeedList({
  items,
  now,
  label,
  category = (it) => it.category,
}: {
  items: FeedItem[];
  now: Date;
  label: string;
  category?: (it: FeedItem) => string;
}) {
  return (
    <Card className="gap-0 py-0">
      <ul aria-label={label} className="divide-y">
        {items.map((it) => (
          <li key={it.link} className="flex flex-col gap-1.5 px-4 py-3.5">
            <a
              href={it.link}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[15px] leading-snug font-medium text-foreground decoration-primary/60 underline-offset-2 hover:underline"
            >
              {it.title}
            </a>
            <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
              <span className="font-medium text-foreground/80">{it.publisher}</span>
              <Badge variant="secondary" className="font-normal">
                {category(it)}
              </Badge>
              <time dateTime={it.published_at} title={formatDate(it.published_at.slice(0, 10))}>
                {timeAgo(it.published_at, now)}
              </time>
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}
