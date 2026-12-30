"use client";

// The logo tile (DESIGN.md section 5; SPEC-0016 REQ-1616, was a round badge): a square tile with a 6 px radius, a 1 px rule
// border and a neutral fill, two letters drawn at once, the picture fading in over it when
// it arrives, so nothing moves; a picture that fails tries the next one tied to the company (lib/logos.ts logoSources:
// its website's logo, its issuer's, FMP's for a US ticker), and when none loads the initials stay. Ticker logos come
// through the site's image route (next/image); publisher and regulator logos are the site's own files.
import Image from "next/image";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { domainLogoUrl, initialsOf, sourceInitials, isAllowedImage, isLogoShape, logoSources, sourceLogoPath, type LogoProfile } from "@/lib/logos";

function Circle({ label, srcs, size, optimized, className, from }: { label: string; srcs: string[]; size: number; optimized: boolean; className?: string; from?: string }) {
  const [tried, setTried] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const src = srcs[tried] ?? null;
  // a site's own file (/logos/…) is served as it is; only an outside picture goes through the image route and is judged
  const remote = src?.startsWith("https://") ?? false;
  return (
    <span
      aria-hidden="true"
      className={cn("relative inline-grid shrink-0 place-items-center overflow-hidden rounded-tile border border-rule bg-[var(--logo-tile)] font-semibold text-ink-2 select-none", className)}
      style={{ width: size, height: size, fontSize: Math.round(size * (label.length > 1 ? 0.36 : 0.42)), letterSpacing: label.length > 1 ? "-0.02em" : undefined }}
      data-logo={loaded ? "picture" : "initials"}
      data-logo-from={from}
    >
      {label}
      {src ? (
        <Image
          key={src}
          src={src}
          alt=""
          width={size}
          height={size}
          unoptimized={!optimized || !remote}
          onLoad={(e) => {
            // a ticker logo is about square; a wide or tall picture is a photo or a banner (jnj.com on Hunter, BGEO.L on
            // FMP, 2026-12-11), not the company's mark: try the next source instead (the site's own publisher logos are not judged)
            const { naturalWidth: w, naturalHeight: h } = e.currentTarget;
            if (optimized && remote && !isLogoShape(w, h)) {
              setTried((t) => t + 1);
              return;
            }
            setLoaded(true);
          }}
          onError={() => {
            setLoaded(false);
            setTried((t) => t + 1);
          }}
          className={cn(
            "absolute inset-0 size-full object-contain p-[15%] transition-opacity duration-300 dark:saturate-[0.8] dark:brightness-95",
            loaded ? "opacity-100" : "opacity-0",
          )}
        />
      ) : null}
    </span>
  );
}

/** A ticker's logo — the one component every page uses for it (Watchlist, Portfolios, Overview, the company page), with
 *  the profile from lib/logos.ts logoProfileOf: `profile` (website, fund issuer) ties it to the company, `name` gives
 *  the initials. `data-logo-from` names the sources it tries, in order ("website issuer fmp"; empty: initials only).
 *  `pictured={false}`: the initials alone, and no picture is asked for — a list that changes with every letter typed would
 *  spend one request of the image route on each company passed over. */
export function TickerLogo({ ticker, name, profile, size = 28, className, pictured = true }: { ticker: string; name?: string | null; profile?: LogoProfile; size?: number; className?: string; pictured?: boolean }) {
  const sources = pictured ? logoSources(ticker, profile) : [];
  const srcs = sources.map((s) => s.src);
  return (
    <Circle
      key={srcs.join(" ")}
      label={initialsOf(ticker, name)}
      srcs={srcs}
      size={size}
      optimized
      className={className}
      from={sources.map((s) => s.source).join(" ")}
    />
  );
}

/** A publisher's or regulator's logo: the site's saved file; with `domain` (SPEC-0013: the Radar's institutions and the AI
 *  news sources, lib/radar-institutions.ts), Hunter's logo of that official domain when no file is saved. */
export function SourceLogo({ name, size = 20, className, domain }: { name: string; size?: number; className?: string; domain?: string | null }) {
  const path = sourceLogoPath(name);
  const srcs = [...(path ? [path] : []), ...(domain ? [domainLogoUrl(domain)] : [])];
  return <Circle key={srcs.join(" ")} label={sourceInitials(name)} srcs={srcs} size={size} optimized={Boolean(domain)} className={className} />;
}

/** A headline's picture (News cards): the story's own through the image route; without one, or when it fails to load, the
 *  photo of our library (`photo`, a file of the site). Never a logo or initials (D-739). */
export function Thumbnail({ src, photo }: { src: string | null; photo: string }) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const show = isAllowedImage(src) && !failed;
  return (
    <span aria-hidden="true" className="relative grid h-16 w-24 shrink-0 place-items-center overflow-hidden rounded-lg bg-muted sm:h-[72px] sm:w-28">
      {show ? (
        <Image
          src={src}
          alt=""
          fill
          sizes="128px"
          onLoad={() => setLoaded(true)}
          onError={() => setFailed(true)}
          className={cn("object-cover transition-opacity duration-300", loaded ? "opacity-100" : "opacity-0")}
        />
      ) : (
        <Image src={photo} alt="" width={336} height={224} unoptimized className="size-full object-cover dark:brightness-90" data-testid="topic-photo" />
      )}
    </span>
  );
}
