// A viewer of a non-shareable source sees the registry's title and this sentence, never its data or dates
// (REQ-006, AC-007).
import StaleBadge from "./StaleBadge";
import type { SeriesEntry } from "@/lib/registry";

export const NOT_SHARED_TEXT = "This data is not available to viewers yet";

export default function NotShared({ entry, stale }: { entry: SeriesEntry; stale: string | null }) {
  return (
    <article className="flex flex-col gap-2">
      <h1 className="text-lg font-semibold">{entry.shortTitle}</h1>
      <p className="text-sm text-muted">{entry.title}</p>
      <StaleBadge text={stale} />
      <p className="mt-2">{NOT_SHARED_TEXT}</p>
    </article>
  );
}
