// "Updated Dec 12, 06:07 Tbilisi" (SPEC-0013 REQ-1323): when the newest successful run of a page's sources ended, in
// Tbilisi time — the moment the data on the page was last refreshed, not when the page was opened.
import { tbilisiTime } from "@/lib/load-digest";

export default function Updated({ at, failed = false, what = "Updated" }: { at: string | null; failed?: boolean; what?: string }) {
  if (!at) return null;
  return (
    <p className="text-xs text-muted-foreground" data-testid="updated">
      {what} <time dateTime={at}>{tbilisiTime(at)}</time> Tbilisi
      {failed ? " · the last update failed; showing what was stored before" : ""}
    </p>
  );
}
