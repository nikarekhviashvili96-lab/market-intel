// The Regulatory section (SPEC-0018 REQ-1815, REQ-1817): the Radar and, for the owner alone, the Newsletter (PLAN-0006
// T20) — two entries in lib/menu.json, so the row of tabs draws itself (components/Menu.tsx).
import { TabRow } from "@/app/components/Menu";

export default function RegulatoryLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className="flex flex-col gap-6 sm:gap-8">
      <TabRow section="/regulatory" />
      {children}
    </div>
  );
}
