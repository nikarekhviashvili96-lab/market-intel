"use client";

// A round logo (owner, 2026-12-08): a letter circle drawn at once, the picture fading in over it when it arrives, so
// nothing moves; a picture that fails leaves the letter. Ticker logos come through the site's image route
// (next/image); publisher and regulator logos are the site's own files (lib/logos.ts).
import Image from "next/image";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { isAllowedImage, sourceLogoPath, tickerLogoUrl } from "@/lib/logos";

function Circle({ label, src, size, optimized, className }: { label: string; src: string | null; size: number; optimized: boolean; className?: string }) {
  const [state, setState] = useState<"loading" | "loaded" | "failed">("loading");
  return (
    <span
      aria-hidden="true"
      className={cn("relative inline-grid shrink-0 place-items-center overflow-hidden rounded-full bg-muted font-semibold text-muted-foreground select-none", className)}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.42) }}
    >
      {label.slice(0, 1).toUpperCase()}
      {src && state !== "failed" ? (
        <Image
          src={src}
          alt=""
          width={size}
          height={size}
          unoptimized={!optimized}
          onLoad={() => setState("loaded")}
          onError={() => setState("failed")}
          className={cn(
            "absolute inset-0 size-full bg-white object-contain p-[12%] transition-opacity duration-300",
            state === "loaded" ? "opacity-100" : "opacity-0",
          )}
        />
      ) : null}
    </span>
  );
}

export function TickerLogo({ ticker, size = 28, className }: { ticker: string; size?: number; className?: string }) {
  return <Circle label={ticker} src={tickerLogoUrl(ticker)} size={size} optimized className={className} />;
}

export function SourceLogo({ name, size = 20, className }: { name: string; size?: number; className?: string }) {
  return <Circle label={name} src={sourceLogoPath(name)} size={size} optimized={false} className={className} />;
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
