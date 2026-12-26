// The Markets section (owner, 2026-11-29): its tab row (components/Menu.tsx) above whichever tab is open. Each tab is its
// own route and loads only its own data; this layout asks for the reader's role and nothing else.
import { TabRow } from "@/app/components/Menu";

export default function MarketsLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className="flex flex-col gap-[var(--card-gap)]">
      <TabRow section="/markets" />
      {children}
    </div>
  );
}
