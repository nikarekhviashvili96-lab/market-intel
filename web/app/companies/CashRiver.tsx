"use client";

// The cash river (SPEC-0028 REQ-2849, REQ-2850; D-774 point 3): one drawing for the reported years of a company and for the forecast
// years of the lab. It draws what lib/companies/cash-river.ts laid out and adds, subtracts or rounds nothing: every width, place and
// text arrives finished. Wide: the flow picture. Narrow (a phone, or a narrow card): the upright form, the same points as bars. "Play"
// runs once through the years and lets the streaks drift; "Pause" stops both. Nothing moves before "Play" is pressed, and nothing at
// all for whoever asked the device for less motion (app/globals.css, "river"). The table behind "Table" holds the picture's figures.
import { useEffect, useId, useState, useSyncExternalStore } from "react";
import type { RiverYear, Tone } from "@/lib/companies/cash-river";
import { cn } from "@/lib/utils";

const FILL: Record<Tone, string> = { ink: "fill-[var(--ink)]", a: "fill-[var(--line-a)]", b: "fill-[var(--line-b)]", c: "fill-[var(--line-c)]" };
const STROKE: Record<Tone, string> = { ink: "stroke-[var(--ink)]", a: "stroke-[var(--line-a)]", b: "stroke-[var(--line-b)]", c: "stroke-[var(--line-c)]" };
const BACK: Record<Tone, string> = { ink: "bg-[var(--ink)]", a: "bg-[var(--line-a)]", b: "bg-[var(--line-b)]", c: "bg-[var(--line-c)]" };
const BUTTON = "inline-flex min-h-11 min-w-11 items-center justify-center rounded-md border border-ctl-border px-3 text-[14px] font-semibold hover:bg-hover disabled:text-ink-3 disabled:hover:bg-transparent";
const STEP_MS = 2600;
const LESS = "(prefers-reduced-motion: reduce)";
// a browser without the question (an old one, or a test's) has not asked for less motion
const media = () => (typeof window.matchMedia === "function" ? window.matchMedia(LESS) : null);
const watch = (changed: () => void) => {
  const asked = media();
  asked?.addEventListener("change", changed);
  return () => asked?.removeEventListener("change", changed);
};

export default function CashRiver({ years, what, unit, testid = "cash-river", first = false }: { years: RiverYear[]; /** What the years are: "Year" or "Forecast year". */ what: string; /** Said once under the picture, e.g. the unit of the amounts. */ unit: string; testid?: string; /** Begin at the first year (a forecast), not at the last (the reported years). */ first?: boolean }) {
  const id = useId();
  const drawn = years.flatMap((year, i) => (year.picture ? [i] : []));
  const [at, setAt] = useState((first ? drawn[0] : drawn.at(-1)) ?? years.length - 1);
  const [playing, setPlaying] = useState(false);
  const [table, setTable] = useState(false);
  const still = useSyncExternalStore(watch, () => media()?.matches ?? false, () => false);
  const run = playing && !still;
  useEffect(() => {
    if (!run) return;
    const timer = window.setInterval(() => setAt((now) => {
      const next = drawn.find((i) => i > now);
      if (next === undefined || next === drawn.at(-1)) setPlaying(false);
      return next ?? now;
    }), STEP_MS);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the years do not change while the picture stands
  }, [run]);
  if (!years.length) return null;
  const year = years[Math.min(at, years.length - 1)];
  const picture = year.picture;
  const play = () => {
    if (run) return setPlaying(false);
    if (at === drawn.at(-1)) setAt(drawn[0]);
    setPlaying(true);
  };
  return (
    <figure className={cn("@container flex min-w-0 flex-col gap-3 max-sm:px-3", run && "river-run")} data-testid={testid} data-year={year.key} data-playing={run ? "yes" : "no"}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <figcaption className="type-meta text-ink-2" data-testid="river-caption">
          {year.name}. {unit} The widths are the amounts.
        </figcaption>
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <div role="group" aria-label={what} className="flex flex-wrap rounded-md bg-hover p-0.5">
            {years.map((one, i) => (
              <button key={one.key} type="button" aria-pressed={i === at} onClick={() => { setPlaying(false); setAt(i); }} data-river-year={one.key} className={cn("inline-flex min-h-11 min-w-11 items-center justify-center rounded-[5px] border px-2.5 text-[14px] tabular-nums", i === at ? "border-ctl-border bg-card font-semibold" : "border-transparent text-ink-2 hover:text-foreground")}>
                {one.head}
              </button>
            ))}
          </div>
          {drawn.length > 1 ? (
            <button type="button" className={BUTTON} onClick={play} disabled={still} aria-describedby={still ? `${id}still` : undefined} data-testid="river-play">
              {run ? "Pause" : "Play"}
            </button>
          ) : null}
          <button type="button" className={BUTTON} onClick={() => setTable(!table)} aria-expanded={table} aria-controls={`${id}table`} data-testid="river-table-button">
            Table
          </button>
        </div>
      </div>
      {still && drawn.length > 1 ? (
        <p id={`${id}still`} className="type-meta text-ink-3" data-testid="river-still">
          Your device asks for less motion, so nothing moves here and &ldquo;Play&rdquo; is off. Choose a year.
        </p>
      ) : null}
      {picture ? (
        <>
          <p className="sr-only">
            A flow picture. The table behind the button &ldquo;Table&rdquo; holds the same figures. {picture.behind.join(" ")}
          </p>
          <svg viewBox={`0 0 960 ${picture.height}`} role="img" aria-label={`${year.name}: flow picture`} className="hidden w-full @[900px]:block" data-testid="river-wide" data-per-unit={picture.perUnit}>
            {picture.links.map((link) => (
              <g key={link.id} data-link={link.id} data-width={link.width}>
                <path d={link.d} fill="none" strokeWidth={link.width} strokeOpacity={0.28} className={STROKE[link.tone]} />
                {link.width >= 8 && !link.named ? <path d={link.d} fill="none" strokeWidth={1.5} strokeLinecap="round" strokeDasharray="26 170" strokeOpacity={0.9} className="river-streak stroke-[var(--panel)]" /> : null}
              </g>
            ))}
            {picture.nodes.map((node) => {
              const [x, y, anchor] = node.side === "above" ? [node.x, node.y - 26, "start" as const] : node.side === "left" || node.side === "inside" ? [node.x - 10, node.y + node.h / 2 - 4, "end" as const] : [node.x + 20, node.y + node.h / 2 - 4, "start" as const];
              return (
                <g key={node.id} data-node={node.id} data-height={node.h}>
                  <rect x={node.x} y={node.y} width={12} height={node.h} rx={node.h > 4 ? 2 : 0} className={FILL[node.tone]} />
                  <text x={x} y={y} textAnchor={anchor} className="fill-[var(--ink)] text-[14px] font-semibold">{node.label}</text>
                  <text x={x} y={y + 18} textAnchor={anchor} className="fill-[var(--ink-2)] text-[14px] tabular-nums">{node.text}</text>
                </g>
              );
            })}
          </svg>
          <ol className="flex flex-col gap-2.5 @[900px]:hidden" data-testid="river-upright">
            {picture.upright.map((row) => (
              <li key={row.id} className={cn("flex flex-col gap-1", row.inner && "pl-5")} data-row={row.id}>
                <span className="flex items-baseline justify-between gap-3 text-[14px]">
                  <span>{row.label}</span>
                  <span className="font-semibold tabular-nums">{row.text}</span>
                </span>
                <span aria-hidden="true" className={cn("block h-3 min-w-[2px] rounded-[3px]", BACK[row.tone])} style={{ width: `${row.share * 100}%` }} data-bar={row.share} />
              </li>
            ))}
          </ol>
          {picture.notes.map((note) => (
            <p key={note} className="type-meta text-ink-2" data-testid="river-note">{note}</p>
          ))}
        </>
      ) : (
        <p className="type-body text-ink-2" data-testid="river-none">{year.reason}</p>
      )}
      <div id={`${id}table`} hidden={!table} className="min-w-0 overflow-x-auto" data-testid="river-table">
        {picture ? (
          <>
          <table aria-label="Cash river, every flow of the year" className="w-full text-sm max-sm:text-[13px]">
            <caption className="type-meta pb-1 text-left text-ink-2">{year.name}: every flow of the picture</caption>
            <thead>
              <tr className="border-b text-left text-ink-2">
                <th scope="col" className="py-1.5 pr-3 font-semibold">From</th>
                <th scope="col" className="py-1.5 pr-3 font-semibold">To</th>
                <th scope="col" className="py-1.5 text-right font-semibold">Amount</th>
              </tr>
            </thead>
            <tbody>
              {picture.flows.map((flow) => (
                <tr key={`${flow.from}|${flow.to}`} className="border-b last:border-b-0">
                  <td className="py-1.5 pr-3">{flow.from}</td>
                  <td className="py-1.5 pr-3">{flow.to}</td>
                  <td className="py-1.5 text-right whitespace-nowrap tabular-nums">{flow.text}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <table aria-label="Cash river, every point of the year" className="mt-3 w-full text-sm max-sm:text-[13px]">
            <caption className="type-meta pb-1 text-left text-ink-2">{year.name}: every point of the picture</caption>
            <thead>
              <tr className="border-b text-left text-ink-2">
                <th scope="col" className="py-1.5 pr-3 font-semibold">Point</th>
                <th scope="col" className="py-1.5 text-right font-semibold">Amount</th>
              </tr>
            </thead>
            <tbody>
              {picture.points.map((point) => (
                <tr key={point.label} className="border-b last:border-b-0">
                  <td className="py-1.5 pr-3">{point.label}</td>
                  <td className="py-1.5 text-right whitespace-nowrap tabular-nums">{point.text}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {picture.behind.map((note) => (
            <p key={note} className="type-meta mt-2 text-ink-2" data-testid="river-behind">{note}</p>
          ))}
          </>
        ) : (
          <p className="type-body text-ink-2">{year.reason}</p>
        )}
      </div>
    </figure>
  );
}
