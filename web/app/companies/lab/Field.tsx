"use client";

// The football field (D-774; the owner's repairs of 2026-12-31): one bar for each method from low to high with its middle marked, and the price
// as one line through all. A method without figures shows its name in grey and the reason, and no shape. What is there for orientation is
// grey-blue, the third line colour: the second one is the accent itself in the dark view (D-789). A bar opens its working, and in the full form each can be switched off. Nothing is averaged.
import { useId, useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import { SectionCard } from "@/app/components/SectionCard";
import { field, isDrawn, isPoint, type Drawn, type Placed } from "@/lib/companies/lab-picture";
import { barAbout, barName, LAB, notHanded, shortReason } from "@/lib/companies/lab-words";
import type { Bar, Num } from "@/lib/companies/valuation";
import { dollars, whole } from "@/lib/companies/valuation-words";
import { cn } from "@/lib/utils";
import BarWorking from "./BarWorking";
import { SHEET, useOnPaper } from "./on-paper";

const ROOM = 2; // percent free at both ends
const PLOT = "relative sm:mx-[68px]"; // a figure stands beside each end of a bar, whatever the width of the card
/** The plot on a sheet: what the columns below, the gap between them and the room at both ends leave of its width. */
const PAPER_PLOT = { full: SHEET - 230 - 12 - 136, small: SHEET - 180 - 12 - 136 };
const COLUMNS = { full: "sm:grid-cols-[minmax(0,230px)_minmax(0,1fr)]", small: "sm:grid-cols-[minmax(0,180px)_minmax(0,1fr)]" };

export default function Field({ title, caption, bars, price, old, small = false, opened = false }: { title: string; caption?: string; bars: Bar[]; price: Num | null; old: boolean; /** Summary: only the bars that have figures, no switches. */ small?: boolean; /** On paper: every working stands open. */ opened?: boolean }) {
  const [off, setOff] = useState<string[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const id = useId();
  const paper = useOnPaper();
  const columns = small ? COLUMNS.small : COLUMNS.full;
  const there = small ? bars.filter(isDrawn) : bars;
  const drawn = there.filter(isDrawn).filter((bar) => !off.includes(bar.id));
  const placed = field(drawn, price, ROOM);
  return (
    <SectionCard label={title} title={title} caption={caption}>
      <div className={cn("flex flex-col max-sm:px-3", old && "text-ink-3")} data-testid={small ? "lab-field-small" : "lab-field"} data-old={old}>
        {there.map((bar) => {
          const at = isDrawn(bar) ? placed.bars[drawn.indexOf(bar)] : undefined;
          const shown = opened || open === bar.id;
          return (
            <div key={bar.id} data-bar={bar.id}>
              <div className={cn("grid items-center gap-x-3 border-t max-sm:gap-y-0", columns)}>
                <div className="flex min-w-0 items-center gap-2">
                  {small || paper ? null : (
                    <span className="inline-flex size-11 shrink-0 items-center justify-center sm:-ml-3 sm:w-9">
                      <input
                        type="checkbox"
                        aria-label={`Show ${barName(bar)}`}
                        checked={isDrawn(bar) && !off.includes(bar.id)}
                        disabled={!isDrawn(bar)}
                        onChange={(event) => setOff(event.target.checked ? off.filter((one) => one !== bar.id) : [...off, bar.id])}
                        className="size-[18px] accent-[var(--accent)]"
                      />
                    </span>
                  )}
                  {isDrawn(bar) && paper ? (
                    <span className="min-w-0 flex-1 py-1.5">
                      <span className="type-body block leading-snug font-semibold">{barName(bar)}</span>
                      {small && bar.kind === "method" ? null : <span className="type-meta block text-ink-2">{barAbout(bar)}</span>}
                    </span>
                  ) : isDrawn(bar) ? (
                    <button type="button" aria-expanded={shown} aria-controls={`${id}${bar.id}`} onClick={() => setOpen(shown ? null : bar.id)} className="group min-h-11 min-w-0 flex-1 py-1.5 text-left">
                      <span className="type-body block leading-snug font-semibold underline decoration-ctl-border decoration-dotted underline-offset-4 group-hover:decoration-solid">{barName(bar)}</span>
                      {/* nine bars stay small on Summary: there only what is no valuation says so; the rest stands under Scenarios */}
                      {small && bar.kind === "method" ? null : <span className={cn("type-meta block", !old && "text-ink-2")}>{barAbout(bar)}</span>}
                    </button>
                  ) : (
                    <span className="min-w-0 py-1.5 text-ink-3">
                      <span className="type-body block leading-snug font-semibold">{barName(bar)}</span>
                    </span>
                  )}
                  {isDrawn(bar) ? <Range bar={bar} /> : null}
                </div>
                {isDrawn(bar) ? <Plot bar={bar} at={at} price={placed.price} old={old} small={small} /> : <Why reason={bar.reason} open={opened || paper} />}
              </div>
              {isDrawn(bar) ? (
                <div id={`${id}${bar.id}`} hidden={!shown}>
                  {shown ? <BarWorking bar={bar} /> : null}
                </div>
              ) : null}
            </div>
          );
        })}
        {price && placed.price !== null ? (
          <div className={cn("border-t sm:grid sm:gap-x-3", columns)}>
            <span />
            <p className={cn(PLOT, "h-7")}>
              <span className="type-meta absolute top-1.5 left-[clamp(48px,var(--at),calc(100%-48px))] -translate-x-1/2 font-semibold whitespace-nowrap sm:left-[var(--at)]" style={{ "--at": `${placed.price}%` } as CSSProperties} data-testid="lab-field-price">
                Price {dollars(price)}
              </span>
            </p>
          </div>
        ) : null}
        <p className={cn("type-meta mt-1", !old && "text-ink-2")}>
          {small || paper ? "" : "Press a name for its working. "}
          {LAB.neverAveraged}
        </p>
        {there.some(notHanded) ? (
          <p className={cn("type-meta mt-1", !old && "text-ink-2")} data-testid="lab-not-handed">
            {LAB.notHanded}
          </p>
        ) : null}
      </div>
    </SectionCard>
  );
}

/** Beside a grey bar: one short sentence, and the calculation's whole reason behind one press (D-791); on paper it stands open. */
export function Why({ reason, open = false }: { reason: string | null; open?: boolean }) {
  const { short, whole: all } = shortReason(reason);
  if (all === null) return <p className="type-meta py-2 text-ink-3 max-sm:pt-0" data-reason="">{whole(short)}</p>;
  return (
    <details className="type-meta text-ink-3" open={open}>
      <summary className="flex min-h-11 cursor-pointer list-none flex-wrap items-center gap-x-2 [&::-webkit-details-marker]:hidden">
        <span data-short="">{short}</span>
        <span className="font-semibold text-primary underline underline-offset-2 print:hidden">Why</span>
      </summary>
      <p className="pb-2" data-reason="">{whole(all)}</p>
    </details>
  );
}

/** On a phone the two ends stand beside the name: beside the bar there is no room. */
function Range({ bar }: { bar: Drawn }) {
  return (
    <span className="type-body text-right font-semibold whitespace-nowrap sm:hidden" aria-hidden="true">
      {isPoint(bar) ? bar.low.text : `${bar.low.text} to ${bar.high.text}`}
    </span>
  );
}

function Plot({ bar, at, price, old, small }: { bar: Drawn; at: Placed | undefined; price: number | null; old: boolean; small: boolean }) {
  const colour = old ? "bg-ink-3" : bar.kind === "orientation" ? "bg-line-c" : "bg-accent";
  const point = isPoint(bar);
  const line = { price, plot: useOnPaper() ? PAPER_PLOT[small ? "small" : "full"] : null };
  return (
    <div className={cn(PLOT, "h-12 max-sm:h-9", !small && "sm:min-h-14")}>
      <span className="sr-only">{point ? dollars(bar.low) : `from ${dollars(bar.low)} to ${dollars(bar.high)}, the middle ${dollars(bar.middle)}`}</span>
      {price !== null ? <span aria-hidden="true" className="absolute inset-y-0 w-[1.5px] bg-[repeating-linear-gradient(to_bottom,var(--ink-2)_0_4px,transparent_4px_7px)]" style={{ left: `${price}%` }} data-price-line="" /> : null}
      {at ? (
        <span aria-hidden="true" data-from={at.low} data-to={at.high}>
          {point ? (
            <>
              <span className={cn("absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rotate-45", old ? "bg-ink-3" : bar.kind === "orientation" ? "bg-line-c" : "bg-ink")} style={{ left: `${at.low}%` }} data-point="" />
              <Beside side="left" at={at.low} gap={16} {...line}>{bar.low.text}</Beside>
            </>
          ) : (
            <>
              <Beside side="right" at={at.low} gap={8} {...line}>{bar.low.text}</Beside>
              <span className={cn("absolute top-1/2 h-5 -translate-y-1/2 rounded-[3px]", colour)} style={{ left: `${at.low}%`, width: `max(3px, ${at.high - at.low}%)` }} data-shape="" />
              {/* a price range has two ends and no middle that says anything */}
              {bar.kind === "orientation" ? null : <span className="absolute top-1/2 h-8 w-1 -translate-x-1/2 -translate-y-1/2 bg-ink" style={{ left: `${at.middle}%` }} data-middle="" />}
              <Beside side="left" at={at.high} gap={8} {...line}>{bar.high.text}</Beside>
            </>
          )}
        </span>
      ) : null}
    </div>
  );
}

const CLEAR = 8; // px between a figure and the price line

/** Out of the price line's way on a sheet, where nothing can be measured: a character of a figure is at most eight pixels wide. */
export function aside(side: "left" | "right", at: number, gap: number, price: number | null, plot: number, text: string): CSSProperties {
  if (price === null) return {};
  const end = (at * plot) / 100 + (side === "left" ? gap : -gap);
  const [from, to] = side === "left" ? [end, end + text.length * 8] : [end - text.length * 8, end];
  const line = (price * plot) / 100;
  if (line + 1.5 <= from - CLEAR || line >= to + CLEAR) return {};
  return side === "left" ? { marginLeft: line + 1.5 + CLEAR - from } : { marginRight: to - (line - CLEAR) };
}

/** A figure beside an end of a bar. Where the price line would run through it or closer than eight pixels to it, the figure moves to the far
 *  side of the line, whatever the figures and the width of the card: it is measured as it stands, and again when the card changes its width. */
function Beside({ side, at, gap, price, plot: sheet, children }: { /** The edge it is placed by: "left" stands after the bar, "right" before it. */ side: "left" | "right"; /** The end of the bar, in percent of the plot. */ at: number; gap: number; price: number | null; /** The width of the plot on paper; null: on the screen, where it is measured. */ plot: number | null; children: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const plot = el?.parentElement?.parentElement;
    if (!el || !plot || sheet !== null) return;
    const place = () => {
      el.style.marginLeft = el.style.marginRight = "";
      const box = el.getBoundingClientRect();
      const line = plot.querySelector("[data-price-line]")?.getBoundingClientRect();
      if (!line || !box.width || line.right <= box.left - CLEAR || line.left >= box.right + CLEAR) return;
      if (side === "left") el.style.marginLeft = `${line.right + CLEAR - box.left}px`;
      else el.style.marginRight = `${box.right - (line.left - CLEAR)}px`;
    };
    place();
    if (typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(place);
    watch.observe(plot);
    return () => watch.disconnect();
  }, [side, at, gap, sheet, children]);
  return (
    <span ref={ref} className="absolute top-1/2 -translate-y-1/2 bg-card text-[13px] font-semibold whitespace-nowrap max-sm:hidden" style={{ [side]: `calc(${side === "left" ? at : 100 - at}% + ${gap}px)`, ...(sheet === null ? {} : aside(side, at, gap, price, sheet, children)) }} data-beside="">
      {children}
    </span>
  );
}
