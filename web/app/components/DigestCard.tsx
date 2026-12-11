// SPEC-0008 REQ-805: one digest — headline, bullets, "watch next", its date and the note that Claude wrote the words
// around the engine's numbers (ingest/digest_guard.py checked each one before it was stored).
import Link from "next/link";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { formatDate } from "@/lib/format";
import type { Digest } from "@/lib/load-digest";

export default function DigestCard({ digest, title, archiveLink }: { digest: Digest; title: string; archiveLink: boolean }) {
  const b = digest.body;
  return (
    <Card className="gap-3" data-testid="digest">
      <CardHeader className="flex flex-row flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <div className="flex min-w-0 flex-col gap-1">
          <span className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">{title}</span>
          <h2 className="text-lg leading-snug font-semibold text-balance sm:text-xl">{b.headline}</h2>
        </div>
        {archiveLink ? (
          <Link href="/markets/digest" className="inline-flex min-h-11 items-center text-xs text-primary underline-offset-2 hover:underline">
            All digests
          </Link>
        ) : null}
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <ul className="flex list-disc flex-col gap-1.5 pl-5 text-sm leading-relaxed marker:text-muted-foreground">
          {b.bullets.map((x, i) => (
            <li key={i}>{x}</li>
          ))}
        </ul>
        <p className="text-sm">
          <span className="font-medium">Watch next: </span>
          {b.watch_next}
        </p>
        <p className="text-xs text-muted-foreground">
          As of {formatDate(digest.date)} · AI-written from the engine&apos;s numbers — every figure is checked against
          the stored data before it is shown.
        </p>
      </CardContent>
    </Card>
  );
}
