// The credit of our topic photos (D-739), one sentence of a page's line of sources: the author with a link to the photo's
// page, the licence with its text, and that the photo was cropped — for the photos of this page whose licence asks for it
// (docs/domain/news-photos.md). Nothing when none does.
import { Fragment } from "react";
import { creditsOf } from "@/lib/topic-photo";

export default function PhotoCredits({ photos }: { photos: readonly string[] }) {
  const credits = creditsOf(photos);
  if (!credits.length) return null;
  return (
    <p data-testid="photo-credits">
      Topic photos (not of the events), cropped:{" "}
      {credits.map((c, i) => (
        <Fragment key={c.page}>
          {i ? "; " : null}
          <a href={c.page} rel="noopener noreferrer" className="underline underline-offset-2">{c.author}</a>,{" "}
          <a href={c.licence_url} rel="noopener noreferrer" className="underline underline-offset-2">{c.licence}</a>
        </Fragment>
      ))}
      .
    </p>
  );
}
