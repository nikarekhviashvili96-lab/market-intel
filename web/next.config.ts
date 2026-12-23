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
  // The Economy section (SPEC-0017 REQ-1702): the two country pages moved out of Markets, and their old addresses —
  // the still older /georgia among them — lead to the new ones for good, each in ONE step (no destination is itself a
  // source) and with anything after "?" kept. /economy leads to the first country for now, temporarily, so that it
  // can become a page of its own later. "/" is the home page, Today (SPEC-0016 REQ-1631). /series/<id> is unchanged.
  // These are answered before the sign-in check (proxy.ts): a signed-out old bookmark keeps its target.
  async redirects() {
    return [
      { source: "/markets/us-economy", destination: "/economy/united-states", permanent: true },
      { source: "/markets/georgia", destination: "/economy/georgia", permanent: true },
      { source: "/georgia", destination: "/economy/georgia", permanent: true },
      // News and the Radar left Markets (SPEC-0018 REQ-1817)
      { source: "/markets/news", destination: "/news/global", permanent: true },
      { source: "/markets/radar", destination: "/regulatory/radar", permanent: true },
      { source: "/economy", destination: "/economy/united-states", permanent: false },
    ];
  },
};

export default nextConfig;
