// The Economy section (SPEC-0017 REQ-1702): its tab bar — one tab per country of the list — above whichever country is
// open. The same bar as Markets'; this layout loads nothing.
import { Suspense } from "react";
import { EconomyTabs, SectionTabList } from "@/app/components/AppNav";
import { COUNTRY_TABS } from "@/lib/economy/countries";

export default function EconomyLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className="flex flex-col gap-6 sm:gap-8">
      {/* the current tab is known only at request time: the bar streams in with it */}
      <Suspense fallback={<SectionTabList path={null} label="Economy" tabs={COUNTRY_TABS} />}>
        <EconomyTabs tabs={COUNTRY_TABS} />
      </Suspense>
      {children}
    </div>
  );
}
