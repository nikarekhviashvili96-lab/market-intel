"use client";

// The valuation block, fetched beside the page instead of with its first-load JavaScript (SPEC-0016 M-1602; see app/components/lazy-charts.tsx).
// The server still draws it into the HTML. No page draws it since 2027-01-01: the small card ./PriceCard stands in its place (D-782).
import dynamic from "next/dynamic";

export default dynamic(() => import("./Valuation"));
