"use client";

// SPEC-0016 M-1602: Recharts (about 120 KB gzip) is not part of any page's first-load JavaScript. Each chart is its own
// piece, fetched beside the page: the server still draws the chart into the HTML (so it is on screen at once and
// nothing jumps), and the piece only makes it interactive — tooltips, the exact width — when it arrives. Import a
// chart from here, never from its own file, or Recharts returns to the page's first load.
import dynamic from "next/dynamic";

export const LinesChart = dynamic(() => import("./LinesChart"));
export const BarsLineChart = dynamic(() => import("./BarsLineChart"));
export const SeriesChart = dynamic(() => import("./SeriesChart"));
export const DigestTrends = dynamic(() => import("./DigestTrends"));
