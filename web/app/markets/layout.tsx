// The Markets section (owner, 2026-11-29): its sub-tab bar above whichever tab is open. Each tab is its own route and
// loads only its own data; this layout loads nothing.
import { Suspense } from "react";
import { MarketsTabs, TabList } from "@/app/components/AppNav";

export default function MarketsLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className="flex flex-col gap-6 sm:gap-8">
      {/* the current tab is known only at request time: the bar streams in with it */}
      <Suspense fallback={<TabList path={null} />}>
        <MarketsTabs />
      </Suspense>
      {children}
    </div>
  );
}
