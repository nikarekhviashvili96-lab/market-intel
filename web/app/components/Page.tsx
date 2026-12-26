// The one line a block shows when it has nothing to show. The page title, the cards, the sources line and the
// "no access" card live in PageTitle.tsx, CardBlock.tsx and SectionCard.tsx (the owner's order of 2026-12-26: "so that
// no old look is left" — the old header, chart card, tile grid and sources footer that stood here are gone).

export function NoData({ children = "No data has been loaded yet." }: { children?: React.ReactNode }) {
  return <p className="type-body px-2 py-10 text-center text-muted-foreground">{children}</p>;
}
