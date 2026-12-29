"use client";

// The main story's picture on the page Today (SPEC-0023 REQ-2304): the one stored with the news item the digest cites,
// through the site's image route — the page checks the host first, and that it is no logo (lib/story-picture.ts) — with
// that item's title under it. Without one, or when it does not load: our own photo for the story's topic (D-739), a file
// of the site, with nothing under it but its credit. The box has its size before the picture arrives, so nothing jumps.
import Image from "next/image";
import { useState } from "react";

export default function StoryPicture({ src, photo, credit, children }: { src: string | null; photo: string; credit: React.ReactNode; children: React.ReactNode }) {
  const [failed, setFailed] = useState(false);
  const own = src && !failed ? src : null;
  const caption = own ? children : credit;
  return (
    <figure className="flex w-full max-w-96 shrink-0 flex-col gap-2 sm:w-64 xl:w-72" data-testid="today-story-picture">
      <span aria-hidden="true" className="relative block aspect-video w-full overflow-hidden rounded-panel border bg-muted">
        {own ? (
          <Image src={own} alt="" fill sizes="384px" loading="eager" fetchPriority="high" className="object-cover" onError={() => setFailed(true)} />
        ) : (
          <Image src={photo} alt="" fill unoptimized loading="eager" fetchPriority="high" className="object-cover dark:brightness-90" data-testid="topic-photo" />
        )}
      </span>
      {caption ? (
        <figcaption className="text-xs text-muted-foreground" data-testid={own ? "today-story-credit" : "today-photo-credit"}>
          {caption}
        </figcaption>
      ) : null}
    </figure>
  );
}
