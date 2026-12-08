import type { NextConfig } from "next";
import { IMAGE_HOSTS } from "./lib/logos";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  // Ticker logos and News pictures through the site's own image route (owner, 2026-12-08; ADR-0102: the browser never
  // calls an outside site). Only the hosts in lib/logos.ts; kept 30 days; one or two small sizes, because the Hobby
  // plan includes 5,000 transformations a month (docs/domain/vercel-hobby.md).
  images: {
    remotePatterns: IMAGE_HOSTS.map((hostname) => ({ protocol: "https" as const, hostname })),
    minimumCacheTTL: 60 * 60 * 24 * 31,
    imageSizes: [32, 64, 96, 128],
    deviceSizes: [256, 384],
    formats: ["image/webp"],
  },
  // Two-level navigation (owner, 2026-11-29): the old pages now live under the Markets section. "/" is a temporary
  // redirect, because the home page may become something else once more sections exist; the two moved pages are
  // permanent. /series/<id> is unchanged.
  redirects() {
    return [
      { source: "/", destination: "/markets", permanent: false },
      { source: "/economy", destination: "/markets/us-economy", permanent: true },
      { source: "/georgia", destination: "/markets/georgia", permanent: true },
    ];
  },
};

export default nextConfig;
