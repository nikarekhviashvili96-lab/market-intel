// The key figure of the owner's order of 2026-12-26 (design/OWNER-ORDER-2026-12-26.md): the name, the "big figure
// 30/600" with a "small line beside the figure", and "the change in one line of words".
// The colour of the change follows the order's rule: "green and red only for prices of things one can own (stocks,
// funds, gold, portfolio). Economy figures and exchange rates are neutral grey with their sign, because higher is not
// better there." So the caller says which kind the figure is (`tone`), and the words of the change carry its sign.

/** "owned": a price of something one can own — green up, red down. "neutral": an economy figure or an exchange rate —
 *  grey whatever the sign. */
export type FigureTone = "owned" | "neutral";

export type FigureChange = {
  /** the change in words, with its sign where it has one: "+0.4% this week", "unchanged since 10 December" */
  text: string;
  /** which way it moved; only an "owned" figure takes a colour from it */
  sign: -1 | 0 | 1;
};

/** The text colour of a change — the one place the rule lives. */
export function changeTone(tone: FigureTone, sign: -1 | 0 | 1): "text-up" | "text-down-text" | "text-ink-2" {
  if (tone === "neutral" || sign === 0) return "text-ink-2";
  return sign > 0 ? "text-up" : "text-down-text";
}

const DIRECTION: Partial<Record<number, { arrow: string; word: string }>> = { 1: { arrow: "▲", word: "up" }, [-1]: { arrow: "▼", word: "down" } };

/** Which way a change went, for both tones: an arrow for the eye and the word for a screen reader, so the direction
 *  rests neither on a colour nor on the caller's words. Nothing for a change of zero. */
export function Direction({ sign }: { sign: -1 | 0 | 1 | null }) {
  const d = sign === null ? undefined : DIRECTION[sign];
  if (!d) return null;
  return (
    <>
      <span aria-hidden="true" className="mr-1 text-[0.75em]">
        {d.arrow}
      </span>
      <span className="sr-only">{d.word} </span>
    </>
  );
}

export function Figure({
  label,
  value,
  line,
  change,
  tone,
  children,
}: {
  /** the figure's name: "Policy rate" */
  label: string;
  /** the figure as it is shown: "8.00%" */
  value: string;
  /** the small line beside the figure: a sparkline */
  line?: React.ReactNode;
  change?: FigureChange;
  /** required, so that nobody colours an economy figure by leaving it out */
  tone: FigureTone;
  /** what else the figure shows under the change: its date, a "stale" mark, the link to its series page */
  children?: React.ReactNode;
}) {
  return (
    <div data-testid="figure" className="flex min-w-0 flex-col gap-1">
      <span data-testid="figure-label" className="type-meta text-ink-2">
        {label}
      </span>
      <div className="flex min-w-0 items-end justify-between gap-3">
        <span data-testid="figure-value" className="type-figure min-w-0 text-foreground">
          {value}
        </span>
        {line ? <div className="min-w-0 shrink-0">{line}</div> : null}
      </div>
      {change ? (
        <span data-testid="figure-change" data-tone={tone} data-direction={DIRECTION[change.sign]?.word} className={`type-meta ${changeTone(tone, change.sign)}`}>
          <Direction sign={change.sign} />
          <span data-testid="figure-change-text">{change.text}</span>
        </span>
      ) : null}
      {children ? <div className="type-meta text-ink-3">{children}</div> : null}
    </div>
  );
}
