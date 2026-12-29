// The Economy section (SPEC-0017 REQ-1702). Its row of countries is drawn by the country page itself, under the title's
// photo band (app/economy/[country]/page.tsx).
export default function EconomyLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <div className="flex flex-col gap-[var(--card-gap)]">{children}</div>;
}
