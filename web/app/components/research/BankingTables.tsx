// The tables of a "Banking Sector Overview" (the owner's order of 2026-12-30, Part 2): the key figures, the largest banks and the
// banks' soundness with its years. Code made them (ingest/research/banking.py), lib/research.ts read them strictly. A figure has
// its source at its end like every sentence, a calculated one opens to its formula and the figures it is made of, and a missing one says
// whether it was not found or a site refused us. One table each: on a phone every row is a block of its own, from `sm` on it is a
// table; the roles keep it a table for a screen reader when its boxes are none.
import type { Banking, Cite, FigureCell, Labelled, Series, Source } from "@/lib/research";
import { PRESS_ONLY } from "@/lib/research";
import Cites from "./Cites";

export const BANKING_PARTS = [
  { id: "key-figures", label: "Key figures" },
  { id: "largest-banks", label: "The largest banks" },
  { id: "soundness", label: "Soundness, year by year" },
];

const SMALL = "text-xs leading-snug font-normal text-muted-foreground";
const TABLE = "block w-full text-left text-sm sm:table";
const FRAME = "rounded-ctl border";
const HEAD = "hidden border-b bg-soft text-xs text-muted-foreground sm:table-header-group";
const TH = "px-3 py-2 font-semibold sm:px-4";
const ROW = "border-b px-3 py-3 align-top last:border-b-0 sm:table-row sm:p-0";
const CELL = "min-w-0 break-words sm:table-cell sm:px-4 sm:py-3";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** "2025", "2025-Q4", "2025-12" and "2025-12-31" as a reader writes them. */
export function dateSaid(date: string): string {
  const [year, month, day] = date.split("-");
  if (!month) return year;
  if (month.startsWith("Q")) return `${month} ${year}`;
  return day ? `${MONTHS[Number(month) - 1]} ${Number(day)}, ${year}` : `${MONTHS[Number(month) - 1]} ${year}`;
}
/** Whom a figure covers, where that is not plain from its name. */
const scopeSaid = (scope: string | null) => (scope === null ? "scope not confirmed" : ["all banks", "commercial banks", "systemically important banks"].includes(scope) ? scope : null);

function Figure({ shown, cites }: { shown: string; cites: Cite[] }) {
  const last = shown.lastIndexOf(" ") + 1;
  return (
    <>
      {shown.slice(0, last)}
      <Cites cites={cites} word={shown.slice(last)} />
    </>
  );
}

/** A figure, or why there is none. `isPlain`: its sources stand elsewhere in the row. */
function Value({ cell, isPlain = false }: { cell: FigureCell; isPlain?: boolean }) {
  return (
    <>
      {cell.shown !== null ? (
        <span>{isPlain ? cell.shown : <Figure shown={cell.shown} cites={cell.cites} />}</span>
      ) : cell.reason ? null : (
        <span className="text-muted-foreground">{cell.state === "refused" ? "The site refused us" : "Not found"}</span>
      )}
      {cell.pressOnly ? <span className={`block ${SMALL}`}>({PRESS_ONLY})</span> : null}
      {cell.notReviewed ? <span className={`block ${SMALL}`}>Not reviewed</span> : null}
      {cell.state === "refused" ? <span className={`block break-all ${SMALL}`}>{cell.hosts.join(", ")}</span> : null}
      {cell.reason ? <span className={`block ${SMALL}`}>{cell.reason[0].toUpperCase() + cell.reason.slice(1)}</span> : null}
      {cell.also.map((f, i) => (
        <span key={i} className={`block ${SMALL}`} data-testid="research-beside">
          {f.kind === "later" ? `From ${f.date ? dateSaid(f.date) : "a later date"}: ` : "Another source: "}
          <Figure shown={f.shown} cites={f.cites} />
        </span>
      ))}
      {cell.formula ? (
        <details className="group" data-testid="research-calculated">
          <summary className={`relative flex min-h-6 w-fit cursor-pointer items-center underline underline-offset-2 after:absolute after:-inset-x-2 after:-inset-y-2.5 after:content-[''] hover:text-primary print:text-xs! print:no-underline ${SMALL}`}>Calculated</summary>
          <div className={`flex flex-col gap-1 pt-1 ${SMALL}`}>
            <p>{cell.formula[0].toUpperCase() + cell.formula.slice(1)}:</p>
            <ul className="flex flex-col gap-1">
              {cell.of.map((f, i) => (
                <li key={i}>
                  {f.label}
                  {f.date ? ` (${dateSaid(f.date)})` : ""}: <Figure shown={f.shown} cites={f.cites} />
                </li>
              ))}
            </ul>
          </div>
        </details>
      ) : null}
    </>
  );
}

/** The word that stands before a value on a phone, where there is no heading above it. */
const Before = ({ children }: { children: string }) => (
  <span aria-hidden="true" className={`sm:hidden ${SMALL}`}>
    {children}
  </span>
);

function KeyFigures({ rows, sources }: { rows: Labelled[]; sources: Source[] }) {
  return (
    <table role="table" aria-label="Key figures" className={TABLE}>
      <thead role="rowgroup" className={HEAD}>
        <tr role="row">
          {["Figure", "Value", "Date", "Source"].map((name) => (
            <th key={name} role="columnheader" scope="col" className={TH}>
              {name}
            </th>
          ))}
        </tr>
      </thead>
      <tbody role="rowgroup" className="block leading-snug sm:table-row-group normal-nums">
        {rows.map(({ label, cell }) => {
          const from = cell.cites.flatMap((cite) => sources.find((s) => s.number === cite.source)?.title ?? []).join("; ");
          const scope = cell.shown === null ? null : scopeSaid(cell.scope);
          return (
            <tr key={label} role="row" className={`grid grid-cols-2 gap-x-3 gap-y-1 ${ROW}`} data-testid="research-key-figure">
              <th role="rowheader" scope="row" className={`${CELL} font-semibold sm:w-[32%]`}>
                {label}
                {scope ? <span className={`block ${SMALL}`}>{scope}</span> : null}
              </th>
              <td role="cell" className={CELL}>
                <Value cell={cell} />
              </td>
              <td role="cell" className={`${CELL} max-sm:text-xs max-sm:text-muted-foreground`}>
                {cell.date ? dateSaid(cell.date) : cell.shown !== null ? "Date not confirmed" : null}
              </td>
              <td role="cell" className={`${CELL} text-xs text-muted-foreground sm:w-[28%]`}>
                {from || (cell.formula ? "Calculated from this report" : null)}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function LargestBanks({ banks }: { banks: Banking["banks"] }) {
  const columns = ["Assets", "Share", "Owner", "Systemically important"];
  /** A figure of another day than the table's says so. */
  const apart = (cell: FigureCell) => (cell.shown !== null && cell.date !== banks.date ? <span className={`block ${SMALL}`}>{cell.date ? dateSaid(cell.date) : "Date not confirmed"}</span> : null);
  return (
    <table role="table" aria-label="The largest banks" className={TABLE}>
      <thead role="rowgroup" className={HEAD}>
        <tr role="row">
          {["Bank", ...columns].map((name) => (
            <th key={name} role="columnheader" scope="col" className={TH}>
              {name}
            </th>
          ))}
        </tr>
      </thead>
      <tbody role="rowgroup" className="block leading-snug sm:table-row-group normal-nums">
        {banks.rows.map((row) => (
          <tr key={row.bank} role="row" className={`grid grid-cols-2 gap-x-3 gap-y-2 ${ROW}`} data-testid="research-bank">
            <th role="rowheader" scope="row" className={`${CELL} col-span-2 font-semibold sm:w-[24%]`}>
              {row.bank}
            </th>
            {[row.assets, row.share, row.owner, row.systemic].map((cell, i) => (
              <td key={columns[i]} role="cell" className={`${CELL} max-sm:flex max-sm:flex-col`}>
                <Before>{columns[i]}</Before>
                <span className="min-w-0">
                  <Value cell={i === 3 && cell.shown ? { ...cell, shown: cell.shown === "yes" ? "Yes" : "No" } : cell} />
                  {i < 2 ? apart(cell) : null}
                </span>
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** One row is one source with one definition, so its sources stand once, at its name. */
const citesOf = (row: Series): Cite[] => {
  const found = new Map<number, Set<number>>();
  for (const { source, passages } of row.cells.flatMap((c) => c.cites)) found.set(source, new Set([...(found.get(source) ?? []), ...passages]));
  return [...found].map(([source, passages]) => ({ source, passages: [...passages] }));
};

function Years({ label, years, rows }: { label: string; years: string[]; rows: Series[] }) {
  return (
    <table role="table" aria-label={label} className={TABLE}>
      <thead role="rowgroup" className={HEAD}>
        <tr role="row">
          {["Ratio", ...years].map((name) => (
            <th key={name} role="columnheader" scope="col" className={TH}>
              {name}
            </th>
          ))}
        </tr>
      </thead>
      <tbody role="rowgroup" className="block leading-snug sm:table-row-group normal-nums">
        {rows.map((row, r) => {
          const isMissing = row.cells.every((c) => c.shown === null) && row.otherDates.length === 0;
          const refused = row.cells.find((c) => c.state === "refused");
          return (
            <tr key={r} role="row" className={`grid grid-cols-5 gap-x-2 gap-y-1.5 ${ROW}`} data-testid="research-ratio">
              <th role="rowheader" scope="row" className={`${CELL} col-span-5 font-semibold sm:w-[34%]`}>
                <Figure shown={row.label} cites={citesOf(row)} />
                {isMissing ? null : <span className={`block ${SMALL}`}>{scopeSaid(row.scope)}</span>}
                {row.cells.some((c) => c.pressOnly) ? <span className={`block ${SMALL}`}>({PRESS_ONLY})</span> : null}
                {row.cells.some((c) => c.notReviewed) ? <span className={`block ${SMALL}`}>Not reviewed</span> : null}
                {row.method.map((said, i) => (
                  <span key={i} className={`block ${SMALL}`}>
                    Method: {said}
                  </span>
                ))}
                {row.otherDates.map((f, i) => (
                  <span key={i} className={`block ${SMALL}`} data-testid="research-other-date">
                    {f.date ? dateSaid(f.date) : "Date not confirmed"}: <Figure shown={f.shown} cites={f.cites} />
                  </span>
                ))}
              </th>
              {isMissing ? (
                <td role="cell" colSpan={years.length} className={`${CELL} col-span-5`}>
                  <Value cell={refused ?? row.cells[0]} />
                </td>
              ) : (
                row.cells.map((cell, i) => (
                  <td key={years[i]} role="cell" className={`${CELL} max-sm:flex max-sm:flex-col`}>
                    <Before>{years[i]}</Before>
                    {cell.shown !== null ? (
                      <span>{cell.shown}</span>
                    ) : (
                      <span className="text-muted-foreground">
                        <span aria-hidden="true">–</span>
                        <span className="sr-only">Not given by this source</span>
                      </span>
                    )}
                  </td>
                ))
              )}
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

export default function BankingTables({ banking: { keyFigures, banks, soundness, note }, sources, title, part }: { banking: Banking; sources: Source[]; title: string; part: string }) {
  const [figures, largest, sound] = BANKING_PARTS;
  const hasGaps = soundness.rows.some((r) => r.cells.some((c) => c.shown !== null) && r.cells.some((c) => c.shown === null));
  return (
    <>
      <section id={figures.id} className={part} data-testid="research-key-figures">
        <h2 className={title}>{figures.label}</h2>
        <div className={FRAME}>
          <KeyFigures rows={keyFigures} sources={sources} />
        </div>
        <p className={`max-w-[620px] ${SMALL}`}>{note}</p>
      </section>
      <section id={largest.id} className={part} data-testid="research-largest-banks">
        <h2 className={title}>{largest.label}</h2>
        {banks.date ? <p className="text-sm text-ink-2">Assets on {dateSaid(banks.date)}, unless a row says another date.</p> : null}
        {banks.rows.length ? (
          <div className={FRAME}>
            <LargestBanks banks={banks} />
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">No bank with its figures was found.</p>
        )}
        {banks.note ? (
          <p className={`max-w-[620px] ${SMALL}`} data-testid="research-banks-note">
            {banks.note.replace(/\b(?:19|20)\d\d(?:-\d\d(?:-\d\d)?|-Q[1-4])?(?![\w-])/g, dateSaid)}
          </p>
        ) : null}
        <dl className="flex flex-col gap-2 text-sm leading-snug">
          {banks.top.map(({ label, cell }) => (
            <div key={label} className="grid grid-cols-2 gap-x-3 sm:flex sm:gap-x-6">
              <dt className="font-semibold sm:w-[260px]">{label}</dt>
              <dd className="min-w-0">
                <Value cell={cell} />
                {cell.shown !== null && cell.date !== banks.date ? <span className={`block ${SMALL}`}>{cell.date ? dateSaid(cell.date) : "Date not confirmed"}</span> : null}
              </dd>
            </div>
          ))}
        </dl>
      </section>
      <section id={sound.id} className={part} data-testid="research-soundness">
        <h2 className={title}>{sound.label}</h2>
        {soundness.years.length ? (
          <>
            <p className="text-sm text-ink-2">Each row is one source with one definition.{hasGaps ? " A dash: that source gives no figure for the year." : ""}</p>
            <div className={FRAME}>
              <Years label="Soundness" years={soundness.years} rows={soundness.rows} />
            </div>
            {soundness.apart.length ? (
              <>
                <h3 className="text-base leading-snug font-semibold">Other sources, which may measure differently</h3>
                <div className={FRAME}>
                  <Years label="Soundness in other sources" years={soundness.years} rows={soundness.apart} />
                </div>
              </>
            ) : null}
          </>
        ) : (
          <p className="text-sm text-muted-foreground">No ratio with its year was found.</p>
        )}
      </section>
    </>
  );
}
