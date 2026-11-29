import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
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
