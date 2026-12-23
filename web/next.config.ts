import type { NextConfig } from "next";
import { IMAGE_HOSTS } from "./lib/logos";
import { REDIRECTS } from "./lib/redirects";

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
  // Old addresses lead to the new ones: the one list is lib/redirects.ts. "/" is the home page, Today (SPEC-0016
  // REQ-1631); /series/<id> is unchanged. Answered before the sign-in check (proxy.ts).
  redirects: async () => REDIRECTS,
};

export default nextConfig;
