// The page title of the owner's order of 2026-12-26 (design/OWNER-ORDER-2026-12-26.md): "Page title 28/700 ... No long
// description under a page title; sources go in one small line at the end of the page." The right-hand slot is where
// Today's three city times stand, in the title's row; on a narrow screen it wraps under it.
// There is no description prop on purpose.
// With `band` (a country page, the owner's order of 2026-12-28, D-742) a photo lies behind the title and nothing else:
// the title stands at the band's foot, on a veil of the page's own colour, and the row of countries stands under the
// band, because no photo may lie behind other text. The look of the band: "country-band" in app/globals.css.
export function PageTitle({
  title,
  mark,
  after,
  right,
  band,
}: {
  title: string;
  /** stands before the title: a section's Signal mark, a country's flag */
  mark?: React.ReactNode;
  /** stands right behind the title and is no part of it: the small button of an explanation */
  after?: React.ReactNode;
  /** stands at the right of the title, in its row; under the band where there is one */
  right?: React.ReactNode;
  /** the photo behind the title: its file for a wide screen and for a phone */
  band?: { wide: string; narrow: string };
}) {
  const heading = (
    <div className="flex min-w-0 items-center gap-3">
      {mark}
      <h1 className="type-page-title min-w-0 break-words">{title}</h1>
      {after}
    </div>
  );
  return (
    <header className={band ? "flex flex-col gap-2 sm:gap-3" : "flex flex-wrap items-center justify-between gap-x-6 gap-y-2"}>
      {band ? (
        <div data-testid="country-band" className="country-band">
          <picture>
            <source media="(min-width: 640px)" srcSet={band.wide} width={2000} height={400} />
            <img src={band.narrow} alt="" width={828} height={264} decoding="async" />
          </picture>
          {heading}
        </div>
      ) : (
        heading
      )}
      {right ? (
        <div data-testid="page-title-right" className="min-w-0">
          {right}
        </div>
      ) : null}
    </header>
  );
}
