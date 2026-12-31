"use client";

// The cash river, fetched beside the page instead of with its first-load JavaScript (SPEC-0016 M-1602; see ./lazy-valuation.tsx).
// The server still draws it into the HTML.
import dynamic from "next/dynamic";

export default dynamic(() => import("./CashRiver"));
