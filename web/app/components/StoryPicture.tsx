"use client";

// The main story's picture on the page Today (SPEC-0023 REQ-2304): the one stored with the news item the digest cites,
// through the site's image route — the page checks the host first (lib/logos.ts isAllowedImage). The box has its size
// before the picture arrives, so nothing jumps; a picture that does not load takes its box and its caption with it.
import Image from "next/image";
import { useState } from "react";

export default function StoryPicture({ src, children }: { src: string; children: React.ReactNode }) {
  const [failed, setFailed] = useState(false);
  if (failed) return null;
  return (
    <figure className="flex w-full max-w-96 shrink-0 flex-col gap-2 sm:w-64 xl:w-72" data-testid="today-story-picture">
      <span className="relative block aspect-video w-full overflow-hidden rounded-panel border bg-muted">
        <Image src={src} alt="" fill sizes="384px" loading="eager" fetchPriority="high" className="object-cover" onError={() => setFailed(true)} />
      </span>
      <figcaption className="text-xs text-muted-foreground" data-testid="today-story-credit">
        {children}
      </figcaption>
    </figure>
  );
}
