// The Regulatory section (SPEC-0018 REQ-1815, REQ-1817): the Radar and, for the owner alone, the Newsletter (PLAN-0006
// T20) and Research (PLAN-0016, the owner's order of 2026-12-28) — three entries in lib/menu.json, so the row of tabs draws itself (components/Menu.tsx).
import { TabRow } from "@/app/components/Menu";

export default function RegulatoryLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className="flex flex-col gap-[var(--card-gap)]">
      <TabRow section="/regulatory" />
      {children}
    </div>
  );
}
