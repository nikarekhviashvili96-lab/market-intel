// The Regulatory section (SPEC-0018 REQ-1817): the Radar. This layout loads nothing. Until PLAN-0005 T4b draws the tab
// rows from the menu's list (one visible tab: no row) it shows Markets' row, as the Radar did there.
import { Suspense } from "react";
import { MarketsTabs, TabList } from "@/app/components/AppNav";

export default function RegulatoryLayout({ children }: Readonly<{ children: React.ReactNode }>) {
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
