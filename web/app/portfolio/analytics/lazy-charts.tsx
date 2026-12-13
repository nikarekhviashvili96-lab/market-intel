"use client";

// The Analytics tab's Recharts charts, each fetched beside the page instead of with its first-load JavaScript
// (SPEC-0016 M-1602; see app/components/lazy-charts.tsx). The server still draws them into the HTML.
import dynamic from "next/dynamic";

export const Decomposition = dynamic(() => import("./Decomposition"));
export const Histogram = dynamic(() => import("./Histogram"));
export const Planner = dynamic(() => import("./Planner"));
export const RiskReturn = dynamic(() => import("./Scatter"));
