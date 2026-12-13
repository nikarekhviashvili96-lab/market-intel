// The Portfolio section (SPEC-0005 REQ-500): its sub-tab bar — Watchlist · Portfolios — above whichever tab is open,
// the same bar as Markets'. Each tab is its own route and loads only its own data; this layout loads nothing.
import { Suspense } from "react";
import { PortfolioTabs, SectionTabList } from "@/app/components/AppNav";
import { PORTFOLIO_TABS } from "@/lib/nav";

export default function PortfolioLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className="flex flex-col gap-6 sm:gap-8">
      <Suspense fallback={<SectionTabList path={null} label="Portfolio" tabs={PORTFOLIO_TABS} />}>
        <PortfolioTabs />
      </Suspense>
      {children}
    </div>
  );
}
