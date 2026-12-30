"use client";

// One assumption of the valuation (SPEC-0027 REQ-2712): a slider with the suggestion marked on it and a number field beside it. While
// it is dragged only its own number moves; the new value is handed on once, when it is let go (or a quarter of a second after the last
// key). A number typed outside the slider's range is allowed: the engine warns of it, or refuses it in words.
import { useEffect, useId, useRef, useState } from "react";
import { inputClass } from "@/app/portfolio/ui";
import type { Num } from "@/lib/companies/valuation";
import { RANGE, sameNumber, typed, type Slider } from "@/lib/companies/valuation-address";
import { onSlider } from "@/lib/companies/valuation-picture";
import { SAY, SLIDER_NAMES } from "@/lib/companies/valuation-words";
import { cn } from "@/lib/utils";

const PAUSE_MS = 250;

type Props = { slider: Slider; /** The owner's own value, as he gave it. */ own: string | null; suggestion: Num | null; refused: string | null; onSet: (value: string | null) => void; /** False when a failure, not the switch, took this slider away. */ stands: () => boolean };

export default function ValuationSlider({ slider, own, suggestion, refused, onSet, stands }: Props) {
  const { name, about, unit, said } = SLIDER_NAMES[slider];
  const range = RANGE[slider];
  const id = useId();
  /** What is dragged or typed and not handed on yet. */
  const [draft, setDraft] = useState<string | null>(null);
  const [bad, setBad] = useState(false);
  const bar = useRef<HTMLInputElement | null>(null);

  const text = draft ?? own?.replace("-", "\u2212") ?? suggestion?.text ?? "";
  const place = (draft === null ? (own ?? suggestion?.exact) : typed(draft)) ?? String(range.min);
  /** Hands on what waits: once, and the suggestion's shown value, set by hand or by typing, as the suggestion. */
  const take = () => {
    if (draft === null) return;
    const value = typed(draft);
    setBad(value === null);
    if (value === null) return;
    setDraft(null);
    if (suggestion && sameNumber(draft, suggestion.text)) {
      if (own !== null) onSet(null);
    } else if (value !== own) onSet(value);
  };
  const latest = useRef({ take, stands });
  useEffect(() => {
    latest.current = { take, stands };
  });

  // the browser's own "change": once when a drag ends, once for each key (React's onChange is every step of the drag)
  useEffect(() => {
    const element = bar.current;
    if (!element) return;
    let wait: ReturnType<typeof setTimeout> | undefined;
    const done = () => {
      clearTimeout(wait);
      wait = setTimeout(() => latest.current.take(), PAUSE_MS);
    };
    element.addEventListener("change", done);
    return () => {
      clearTimeout(wait);
      element.removeEventListener("change", done);
      // the switch took this slider away: what waits belongs to its own case and is not lost
      if (latest.current.stands()) latest.current.take();
    };
  }, []);

  const told = bad ? SAY.typeNumber : refused;
  return (
    <div className="flex min-w-0 flex-col" data-testid="valuation-slider" data-slider={slider}>
      <div className="flex items-center justify-between gap-3">
        <label htmlFor={`${id}bar`} className="flex min-w-0 flex-col">
          <span className="type-body font-semibold">{name}</span>
          <span className="type-meta text-ink-2">{about}</span>
        </label>
        <form
          className="flex shrink-0 items-center gap-1.5"
          onSubmit={(event) => {
            event.preventDefault();
            take();
          }}
        >
          <input
            type="text"
            inputMode={range.min < 0 ? "text" : "decimal"}
            autoComplete="off"
            aria-label={`${name}, ${said}`}
            aria-invalid={bad || undefined}
            aria-describedby={told ? `${id}told` : `${id}note`}
            value={text}
            onChange={(event) => {
              setBad(false);
              setDraft(event.target.value);
            }}
            onBlur={take}
            className={cn(inputClass, "h-11 w-20 text-right font-semibold tabular-nums")}
          />
          <span aria-hidden="true" className="type-body w-4 text-ink-2">
            {unit}
          </span>
        </form>
      </div>
      <div className="relative">
        <input
          ref={bar}
          id={`${id}bar`}
          type="range"
          {...range}
          value={place}
          aria-valuetext={text ? `${text} ${said}` : SAY.noSuggestion}
          aria-describedby={`${id}note`}
          onChange={(event) => {
            setBad(false);
            setDraft(event.target.value);
          }}
          className="block h-11 w-full cursor-pointer accent-[var(--accent)]"
        />
        {/* the suggestion's mark: the middle of the thumb runs from 8 px inside one end to 8 px inside the other */}
        {suggestion ? <span aria-hidden="true" data-testid="suggestion-mark" className="pointer-events-none absolute top-[31px] h-2 w-0.5 -translate-x-1/2 bg-ink-2" style={{ left: `calc(8px + (100% - 16px) * ${onSlider(suggestion, range) / 100})` }} /> : null}
      </div>
      <div className="type-meta flex min-h-6 flex-wrap items-center gap-x-3 text-ink-2">
        <span id={`${id}note`}>
          {suggestion ? `${SAY.suggested} ${suggestion.text}${unit}` : SAY.noSuggestion}
          {own === null ? "" : `, ${SAY.mine}`}
        </span>
        {own === null ? null : (
          <button type="button" onClick={() => onSet(null)} aria-label={`${SAY.back}: ${name}`} className="inline-flex min-h-11 items-center font-semibold text-primary underline underline-offset-2 sm:min-h-6">
            {SAY.back}
          </button>
        )}
      </div>
      {told ? (
        <p id={`${id}told`} role="alert" className="type-body text-down-text" data-testid="valuation-refused">
          {told}
        </p>
      ) : null}
    </div>
  );
}
