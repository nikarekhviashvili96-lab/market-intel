"use client";

// One assumption of the valuation (SPEC-0027 REQ-2712): a slider with the suggestion marked on it and a number field beside it. While
// it is dragged only its own number moves; the new value is handed on once, when it is let go (or a quarter of a second after the last
// key). A number typed outside the slider's range is allowed: the engine warns of it, or refuses it in words.
import { useEffect, useId, useRef } from "react";
import { FOREVER } from "@/lib/companies/lab-words";
import type { Num } from "@/lib/companies/valuation";
import { RANGE, typed, type Slider } from "@/lib/companies/valuation-address";
import { onSlider } from "@/lib/companies/valuation-picture";
import { FIELD_NAMES, SAY, SLIDER_NAMES } from "@/lib/companies/valuation-words";
import { cn } from "@/lib/utils";
import { Back, NumberField, useDraft } from "./ValuationField";

const PAUSE_MS = 250;

type Props = { slider: Slider | "growth_forever"; /** Between the slider and the line on the suggestion: the lab shows the three cases there. */ children?: React.ReactNode; own: string | null; suggestion: Num | null; refused: string | null; onSet: (value: string | null) => void; cleared: number; stands: () => boolean; /** The engine's sentence where the number lies outside what two in three similar companies did (REQ-2737). */ outside?: string | null; /** Growth alone: the engine's line with the growth of years 1, 5 and 10 (§4m). */ path?: string | null; /** A calculation runs: those two are from before it. */ old?: boolean };

export default function ValuationSlider({ slider, own, suggestion, refused, onSet, cleared, stands, children, outside = null, path = null, old = false }: Props) {
  const { name, about, unit, said } = slider === "growth_forever" ? { ...FIELD_NAMES[slider], ...FOREVER.names } : SLIDER_NAMES[slider];
  const range = slider === "growth_forever" ? FOREVER.range : RANGE[slider];
  const id = useId();
  // the cost of the parts shown here may be from before a part that is still calculated: whether a cost set directly is that cost is
  // decided where the answer of the parts in use is known (useValuation), so every number typed or stopped at is handed on
  const draft = useDraft({ field: slider, own, now: suggestion?.text ?? "", back: suggestion, counts: slider === "wacc_direct", onSet, cleared, old: false, stands });
  const bar = useRef<HTMLInputElement | null>(null);
  const hand = useRef(draft.takeLatest);
  const { text, bad } = draft;
  const place = (draft.draft === null ? (own ?? suggestion?.exact) : typed(slider, draft.draft)) ?? String(range.min);

  // the browser's own "change": once when a drag ends, once for each key (React's onChange is every step of the drag)
  useEffect(() => {
    const element = bar.current;
    if (!element) return;
    let wait: ReturnType<typeof setTimeout> | undefined;
    const done = () => {
      clearTimeout(wait);
      wait = setTimeout(() => hand.current(), PAUSE_MS);
    };
    const again = () => clearTimeout(wait); // taken up again within the pause: what it stood at a moment ago was not its end
    element.addEventListener("change", done);
    element.addEventListener("input", again);
    return () => {
      clearTimeout(wait);
      element.removeEventListener("change", done);
      element.removeEventListener("input", again);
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
        <NumberField field={slider} draft={draft} told={told ? `${id}told` : `${id}note`} />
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
          onChange={(event) => draft.write(event.target.value)}
          className="block h-11 w-full cursor-pointer accent-[var(--accent)]"
        />
        {/* the suggestion's mark: the middle of the thumb runs from 8 px inside one end to 8 px inside the other */}
        {suggestion ? <span aria-hidden="true" data-testid="suggestion-mark" className="pointer-events-none absolute top-[31px] h-2 w-0.5 -translate-x-1/2 bg-ink-2" style={{ left: `calc(8px + (100% - 16px) * ${onSlider(suggestion, range) / 100})` }} /> : null}
      </div>
      {path ? (
        <p className={cn("type-meta", old ? "text-ink-3" : "text-ink-2")} data-testid="valuation-path">
          {path}
        </p>
      ) : null}
      {children}
      <div className="type-meta flex min-h-6 flex-wrap items-center gap-x-3 text-ink-2">
        <span id={`${id}note`}>
          {suggestion ? `${SAY.suggested} ${suggestion.text}${unit}` : SAY.noSuggestion}
          {own === null ? "" : `, ${SAY.mine}`}
        </span>
        {own === null ? null : <Back name={name} onBack={draft.toSuggestion} />}
      </div>
      {outside ? (
        <p className={cn("type-body", old && "text-ink-3")} data-testid="valuation-outside">
          {outside}
        </p>
      ) : null}
      {told ? (
        <p id={`${id}told`} role="alert" className="type-body text-down-text" data-testid="valuation-refused">
          {told}
        </p>
      ) : null}
    </div>
  );
}
