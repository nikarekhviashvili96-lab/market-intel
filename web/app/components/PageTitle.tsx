// The page title of the owner's order of 2026-12-26 (design/OWNER-ORDER-2026-12-26.md): "Page title 28/700 ... No long
// description under a page title; sources go in one small line at the end of the page." The right-hand slot is where
// Economy's countries and Today's three city times stand, in the title's row; on a narrow screen it wraps under it.
// There is no description prop on purpose.
export function PageTitle({
  title,
  mark,
  right,
}: {
  title: string;
  /** stands before the title: a section's Signal mark */
  mark?: React.ReactNode;
  /** stands at the right of the title, in its row */
  right?: React.ReactNode;
}) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
      <div className="flex min-w-0 items-center gap-3">
        {mark}
        <h1 className="type-page-title min-w-0 break-words">{title}</h1>
      </div>
      {right ? (
        <div data-testid="page-title-right" className="min-w-0">
          {right}
        </div>
      ) : null}
    </header>
  );
}
