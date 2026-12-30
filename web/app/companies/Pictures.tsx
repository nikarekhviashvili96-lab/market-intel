// The pictures of a company's page, drawn on the server without a chart library (SPEC-0026 REQ-2606, REQ-2608, REQ-2621): the
// small line of five years in a large figure, revenue as bars with its growth, lines over the fiscal years, and "Where the cash
// went". Each draws stored values only, all marks of a picture on one scale that holds zero; a year without a figure is a gap,
// never a zero. The names stand at the marks themselves, a line has its own stroke as well as its own colour, and every picture
// says the same figures in words to a screen reader. data-value carries the figures for the tests.
import type { Period, Row } from "@/lib/companies/view";
import { ExplainButton, FigureButton } from "./Explain";

const share = (value: number, top: number): string => `${(Math.abs(value) / (top || 1)) * 100}%`;
/** The same figures in words, for a reader who does not see the picture. */
const said = (row: Row, periods: Period[]): string => `${row.label}: ${periods.map(({ head }, i) => `${head} ${row.cells[i].value === null ? "no figure" : row.cells[i].full}`).join("; ")}.`;
/** A line through the points that are there; it breaks where a year has none. */
function path(points: (readonly [number, number] | null)[]): string {
  return points.map((p, i) => (p ? `${points[i - 1] ? "L" : "M"}${p[0].toFixed(2)},${p[1].toFixed(2)}` : "")).join(" ").trim();
}
const across = (i: number, n: number): number => (n < 2 ? 50 : (i / (n - 1)) * 100);

/** The small line of five years in a large figure: its own scale, no axis, a dot on the newest year. */
export function Spark({ points }: { points: (number | null)[] }) {
  const known = points.flatMap((v) => v ?? []);
  if (known.length < 2) return <span className="block h-7" />;
  const [lo, hi] = [Math.min(...known), Math.max(...known)];
  const at = points.map((v, i) => (v === null ? null : ([across(i, points.length), 24 - ((v - lo) / (hi - lo || 1)) * 20] as const)));
  const end = at.findLast((p) => p !== null)!;
  return (
    <span className="relative block h-7 w-full" data-testid="spark" data-points={known.length}>
      <svg viewBox="0 0 100 28" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible" aria-hidden="true">
        <path d={path(at)} fill="none" stroke="var(--ink-2)" strokeWidth={1.5} vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
      </svg>
      <span aria-hidden="true" className="absolute size-[6px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--bar-fill)]" style={{ left: `${end[0]}%`, top: `${(end[1] / 28) * 100}%` }} />
    </span>
  );
}

/** Revenue by fiscal year: a bar for each with its amount above it, and under the year its growth on the year before. */
export function RevenueBars({ row, growth, periods }: { row: Row; growth: Row | null; periods: Period[] }) {
  const top = Math.max(0, ...row.cells.map((c) => c.value ?? 0));
  return (
    <figure className="flex flex-col gap-2 max-sm:px-3" data-testid="revenue-picture">
      <figcaption className="type-meta text-ink-2">
        <ExplainButton label={row.label} words={row.words} details={row.details} />
        {growth ? " and its growth on the year before" : " by fiscal year"}
      </figcaption>
      <p className="sr-only">
        {said(row, periods)} {growth ? said(growth, periods) : ""}
      </p>
      {/* two figures a year, each a button as wide as its column, so that a finger never meets two at once: the bar with its amount
          opens revenue in that year, the year with its growth opens the growth */}
      <div className="flex items-stretch gap-2 sm:gap-4">
        {periods.map(({ key, head, name }, i) => {
          const cell = row.cells[i];
          const height = cell.value !== null && cell.value > 0 ? share(cell.value, top) : "0%";
          const grew = growth?.cells[i];
          const grown = grew && grew.value !== null ? (grew.value > 0 ? `+${grew.text}` : grew.text) : null;
          return (
            <div key={key} className="group/bar flex min-w-0 flex-1 flex-col">
              {cell.value === null ? (
                <span className="block h-32 border-b sm:h-40" />
              ) : (
                <FigureButton label={row.label} words={row.words} details={row.details} period={name} shown={cell.text} className="relative block h-32 w-full border-b hover:bg-ctl-hover sm:h-40" data-testid="bar-amount">
                  {/* the room above the tallest bar holds its amount */}
                  <span className="absolute inset-x-0 top-6 bottom-0">
                    <span aria-hidden="true" data-bar={key} data-value={cell.value} className="absolute inset-x-0 bottom-0 mx-auto block w-full max-w-14 rounded-t-[3px] bg-[var(--bar-fill)]" style={{ height }} />
                    <span className="type-meta absolute inset-x-0 pb-1 text-center leading-tight text-foreground tabular-nums" style={{ bottom: height }}>
                      {cell.text}
                    </span>
                  </span>
                </FigureButton>
              )}
              {growth && grown !== null ? (
                <FigureButton label={growth.label} words={growth.words} details={growth.details} period={name} shown={`${head} ${grown}`} className="type-meta flex min-h-11 w-full flex-col items-center justify-start pt-1.5 hover:bg-ctl-hover sm:min-h-0" data-testid="bar-growth">
                  <span className="text-ink-2">{head}</span>{" "}
                  <span className="font-semibold tabular-nums" data-growth={grew!.value ?? undefined}>{grown}</span>
                </FigureButton>
              ) : (
                <span aria-hidden="true" className="type-meta pt-1.5 text-center text-ink-2">{head}</span>
              )}
            </div>
          );
        })}
      </div>
    </figure>
  );
}

const STROKES = [
  { colour: "var(--line-a)", dash: undefined },
  { colour: "var(--line-b)", dash: "6 4" },
  { colour: "var(--line-c)", dash: "2 3" },
];
const HEIGHT = 150;
const APART = 17;

function Stroke({ n }: { n: number }) {
  return (
    <svg viewBox="0 0 20 4" className="h-1 w-5 shrink-0" aria-hidden="true">
      <path d="M0,2 L20,2" fill="none" stroke={STROKES[n].colour} strokeWidth={2} strokeDasharray={STROKES[n].dash} />
    </svg>
  );
}

/** Up to three rows as lines over the fiscal years, on one scale that holds zero. At the end of each line stand its name and its
 *  newest figure; on a phone the figure alone, and the names under the picture. */
export function Lines({ title, rows, periods, ...rest }: { title: string; rows: Row[]; periods: Period[]; "data-testid"?: string }) {
  const values = rows.flatMap((row) => row.cells.flatMap((c) => c.value ?? []));
  const [lo, hi] = [Math.min(0, ...values), Math.max(0, ...values)];
  const y = (v: number): number => 8 + ((hi - v) / (hi - lo || 1)) * (HEIGHT - 16);
  const ends = rows.map((row, n) => {
    const i = row.cells.findLastIndex((c) => c.value !== null);
    return { row, n, cell: row.cells[i], period: periods[i], y: y(row.cells[i].value!) };
  });
  // names that would stand on each other are moved apart, the order kept
  const placed = [...ends].sort((a, b) => a.y - b.y);
  placed.forEach((one, i) => { if (i) one.y = Math.max(one.y, placed[i - 1].y + APART); });
  const over = Math.max(0, (placed.at(-1)?.y ?? 0) - (HEIGHT - 6));
  placed.forEach((one) => { one.y -= over; });
  // one single year is a dot in the middle: its name stands under it, and nothing is kept free at the right
  const single = periods.length < 2;
  const room = single ? "" : "mr-14 sm:mr-52";
  return (
    <figure className="flex flex-col gap-2 max-sm:px-3" {...rest}>
      <figcaption className="type-meta text-ink-2">{title}</figcaption>
      <p className="sr-only">{rows.map((row) => said(row, periods)).join(" ")}</p>
      <div className={`relative ${room}`} style={{ height: HEIGHT, marginBottom: single ? rows.length * APART : undefined }}>
        <div aria-hidden="true" className="absolute inset-x-0 border-t border-ctl-border" style={{ top: y(0) }} data-zero="" />
        <span aria-hidden="true" className="type-meta absolute -left-0.5 -translate-y-full text-ink-3" style={{ top: y(0) }}>
          0
        </span>
        <svg viewBox={`0 0 100 ${HEIGHT}`} preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible" aria-hidden="true">
          {rows.map((row, n) => (
            <path key={row.id} data-line={row.id} d={path(row.cells.map((c, i) => (c.value === null ? null : ([across(i, periods.length), y(c.value)] as const))))} fill="none" stroke={STROKES[n].colour} strokeWidth={2} strokeDasharray={STROKES[n].dash} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
          ))}
        </svg>
        {rows.map((row, n) =>
          row.cells.map((c, i) =>
            c.value === null ? null : <span key={`${row.id} ${i}`} aria-hidden="true" data-dot={row.id} data-value={c.value} className="absolute size-[6px] -translate-x-1/2 -translate-y-1/2 rounded-full" style={{ left: `${across(i, periods.length)}%`, top: y(c.value), background: STROKES[n].colour }} />,
          ),
        )}
        {ends.map(({ row, n, cell, period, y }, place) => (
          <span
            key={row.id}
            className={single ? "type-meta absolute left-1/2 flex -translate-x-1/2 items-center gap-1.5 whitespace-nowrap" : "type-meta absolute left-full flex -translate-y-1/2 items-center gap-1.5 pl-2 whitespace-nowrap max-sm:flex-col max-sm:items-start max-sm:gap-0"}
            style={{ top: single ? HEIGHT + 4 + place * APART : y }}
            data-end={row.id}
            data-below={single ? "" : undefined}
          >
            <span className="max-sm:hidden">
              <Stroke n={n} />
            </span>
            {/* on a phone the ends stand too close for a finger: there the figure is only drawn, and its button is the name under the picture */}
            <span aria-hidden="true" className="font-semibold tabular-nums sm:hidden">{cell.text}</span>
            <FigureButton label={row.label} words={row.words} details={row.details} period={period.name} shown={cell.text} className="font-semibold tabular-nums hover:underline max-sm:hidden">
              {cell.text}
            </FigureButton>
            {/* a line that ends before the last year says which year its figure is of */}
            {period === periods.at(-1) ? null : <span className="text-ink-2" data-end-year="">{period.head}</span>}
            <span className="text-ink-2 max-sm:hidden">{row.label}</span>
          </span>
        ))}
      </div>
      <div aria-hidden="true" className={`type-meta flex text-ink-2 ${single ? "justify-center" : "justify-between"} ${room}`}>
        {periods.map(({ key, head }) => (
          <span key={key}>{head}</span>
        ))}
      </div>
      <ul className="type-meta flex flex-wrap gap-x-4 gap-y-1 text-ink-2 sm:hidden">
        {rows.map((row, n) => (
          <li key={row.id}>
            <FigureButton label={row.label} words={row.words} details={row.details} period={ends[n].period.name} shown={row.label} className="flex min-h-11 items-center gap-1.5" data-testid="line-name">
              <Stroke n={n} />
              <span className="underline decoration-ctl-border decoration-dotted underline-offset-4">{row.label}</span>
            </FigureButton>
          </li>
        ))}
      </ul>
    </figure>
  );
}

/** "Where the cash went": one small picture a line, bars up for cash that came in and down for cash that went out, and under
 *  each its newest figure. */
export function CashPicture({ rows, periods }: { rows: Row[]; periods: Period[] }) {
  const values = rows.flatMap((row) => row.cells.flatMap((c) => c.value ?? []));
  const [up, down] = [Math.max(0, ...values), Math.max(0, ...values.map((v) => -v))];
  return (
    <figure className="flex flex-col gap-3 max-sm:px-3" data-testid="cash-picture">
      <figcaption className="type-meta text-ink-2">Above the line: cash that came in. Below it: cash that went out. One scale for all.</figcaption>
      <p className="sr-only">{rows.map((row) => said(row, periods)).join(" ")}</p>
      <div className="grid grid-cols-3 gap-x-4 gap-y-4 lg:grid-cols-6 lg:gap-x-6">
        {rows.map((row) => {
          const newest = row.cells.findLastIndex((c) => c.value !== null);
          return (
            <div key={row.id} className="flex min-w-0 flex-col gap-1.5" data-picture={row.id}>
              <span className="type-meta flex min-h-8 items-end leading-tight font-semibold">{row.label}</span>
              <div aria-hidden="true" className="flex h-16 gap-1 sm:h-28 sm:gap-1.5">
                {periods.map(({ key }, i) => {
                  const value = row.cells[i].value;
                  return (
                    <div key={key} className="flex min-w-0 flex-1 flex-col">
                      <div className="flex min-h-0 flex-col justify-end border-b border-ctl-border" style={{ flex: `${up / (up + down || 1)} 1 0` }}>
                        {value !== null && value > 0 ? <div data-bar={key} data-value={value} className="rounded-t-[2px] bg-[var(--bar-fill)]" style={{ height: share(value, up) }} /> : null}
                      </div>
                      <div className="min-h-0" style={{ flex: `${down / (up + down || 1)} 1 0` }}>
                        {value !== null && value < 0 ? <div data-bar={key} data-value={value} className="rounded-b-[2px] bg-[var(--bar-fill)]" style={{ height: share(value, down) }} /> : null}
                      </div>
                    </div>
                  );
                })}
              </div>
              <span aria-hidden="true" className="type-meta flex justify-between text-ink-3">
                <span>{periods[0].head}</span>
                {periods.length > 1 ? <span>{periods.at(-1)!.head}</span> : null}
              </span>
              <FigureButton label={row.label} words={row.words} details={row.details} period={periods[newest].name} shown={`${periods[newest].head} ${row.cells[newest].text}`} className="type-meta inline-flex min-h-6 items-center gap-1.5 self-start text-left tabular-nums hover:underline max-sm:min-h-11 max-sm:w-full">
                <span className="text-ink-2">{periods[newest].head}</span>{" "}
                <span className="text-sm font-semibold">{row.cells[newest].text}</span>
              </FigureButton>
            </div>
          );
        })}
      </div>
    </figure>
  );
}
