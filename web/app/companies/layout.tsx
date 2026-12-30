// The Companies section (the owner's order of 2026-12-30; PLAN-0017, deviations): the owner's companies and Compare, two entries in
// lib/menu.json, both his alone, so the row of tabs draws itself for him and for nobody else (components/Menu.tsx). Each page decides
// on the server who may open it.
import { TabRow } from "@/app/components/Menu";

export default function CompaniesLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className="flex flex-col gap-[var(--card-gap)]">
      <TabRow section="/companies" />
      {children}
    </div>
  );
}
