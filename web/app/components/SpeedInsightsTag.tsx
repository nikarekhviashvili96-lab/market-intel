"use client";

// Vercel Speed Insights (owner, 2026-12-13; SPEC-0016 REQ-1601): the real pages measured from the owner's own visits
// behind the login — TTFB, LCP, INP per route, on their phone and laptop. The script and its reports go to this site's
// own address (/_vercel/speed-insights/…), never to another site (ADR-0102). The address is reported without its
// query string, so a portfolio id or a filter never leaves the page. Rendered only on Vercel (app/layout.tsx).
import { SpeedInsights } from "@vercel/speed-insights/next";

export default function SpeedInsightsTag() {
  return <SpeedInsights beforeSend={(data) => ({ ...data, url: data.url.split("?")[0] })} />;
}
