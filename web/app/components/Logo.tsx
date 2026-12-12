"use client";

// A round logo (owner, 2026-12-08; 2026-12-11): a badge with initials drawn at once, the picture fading in over it when
// it arrives, so nothing moves; a picture that fails tries the next one tied to the company (lib/logos.ts logoSources:
// its website's logo, its issuer's, FMP's for a US ticker), and when none loads the initials stay. Ticker logos come
// through the site's image route (next/image); publisher and regulator logos are the site's own files.
import Image from "next/image";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { initialsOf, isAllowedImage, isLogoShape, logoSources, sourceLogoPath, type LogoProfile } from "@/lib/logos";

function Circle({ label, srcs, size, optimized, className, from }: { label: string; srcs: string[]; size: number; optimized: boolean; className?: string; from?: string }) {
  const [tried, setTried] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const src = srcs[tried] ?? null;
  return (
    <span
      aria-hidden="true"
      className={cn("relative inline-grid shrink-0 place-items-center overflow-hidden rounded-full bg-muted font-semibold text-muted-foreground select-none", className)}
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
          unoptimized={!optimized}
          onLoad={(e) => {
            // a ticker logo is about square; a wide or tall picture is a photo or a banner (jnj.com on Hunter, BGEO.L on
            // FMP, 2026-12-11), not the company's mark: try the next source instead (the site's own publisher logos are not judged)
            const { naturalWidth: w, naturalHeight: h } = e.currentTarget;
            if (optimized && !isLogoShape(w, h)) {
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
            "absolute inset-0 size-full bg-white object-contain p-[12%] transition-opacity duration-300",
            loaded ? "opacity-100" : "opacity-0",
          )}
        />
      ) : null}
    </span>
  );
}

/** A ticker's logo — the one component every page uses for it (Watchlist, Portfolios, Overview, the company page), with
 *  the profile from lib/logos.ts logoProfileOf: `profile` (website, fund issuer) ties it to the company, `name` gives
 *  the initials. `data-logo-from` names the sources it tries, in order ("website issuer fmp"; empty: initials only). */
export function TickerLogo({ ticker, name, profile, size = 28, className }: { ticker: string; name?: string | null; profile?: LogoProfile; size?: number; className?: string }) {
  const sources = logoSources(ticker, profile);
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

export function SourceLogo({ name, size = 20, className }: { name: string; size?: number; className?: string }) {
  const path = sourceLogoPath(name);
  return <Circle label={name.slice(0, 1).toUpperCase()} srcs={path ? [path] : []} size={size} optimized={false} className={className} />;
}

/** A headline's picture through the image route, the publisher's logo when there is none or it fails (News cards). */
export function Thumbnail({ src, publisher }: { src: string | null; publisher: string }) {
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
        <SourceLogo name={publisher} size={32} />
      )}
    </span>
  );
}
