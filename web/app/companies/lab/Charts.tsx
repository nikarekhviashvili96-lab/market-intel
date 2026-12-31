"use client";

// The pictures of the lab that are drawn from years or parts (D-772): where the value comes from, as steps, and lines over history and
// forecast. The figures at the marks are the engine's texts; the page makes only places and the round numbers of an axis.
import { useEffect, useRef, useState } from "react";
import { at as exact, axis, pieces, waterfall } from "@/lib/companies/lab-picture";
import { LAB, partName } from "@/lib/companies/lab-words";
import type { Num, Walk } from "@/lib/companies/valuation";
import { dollars } from "@/lib/companies/valuation-words";
import { cn } from "@/lib/utils";
import { SHEET, useOnPaper } from "./on-paper";

const TOP = 88; // percent of the height the highest step reaches: a figure stands on it

export function Waterfall({ walk, price, priceDay, old }: { walk: Walk; price: Num | null; priceDay: string | null; old: boolean }) {
  const parts = walk.parts.filter((part) => exact(part.per_share) !== 0);
  const none = walk.parts.filter((part) => exact(part.per_share) === 0);
  const fall = waterfall(parts, walk.value, price, TOP);
  const columns = [
    ...parts.map((part, i) => ({ id: part.id, name: partName(part.id), text: `${fall.steps[i].up && i ? "+" : ""}${dollars(part.per_share)}`, step: fall.steps[i], fill: old ? "bg-ink-3" : part.id === "terminal_value" ? "bg-[color-mix(in_srgb,var(--accent)_62%,var(--panel))]" : fall.steps[i].up ? "bg-accent" : "bg-down", total: false })),
    { id: "value", name: "Value a share", text: dollars(walk.value), step: fall.value, fill: old ? "bg-ink-3" : "bg-ink", total: true },
    ...(price && fall.price ? [{ id: "price", name: `Price${priceDay ? `, ${priceDay}` : ""}`, text: dollars(price), step: fall.price, fill: "", total: true }] : []),
  ];
  return (
    <div className={cn("max-sm:px-3", old && "text-ink-3")} data-testid="lab-waterfall" data-old={old}>
      {/* a computer: columns. The list below says the same for a phone, and it is what a screen reader reads on both */}
      <div aria-hidden="true" className="grid max-sm:hidden" style={{ gridTemplateColumns: `repeat(${columns.length}, minmax(0, 1fr))` }}>
        {columns.map(({ id, text, step, fill, total }, i) => (
          <div key={id} className="relative h-[250px]" data-step={id}>
            <span className="absolute inset-x-0 border-t" style={{ bottom: `${fall.zero}%` }} />
            <span className={cn("absolute inset-x-[9%] min-h-[2px] rounded-[2px]", fill)} style={{ bottom: `${step.from}%`, height: `${step.to - step.from}%` }}>
              {fill ? null : <Dashed />}
            </span>
            <span className="absolute inset-x-0 mb-1 text-center text-[13px] font-semibold whitespace-nowrap" style={{ bottom: `${step.to}%` }}>
              {text}
            </span>
            {/* where this step ends the next one goes on */}
            {total || i === columns.length - 1 ? null : <span className="absolute left-[91%] h-px w-[18%] bg-[repeating-linear-gradient(to_right,var(--ink-3)_0_4px,transparent_4px_7px)]" style={{ bottom: `${step.end}%` }} />}
          </div>
        ))}
        {columns.map(({ id, name }) => (
          <span key={id} className={cn("type-meta px-1 pt-2 text-center", !old && "text-ink-2")}>
            {name}
          </span>
        ))}
      </div>
      <ul className="flex flex-col sm:sr-only">
        {columns.map(({ id, name, text, step, fill }) => (
          <li key={id} className="type-body grid min-h-9 grid-cols-[minmax(0,9.5rem)_minmax(0,1fr)_auto] items-center gap-2">
            <span className={cn(id === "value" && "font-semibold")}>{name}</span>
            <span aria-hidden="true" className="relative h-3.5">
              <span className={cn("absolute inset-y-0 min-w-[2px] rounded-[2px]", fill)} style={{ left: `${step.from}%`, width: `${step.to - step.from}%` }}>
                {fill ? null : <Dashed />}
              </span>
            </span>
            <span className="text-right font-semibold whitespace-nowrap">{text}</span>
          </li>
        ))}
      </ul>
      <p className={cn("type-meta mt-3", !old && "text-ink-2")}>
        {[none.length ? LAB.atNought(none.map((part) => partName(part.id))) : "", exact(walk.rounding) !== 0 ? LAB.rounding(walk.rounding) : ""].filter(Boolean).join(" ")}
      </p>
    </div>
  );
}

/** The frame of the price: an outline, since it is no part of the value. */
const Dashed = () => (
  <svg className="absolute inset-0 size-full overflow-visible" fill="none">
    <rect width="100%" height="100%" rx="2" stroke="var(--ink-2)" strokeWidth="1.5" strokeDasharray="4 3" />
  </svg>
);

export type Series = { name: string; colour: "a" | "b" | "c"; values: (Num | null)[]; /** Its figure at the end stands above or below the line. */ below?: boolean };
type Shape = { series: Series[]; /** The name of each year. */ years: string[]; /** How many of them are history. */ history: number; unit: string; label: string; old: boolean };

const H = 250;
const PAD = { left: 44, right: 14, top: 18, bottom: 26 };

/** Lines over the reported years and the forecast: what is forecast is dashed and stands on the soft ground. One axis. */
export function YearLines({ series, years, history, unit, label, old }: Shape) {
  const box = useRef<HTMLDivElement | null>(null);
  const paper = useOnPaper();
  const [width, setWidth] = useState(paper ? SHEET : 520);
  // drawn at the width it has, so that its letters keep their size on every screen
  useEffect(() => {
    const el = box.current;
    if (!el || paper) return; // a sheet has one width, and is not on the screen to be measured
    const measure = () => setWidth(Math.max(260, Math.round(el.clientWidth)));
    measure();
    const seen = new ResizeObserver(measure);
    seen.observe(el);
    return () => seen.disconnect();
  }, [paper]);
  const values = series.flatMap((one) => one.values.flatMap((each) => (each ? [exact(each)] : [])));
  if (!values.length) return <p className="type-body text-ink-2 max-sm:px-3">There are no figures to draw.</p>;
  const marks = axis(values);
  const [low, high] = [marks[0], marks.at(-1)!];
  const x = (i: number) => PAD.left + ((width - PAD.left - PAD.right) * i) / Math.max(1, years.length - 1);
  const y = (value: number) => PAD.top + (H - PAD.top - PAD.bottom) * (1 - (value - low) / (high - low));
  const last = history - 1;
  const named = [0, last, Math.min(last + 5, years.length - 1), years.length - 1].filter((i, at, all) => i >= 0 && all.indexOf(i) === at);
  const path = (part: { at: number; value: number }[]) => part.map(({ at, value }, i) => `${i ? "L" : "M"}${x(at).toFixed(1)} ${y(value).toFixed(1)}`).join("");
  const pen = (one: Series) => (old ? "var(--ink-3)" : `var(--line-${one.colour})`);
  return (
    <div className="max-sm:px-3">
      <div ref={box} className="min-w-0">
        <svg role="img" aria-label={label} width={width} height={H} viewBox={`0 0 ${width} ${H}`} className="block max-w-full" fontSize="12" fill="var(--ink-2)">
          {history > 0 && history < years.length ? <rect x={x(last)} y={PAD.top} width={x(years.length - 1) - x(last)} height={H - PAD.top - PAD.bottom} fill="var(--soft)" /> : null}
          {marks.map((mark) => (
            <g key={mark}>
              <line x1={PAD.left} x2={width - PAD.right} y1={y(mark)} y2={y(mark)} stroke={mark === 0 ? "var(--ink-3)" : "var(--rule)"} strokeWidth="1" />
              <text x={PAD.left - 6} y={y(mark) + 4} textAnchor="end">
                {String(mark).replace("-", "\u2212")}
                {unit}
              </text>
            </g>
          ))}
          {history > 0 && history < years.length ? (
            <text x={x(last) + 6} y={PAD.top - 5}>
              forecast
            </text>
          ) : null}
          {series.map((one) => {
            const all = one.values.map((each) => (each ? exact(each) : null));
            const end = one.values.findLastIndex((each) => each !== null);
            // its name stands clear of the part of the line it reaches over
            const over = all.flatMap((value, i) => (value !== null && i <= end && x(end) - x(i) < 100 ? [y(value)] : []));
            return (
              <g key={one.name} data-line={one.name}>
                {pieces(all.map((value, i) => (i <= last ? value : null))).map((part) => (part.length > 1 ? <path key={part[0].at} d={path(part)} fill="none" stroke={pen(one)} strokeWidth="2.5" strokeLinejoin="round" /> : <circle key={part[0].at} cx={x(part[0].at)} cy={y(part[0].value)} r="3" fill={pen(one)} />))}
                {pieces(all.map((value, i) => (i >= last ? value : null))).map((part) => (part.length > 1 ? <path key={part[0].at} d={path(part)} fill="none" stroke={pen(one)} strokeWidth="2.5" strokeDasharray="5 4" /> : null))}
                {end >= 0 ? (
                  <text x={x(end)} y={one.below ? Math.max(...over) + 17 : Math.min(...over) - 8} textAnchor="end" fontWeight="600" fill={old ? "var(--ink-3)" : "var(--ink)"}>
                    {one.name} {one.values[end]!.text}
                    {unit}
                  </text>
                ) : null}
              </g>
            );
          })}
          {named.map((i) => (
            <text key={i} x={x(i)} y={H - 7} textAnchor={i === 0 ? "start" : i === years.length - 1 ? "end" : "middle"}>
              {years[i]}
            </text>
          ))}
        </svg>
      </div>
    </div>
  );
}
