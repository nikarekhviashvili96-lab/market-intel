// The Portfolio section (SPEC-0005 REQ-500): its tab row above whichever tab is open, the same row as Markets'
// (components/Menu.tsx). Each tab is its own route and loads only its own data.
import { TabRow } from "@/app/components/Menu";

export default function PortfolioLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className="flex flex-col gap-[var(--card-gap)]">
      <TabRow section="/portfolio" />
      {children}
    </div>
  );
}
