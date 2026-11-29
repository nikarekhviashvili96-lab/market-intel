// The stale badge (REQ-003): its text comes from lib/series-data.ts staleBadge(); nothing is shown when fresh.
export default function StaleBadge({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <p role="status" className="w-fit rounded-md border border-warn/40 bg-warn/10 px-2 py-1 text-sm text-warn">
      {text}
    </p>
  );
}
