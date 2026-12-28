// The credit of our topic photos (D-739), one sentence of a page's line of sources: per licence, with a link to its text,
// the authors, each with a link to the photo's page, and what was changed — for the photos of this page whose licence asks
// for it (docs/domain/news-photos.md). Nothing when none does. On a phone the links take a finger, like FRED's terms.
import { Fragment } from "react";
import { bandCreditOf } from "@/lib/country-faces";
import { creditsOf } from "@/lib/topic-photo";

const LINK = "inline-flex min-h-11 items-center underline underline-offset-2 sm:min-h-0";

export default function PhotoCredits({ photos }: { photos: readonly string[] }) {
  const credits = creditsOf(photos);
  if (!credits.length) return null;
  const licences = [...new Map(credits.map((c) => [c.licence, c.licence_url]))].sort(([a], [b]) => a.localeCompare(b));
  return (
    <p data-testid="photo-credits">
      Topic photos (not of the events), cropped{credits.some((c) => c.changes !== "cropped") ? ", some retouched" : null}:{" "}
      {licences.map(([licence, url], i) => (
        <Fragment key={licence}>
          {i ? "; " : null}
          <a href={url} rel="noopener noreferrer" className={LINK}>{licence}</a>
          {" by "}
          {credits.filter((c) => c.licence === licence).map((c, j) => (
            <Fragment key={c.page}>
              {j ? ", " : null}
              <a href={c.page} rel="noopener noreferrer" className={LINK}>{c.author}</a>
            </Fragment>
          ))}
        </Fragment>
      ))}
      .
    </p>
  );
}

/** The credit of a country page's photo band (D-742; docs/domain/country-photos-and-flags.md), one sentence of the same
 *  line: the licence with a link to its text, the author with a link to the photo's page, and that it was cropped. */
export function BandCredit({ slug }: { slug: string }) {
  const c = bandCreditOf(slug);
  if (!c) return null;
  return (
    <p data-testid="band-credit">
      Photo at the top of the page, {c.changes}:{" "}
      <a href={c.licence_url} rel="noopener noreferrer" className={LINK}>{c.licence}</a>
      {" by "}
      <a href={c.page} rel="noopener noreferrer" className={LINK}>{c.author}</a>
      .
    </p>
  );
}
