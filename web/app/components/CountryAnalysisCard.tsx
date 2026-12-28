// The block "What is happening" of a country page (SPEC-0018 REQ-1810, REQ-1812, REQ-1813; PLAN-0014 T7), a card of
// the owner's order of 2026-12-26 ("Every block is a card"). It is drawn for the owner alone — the template decides
// that, from the role the database gave. The stored text is written out as text nodes: nothing of it is ever read as
// HTML. A link is one of the stored headlines the text rests on, and only a whole https address
// (lib/load-country-analysis.ts). With no text yet: one line and the button.
import GenerateAnalysis from "./GenerateAnalysis";
import { CARD, CARD_ROWS } from "./CardBlock";
import { otherFigures, type CountryAnalysis } from "@/lib/load-country-analysis";
import { shownTitle } from "@/lib/shown-title";

const LICENCE = "https://creativecommons.org/licenses/by-nc/4.0/";
const LINK = "inline-flex min-h-11 items-center text-primary underline underline-offset-2";

/** "Dec 27, 2026, 14:05" in Tbilisi time (REQ-1814: en-US formats). */
function writtenAt(iso: string): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Tbilisi", month: "short", day: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso));
}

export default function CountryAnalysisCard({ analysis, changed }: { analysis: CountryAnalysis; changed: boolean }) {
  const stored = analysis.text;
  return (
    <section aria-label="What is happening" data-block="analysis" data-slot="card" className={`${CARD} flex flex-col gap-3`}>
      <h2 className="type-card-title">What is happening</h2>
      {stored ? (
        <>
          <p data-testid="analysis-text" className="type-body max-w-3xl text-foreground">
            {stored.sentences.join(" ")}
          </p>
          <div className="type-meta flex flex-col gap-1 text-ink-3">
            <p data-testid="analysis-written">
              {`Written ${writtenAt(stored.writtenAt)} Tbilisi time by an AI model, from ${otherFigures(analysis.code) ? "figures of the publishers it names" : "the figures on this page"}${stored.headlines.length ? " and the headlines below" : ""}.`}
            </p>
            {changed ? <p className="font-semibold text-ink-2">Figures have changed since this was written</p> : null}
            {stored.sources.includes("ocmedia") ? (
              <p data-testid="analysis-ocmedia">
                Summarised by AI from OC Media headlines. Headlines: OC Media, used under{" "}
                <a href={LICENCE} className={`${LINK} sm:min-h-0`} rel="noopener noreferrer">
                  CC BY-NC 4.0
                </a>
                .
              </p>
            ) : null}
          </div>
          {stored.headlines.length ? (
            <ul data-testid="analysis-headlines" aria-label="Headlines the text rests on" className={CARD_ROWS}>
              {stored.headlines.map((h) => (
                <li key={h.href} className="flex flex-wrap items-center justify-between gap-x-3">
                  <a href={h.href} className={`${LINK} type-body`} rel="noopener noreferrer">
                    {shownTitle(h.title, h.outlet)}
                  </a>
                  <span className="type-meta text-ink-3">{h.outlet}</span>
                </li>
              ))}
            </ul>
          ) : null}
        </>
      ) : (
        <p data-testid="analysis-none" className="type-body text-ink-2">
          {analysis.unread ? "The analysis could not be read just now." : "No analysis has been written yet."}
        </p>
      )}
      {/* the owner's Generate, in a row of its own that has its height before its state arrives: the card does not
          move when it does */}
      <div className="flex min-h-11 items-center">
        <GenerateAnalysis country={analysis.code} />
      </div>
    </section>
  );
}
