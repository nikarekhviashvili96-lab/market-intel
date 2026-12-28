"use client";

// SPEC-0008 REQ-805: a News card's sentiment (Bullish / Neutral / Bearish) with the digest's one-line reason on hover,
// keyboard focus or tap. The label is written out, so colour is never the only signal.
// The tap is the shared Tooltip's (components/ui/tooltip.tsx): because the label is a real <button>, a finger's tap
// opens the reason, and a second tap, a tap elsewhere or Escape closes it (e2e/tap-reasons.spec.ts, touch at 375 px).
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { Judgement } from "@/lib/load-digest";
import { cn } from "@/lib/utils";

const TONE = {
  Bullish: "bg-up/10 text-up",
  Neutral: "bg-muted text-muted-foreground",
  Bearish: "bg-down/10 text-down-text",
} as const;

export default function SentimentChip({ judgement }: { judgement: Judgement }) {
  const j = judgement;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          data-testid="sentiment"
          aria-label={`${j.label}: ${j.reason}`}
          // the phone's 44 px tap area is the shared layer of globals.css ("Tap targets"), centred on the label; the
          // margin of 6 px above and below, phone only, keeps that area off the headline's link over it (REQ-1624)
          className={cn("relative inline-flex h-5 items-center rounded-md px-1.5 text-xs font-medium max-sm:my-1.5", TONE[j.label])}
        >
          {j.label}
        </button>
      </TooltipTrigger>
      <TooltipContent className="max-w-72">
        {j.reason}
        {j.assets.length ? <span className="block opacity-80">{`${j.assets.join(", ")} · confidence ${j.confidence.toFixed(2)}`}</span> : null}
      </TooltipContent>
    </Tooltip>
  );
}
