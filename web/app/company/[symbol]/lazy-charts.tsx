"use client";

// The company page's two Recharts charts, each fetched beside the page instead of with its first-load JavaScript
// (SPEC-0016 M-1602; see app/components/lazy-charts.tsx). The server still draws them into the HTML.
import dynamic from "next/dynamic";

export const PriceChart = dynamic(() => import("./PriceChart"));
export const FinancialBars = dynamic(() => import("./FinancialBars"));
