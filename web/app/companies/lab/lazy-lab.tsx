"use client";

// The valuation lab, fetched beside the page instead of with its first-load JavaScript, as the valuation block is (../lazy-valuation).
import dynamic from "next/dynamic";

export default dynamic(() => import("./Lab"));
