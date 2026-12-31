// The pictures of Compare, drawn on the server without a chart library, as those of a company's page are (SPEC-0026 REQ-2614, REQ-2621):
// one measure as a bar for each company on one scale that holds zero, and the price lines that all start at 100. A company keeps its
// colour everywhere, and is never told by the colour alone: its ticker stands at its bar and at the end of its line, and a line has its
// own stroke. A company without a figure has no bar and says why. data-value carries the figures for the tests.
import { formatAxisDate, formatDate } from "@/lib/format";
import type { Column, CompareRow, PriceLines } from "@/lib/companies/compare";
import { cn } from "@/lib/utils";
import { ExplainButton, FigureButton } from "../Explain";

/** A company's look by its place among the chosen: the four chart lines of the site (SPEC-0023 section 10a). */
export const LOOKS: { colour: string; dash?: string }[] = [
  { colour: "var(--line-a)" },
  { colour: "var(--line-b)", dash: "8 4" },
  { colour: "var(--line-c)", dash: "3 3" },
  { colour: "var(--line-d)", dash: "10 3 2 3" },
];
/** The narrowest bar, in percent of the scale: a figure near zero is still seen. */
const THINNEST = 1;

export function Swatch({ place }: { place: number }) {
  return <span aria-hidden="true" data-swatch={place} className="inline-block size-2.5 shrink-0 rounded-[2px]" style={{ background: LOOKS[place].colour }} />;
}

/** Where a bar stands on a scale from `lo` to `hi` that holds zero, in percent: it starts at zero and grows away from it, to the
 *  right for a figure above zero and to the left for one below, the thinnest bar too: the zero line leaves room for it on each
 *  side that holds a figure. */
export function barAt(value: number, lo: number, hi: number): { zero: number; left: number; width: number } {
  const share = ((0 - lo) / (hi - lo || 1)) * 100;
  const zero = Math.min(hi > 0 ? 100 - THINNEST : 100, Math.max(lo < 0 ? THINNEST : 0, share));
  const width = Math.max(THINNEST, value < 0 ? (value / lo) * zero : hi > 0 ? (value / hi) * (100 - zero) : 0);
  return { zero, left: value < 0 ? zero - width : zero, width };
}

/** The same figures in words, for a reader who does not see the picture. */
const said = (row: CompareRow, columns: Column[]): string => `${row.label}: ${columns.map((c, i) => `${c.short} ${row.cells[i].text}`).join("; ")}.`;

/** One measure, a bar for each company. `small`: on top of the page, where the whole picture is one link and no bar is a button. */
export function Bars({ row, columns, small = false }: { row: CompareRow; columns: Column[]; small?: boolean }) {
  const values = row.cells.flatMap((c) => c.value ?? []);
  const [lo, hi] = [Math.min(0, ...values), Math.max(0, ...values)];
  const grid = small ? "grid grid-cols-[4.25rem_minmax(0,1fr)_3.25rem] items-center gap-1.5" : "grid grid-cols-[4.75rem_minmax(0,1fr)_4.25rem] items-center gap-2 sm:grid-cols-[6rem_minmax(0,1fr)_5rem]";
  const lines = columns.map((column, i) => {
    const cell = row.cells[i];
    const bar = cell.value === null ? null : barAt(cell.value, lo, hi);
    const inner = (
      <>
        <span className={cn("flex min-w-0 items-center gap-1.5 text-left", small ? "type-meta" : "text-[13px] font-semibold")}>
          <Swatch place={column.place} />
          <span className="truncate">{column.short}</span>
        </span>{" "}
        {bar === null ? (
          <span className="type-meta col-span-2 text-left leading-tight text-ink-3" data-reason={cell.reason ?? cell.text}>
            {cell.text}
          </span>
        ) : (
          <>
            <span aria-hidden="true" className={cn("relative block", small ? "h-2.5" : "h-4")}>
              <span className="absolute inset-y-[-3px] border-l border-ctl-border" style={{ left: `${bar.zero}%` }} />
              <span data-bar={column.short} data-value={cell.value} className="absolute inset-y-0 rounded-[2px]" style={{ left: `${bar.left}%`, width: `${bar.width}%`, background: LOOKS[column.place].colour }} />
            </span>
            <span className={cn("text-right whitespace-nowrap tabular-nums", small ? "type-meta" : "text-[13px]", cell.best && "font-semibold")}>
              {cell.text}
              {cell.note ? <span className="type-meta block font-normal text-ink-2">{cell.note}</span> : null}
            </span>
          </>
        )}
      </>
    );
    return small ? (
      <span key={column.id} className={grid}>
        {inner}
      </span>
    ) : (
      <FigureButton key={column.id} label={row.label} words={row.words} details={[cell.detail]} period={cell.detail.period} shown={`${column.short} ${cell.text}`} className={cn(grid, "min-h-11 w-full hover:bg-ctl-hover sm:min-h-8")}>
        {inner}
      </FigureButton>
    );
  });
  if (small) return <span className="flex flex-col gap-1.5">{lines}</span>;
  return (
    <figure className="flex min-w-0 flex-col gap-1 max-sm:gap-2 max-sm:px-3" data-testid="compare-chart">
      <figcaption className="type-meta text-ink-2">
        <ExplainButton label={row.label} words={row.words} details={row.cells.map((c) => c.detail)} />
        {row.over ? <span className="block">{row.over}</span> : null}
      </figcaption>
      <p className="sr-only">{said(row, columns)}</p>
      <div className="flex flex-col max-sm:gap-1">{lines}</div>
    </figure>
  );
}

const HEIGHT = 190;
const APART = 17;

/** Price over time: every line starts at 100 on the first day shown; at the end of each stand its ticker and where it is at its own
 *  last close. A line that ends before the newest one stops there, and the day of its last close is named under the picture. */
export function PricePicture({ price }: { price: PriceLines }) {
  const all = price.lines.flatMap((line) => line.points.map(([, value]) => value));
  const [lo, hi] = [Math.min(100, ...all), Math.max(100, ...all)];
  const y = (value: number): number => 8 + ((hi - value) / (hi - lo || 1)) * (HEIGHT - 16);
  const [first, last] = [Date.parse(price.start), Date.parse(price.end)];
  const x = (day: string): number => ((Date.parse(day) - first) / (last - first || 1)) * 100;
  const ends = price.lines.map((line) => ({ line, y: y(line.last) }));
  // names that would stand on each other are moved apart, the order kept
  const placed = [...ends].sort((a, b) => a.y - b.y);
  placed.forEach((one, i) => { if (i) one.y = Math.max(one.y, placed[i - 1].y + APART); });
  const over = Math.max(0, (placed.at(-1)?.y ?? 0) - (HEIGHT - 6));
  placed.forEach((one) => { one.y -= over; });
  const older = price.lines.filter((line) => line.older);
  return (
    <figure className="flex min-w-0 flex-col gap-2 max-sm:px-3" data-testid="compare-chart">
      <figcaption className="type-meta text-ink-2" data-testid="price-start">
        Every line starts at 100 on {formatDate(price.start)}.
      </figcaption>
      <p className="sr-only">{price.lines.map((line) => `${line.short}: ${line.last.toFixed(1)} at its last stored close, ${formatDate(line.day)}`).join("; ")}.</p>
      <div className="relative mr-[5.75rem]" style={{ height: HEIGHT }}>
        <div aria-hidden="true" className="absolute inset-x-0 border-t border-ctl-border" style={{ top: y(100) }} />
        <span aria-hidden="true" className="type-meta absolute -left-0.5 -translate-y-full text-ink-3" style={{ top: y(100) }}>
          100
        </span>
        <svg viewBox={`0 0 100 ${HEIGHT}`} preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible" aria-hidden="true">
          {price.lines.map((line) => (
            <path key={line.short} data-line={line.short} data-first={line.points[0]?.[1]} data-last-day={line.day} d={line.points.map(([day, value], i) => `${i ? "L" : "M"}${x(day).toFixed(2)},${y(value).toFixed(2)}`).join(" ")} fill="none" stroke={LOOKS[line.place].colour} strokeWidth={2} strokeDasharray={LOOKS[line.place].dash} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
          ))}
        </svg>
        {ends.map(({ line, y: top }) => (
          <span key={line.short} aria-hidden="true" className="type-meta absolute left-full flex -translate-y-1/2 items-center gap-1 pl-1.5 whitespace-nowrap" style={{ top }} data-end={line.short}>
            <Swatch place={line.place} />
            <span className="font-semibold">{line.short}</span>
            <span className="tabular-nums">{line.last.toFixed(0)}</span>
          </span>
        ))}
      </div>
      <div aria-hidden="true" className="type-meta mr-[5.75rem] flex justify-between text-ink-2">
        <span>{formatAxisDate(price.start)}</span>
        <span>{formatAxisDate(price.end)}</span>
      </div>
      {older.length ? (
        <p className="type-meta text-ink-2" data-testid="price-older">
          {older.map((line) => `${line.short}: last stored close ${formatDate(line.day)}`).join("; ")}.
        </p>
      ) : null}
    </figure>
  );
}
