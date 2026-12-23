// The Regulatory section (SPEC-0018 REQ-1815, REQ-1817): the Radar. Its one tab draws no row; a second entry in
// lib/menu.json makes the row appear by itself (components/Menu.tsx).
import { TabRow } from "@/app/components/Menu";

export default function RegulatoryLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className="flex flex-col gap-6 sm:gap-8">
      <TabRow section="/regulatory" />
      {children}
    </div>
  );
}
