// The News section (SPEC-0018 REQ-1815, REQ-1817): its tab row — one tab per region — above whichever region is open, the
// same row as Markets' (components/Menu.tsx).
import { TabRow } from "@/app/components/Menu";

export default function NewsLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <div className="flex flex-col gap-6 sm:gap-8">
      <TabRow section="/news" />
      {children}
    </div>
  );
}
