"use client";

// The logo tile (DESIGN.md section 5; SPEC-0016 REQ-1616, was a round badge): a square tile with a 6 px radius, a 1 px rule
// border and a neutral fill, two letters drawn at once; when a picture arrives the letters fade out as it fades in, so
// nothing moves, and the tile turns light, or dark for a white mark, as the picture's own pixels say (lib/logo-look.ts,
// D-764); a picture that fails or is almost empty tries the next one tied to the company (lib/logos.ts logoSources:
// its website's logo, its issuer's, FMP's for a US ticker), and when none loads the initials stay. Ticker logos come
// through the site's image route (next/image); publisher and regulator logos are the site's own files.
import Image from "next/image";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { lookOf, type LogoLook } from "@/lib/logo-look";
import { domainLogoUrl, initialsOf, sourceInitials, isAllowedImage, isLogoShape, logoSources, routedLogo, sourceLogoPath, type LogoProfile } from "@/lib/logos";

/** The longer side of the small copy a picture is judged on. */
const JUDGED = 96;
/** How a picture stands when its pixels cannot be read: whole, on the light tile. */
const PLAIN: LogoLook = { tile: "light", place: { left: 0.13, top: 0.13, width: 0.74, height: 0.74 } };

/** Judges a loaded picture by its own pixels (lib/logo-look.ts); null: nothing is to be seen on it. */
function judge(img: HTMLImageElement): LogoLook | null {
  const zoom = Math.min(1, JUDGED / Math.max(img.naturalWidth, img.naturalHeight));
  const [width, height] = [Math.max(1, Math.round(img.naturalWidth * zoom)), Math.max(1, Math.round(img.naturalHeight * zoom))];
  let data: Uint8ClampedArray;
  try {
    const canvas = document.createElement("canvas");
    [canvas.width, canvas.height] = [width, height];
    const pen = canvas.getContext("2d", { willReadFrequently: true })!;
    pen.drawImage(img, 0, 0, width, height);
    data = pen.getImageData(0, 0, width, height).data;
  } catch {
    return PLAIN; // a browser that gives no pixels: the picture is shown all the same
  }
  return lookOf({ data, width, height });
}

const share = (part: number): string => `${(part * 100).toFixed(2)}%`;

function Circle({ label, srcs, size, judgeShape, className, from }: { label: string; srcs: string[]; size: number; /** An outside logo that is no mark but a photo or a banner is passed over. */ judgeShape: boolean; className?: string; from?: string }) {
  const [tried, setTried] = useState(0);
  const [look, setLook] = useState<LogoLook | null>(null);
  const src = srcs[tried] ?? null;
  const next = () => {
    setLook(null);
    setTried((t) => t + 1);
  };
  return (
    <span
      aria-hidden="true"
      className={cn("relative inline-grid shrink-0 place-items-center overflow-hidden rounded-tile border border-rule font-semibold text-ink-2 select-none", look && "transition-colors duration-300 motion-reduce:transition-none", look === null ? "bg-[var(--logo-tile)]" : look.tile === "dark" ? "bg-[var(--logo-dark)]" : "bg-[var(--logo-light)]", className)}
      style={{ width: size, height: size, backgroundColor: look?.ground, fontSize: Math.round(size * (label.length > 1 ? 0.36 : 0.42)), letterSpacing: label.length > 1 ? "-0.02em" : undefined }}
      data-logo={look ? "picture" : "initials"}
      data-logo-tile={look?.tile}
      data-logo-from={from}
    >
      <span className={cn("transition-opacity duration-300 motion-reduce:transition-none", look && "opacity-0")}>{label}</span>
      {src ? (
        <Image
          key={src}
          src={routedLogo(src)}
          alt=""
          width={size}
          height={size}
          unoptimized // the address of the image route is made in lib/logos.ts routedLogo; a file of the site is served as it is
          onLoad={(e) => {
            // a ticker logo is about square; a wide or tall picture is a photo or a banner (jnj.com on Hunter, BGEO.L on
            // FMP, 2026-12-11), not the company's mark: try the next source instead (the site's own publisher logos are not judged)
            const { naturalWidth: w, naturalHeight: h } = e.currentTarget;
            const seen = judgeShape && src.startsWith("https://") && !isLogoShape(w, h) ? null : judge(e.currentTarget);
            if (seen) setLook(seen);
            else next();
          }}
          onError={next}
          className={cn("absolute max-w-none transition-opacity duration-300 motion-reduce:transition-none", look ? "opacity-100" : "opacity-0")}
          style={{ left: share((look ?? PLAIN).place.left), top: share((look ?? PLAIN).place.top), width: share((look ?? PLAIN).place.width), height: share((look ?? PLAIN).place.height) }}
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
      judgeShape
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
  return <Circle key={srcs.join(" ")} label={sourceInitials(name)} srcs={srcs} size={size} judgeShape={Boolean(domain)} className={className} />;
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
