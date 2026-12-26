// The Economy section (SPEC-0017 REQ-1702). Its row of countries no longer stands above the page: by the owner's order
// of 2026-12-26 "Economy's countries stand in one row to the right of the page title", so the country page draws it in
// its title's row (app/economy/[country]/page.tsx).
export default function EconomyLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <div className="flex flex-col gap-[var(--card-gap)]">{children}</div>;
}
