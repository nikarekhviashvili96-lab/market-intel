// The News section (SPEC-0018 REQ-1817): the tab bar above whichever region is open. This layout loads nothing. Until
// PLAN-0005 T4b gives the section its own row (Global, AI, Georgia) it shows Markets' row, as the News page did there.
import { Suspense } from "react";
import { MarketsTabs, TabList } from "@/app/components/AppNav";

export default function NewsLayout({ children }: Readonly<{ children: React.ReactNode }>) {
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
