// A viewer of a non-shareable source sees the registry's title and this sentence, never its data or dates
// (REQ-006, AC-007).
import StaleBadge from "./StaleBadge";
import type { SeriesEntry } from "@/lib/registry";

export const NOT_SHARED_TEXT = "This data is not available to viewers yet";

export default function NotShared({ entry, stale }: { entry: SeriesEntry; stale: string | null }) {
  return (
    <article className="flex flex-col gap-2">
      <h1 className="font-serif text-3xl font-semibold tracking-tight sm:text-4xl">{entry.shortTitle}</h1>
      <p className="text-sm text-muted-foreground">{entry.title}</p>
      <StaleBadge text={stale} />
      <p className="mt-4 rounded-panel border bg-card p-4">{NOT_SHARED_TEXT}</p>
    </article>
  );
}
