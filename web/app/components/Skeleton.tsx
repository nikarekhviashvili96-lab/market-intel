// SPEC-0016 REQ-1606: the page's frame shows at once — header, navigation and title are in the first bytes — and each
// data block has a grey placeholder of about its own shape until its data arrives. Server components, no script; the
// pulse stops for a visitor who asked for reduced motion. `role="status"` tells a screen reader the block is loading.
import { cn } from "@/lib/utils";

export function Bone({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cn("rounded-md bg-muted motion-safe:animate-pulse", className)} />;
}

function Block({ label, className, children }: { label: string; className?: string; children: React.ReactNode }) {
  return (
    <div role="status" aria-label={`Loading ${label}`} data-testid="skeleton" data-skeleton="" className={cn("flex flex-col gap-3", className)}>
      {children}
    </div>
  );
}

/** A row of tile-sized placeholders on the tile grid. */
export function TilesSkeleton({ count = 8, label = "figures" }: { count?: number; label?: string }) {
  return (
    <Block label={label}>
      <Bone className="h-3 w-24" />
      {/* the cards' own grid: 16 px between the placeholders, as between the cards that replace them */}
      <div className="grid grid-cols-1 gap-[var(--card-gap)] md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {Array.from({ length: count }, (_, i) => (
          <Bone key={i} className="h-28 rounded-panel" />
        ))}
      </div>
    </Block>
  );
}

/** A card-sized placeholder where a chart or a text card will stand. */
export function CardSkeleton({ label = "chart", className }: { label?: string; className?: string }) {
  return (
    <Block label={label}>
      <Bone className={cn("h-80 rounded-panel", className)} />
    </Block>
  );
}

/** Lines of a list or the rows of a table. */
export function RowsSkeleton({ rows = 8, label = "list" }: { rows?: number; label?: string }) {
  return (
    <Block label={label} className="gap-2">
      {Array.from({ length: rows }, (_, i) => (
        <Bone key={i} className="h-11 rounded-[10px]" />
      ))}
    </Block>
  );
}

/** A filter or pill row. */
export function PillsSkeleton({ count = 5, label = "filters" }: { count?: number; label?: string }) {
  return (
    <Block label={label} className="flex-row flex-wrap gap-2">
      {Array.from({ length: count }, (_, i) => (
        <Bone key={i} className="h-9 w-24 rounded-full" />
      ))}
    </Block>
  );
}
