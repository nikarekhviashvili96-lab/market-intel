// The Economy section (SPEC-0017 REQ-1702): its tab row — one tab per country of the list — above whichever country is
// open. The same row as Markets' (components/Menu.tsx).
import { TabRow } from "@/app/components/Menu";

export default function EconomyLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className="flex flex-col gap-6 sm:gap-8">
      <TabRow section="/economy" />
      {children}
    </div>
  );
}
