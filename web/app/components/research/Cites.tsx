"use client";

// The small numbers in a Research report (the owner's order of 2026-12-28, point 3; PLAN-0016, deviations): a tap on [1]
// opens a panel with the document, the article and the quotation, in the original and translated; one is open at a time,
// and Escape, a tap outside or the keyboard moving on closes it. The quotations come to the browser once, in the frame
// around the report, however many sentences rest on them. Every string is a text node, every address passed safeLink.
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { SOURCE_LINK } from "@/lib/issue-look";
import type { Cite, Passage, ReportBody, Source } from "@/lib/research";

const Evidence = createContext<Pick<ReportBody, "sources" | "passages">>({ sources: [], passages: [] });

export function EvidenceFrame({ sources, passages, children }: Pick<ReportBody, "sources" | "passages"> & { children: React.ReactNode }) {
  return <Evidence value={{ sources, passages }}>{children}</Evidence>;
}

/** The touch area: 44 px square under a finger, without a line growing for it. Numbers that stand side by side share the
 *  room: each is 44 px high and as wide as itself with its space, so that no area lies over a neighbour. */
const AREA = "after:absolute after:top-1/2 after:left-1/2 after:h-11 after:-translate-x-1/2 after:-translate-y-1/2 after:content-[''] pointer-fine:after:h-6 print:after:hidden";
const ALONE = "px-px after:w-11 pointer-fine:after:w-6";
const BESIDE = "px-1 after:w-full pointer-coarse:px-2.5 print:px-px";

/** Only spans: the panel stands inside a paragraph, right after its number, so the keyboard reaches its link next. */
function Panel({ source, passages, atEnd }: { source: Source; passages: Passage[]; atEnd: boolean }) {
  const box = useRef<HTMLSpanElement | null>(null);
  useEffect(() => {
    void box.current?.scrollIntoView?.({ block: "nearest" }); // a promise in a new Chrome: never the effect's own answer
  }, []);
  return (
    <span
      ref={box}
      role="dialog"
      aria-label={`Source ${source.number}`}
      tabIndex={-1}
      className={`absolute inset-x-0 z-20 mt-2 flex max-h-[60vh] scroll-my-4 flex-col gap-2 overflow-y-auto rounded-panel border border-ctl-border bg-card p-4 text-left text-sm leading-relaxed font-normal whitespace-normal text-foreground normal-nums shadow-lg sm:w-[520px] print:hidden ${atEnd ? "sm:left-auto" : "sm:right-auto"}`}
      data-testid="research-source-panel"
    >
      <span className="font-semibold break-words">{source.title}</span>
      {passages.map((p, i) => (
        <span key={i} className="flex flex-col gap-1.5 border-l-2 border-[var(--tint-border)] pl-3">
          {p.article ? <span className="font-semibold break-words">{p.article}</span> : null}
          <span dir="auto" className="[overflow-wrap:anywhere]" data-testid="research-original">
            {p.text}
          </span>
          {p.translation ? (
            <span className="[overflow-wrap:anywhere] text-ink-2" data-testid="research-translation">
              <span className="font-semibold">Unofficial translation by AI: </span>
              {p.translation}
            </span>
          ) : null}
        </span>
      ))}
      {source.href ? (
        <a href={source.href} {...SOURCE_LINK} className="inline-flex min-h-11 w-fit items-center text-primary underline underline-offset-2 sm:min-h-0">
          Open the document
        </a>
      ) : null}
    </span>
  );
}

/** The numbers after one sentence, line or row. `word`: the sentence's last word, which the first number never leaves for
 *  a line of its own. `atEnd`: they stand at the right edge, and so does the panel. */
export default function Cites({ cites, word, atEnd = false }: { cites: Cite[]; word?: string; atEnd?: boolean }) {
  const { sources, passages } = useContext(Evidence);
  const [open, setOpen] = useState<number | null>(null);
  const group = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    if (open === null) return;
    const outside = (event: Event) => {
      if (!group.current?.contains(event.target as Node)) setOpen(null);
    };
    const pressed = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(null);
      group.current?.querySelector<HTMLElement>('[aria-expanded="true"]')?.focus();
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    document.addEventListener("keydown", pressed);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      document.removeEventListener("keydown", pressed);
    };
  }, [open]);

  return (
    <span ref={group} data-testid="research-cites">
      {cites.map((cite, i) => {
        const source = sources.find((s) => s.number === cite.source);
        const isOpen = open === cite.source;
        return source ? (
          <span key={cite.source} className="whitespace-nowrap">
            {i === 0 && word ? <span data-testid="research-word">{`${word}\u00a0`}</span> : null}
            <button
              type="button"
              aria-expanded={isOpen}
              aria-label={`[${cite.source}] ${source.title}`}
              onClick={() => setOpen(isOpen ? null : cite.source)}
              className={`relative rounded-[4px] text-[12px] leading-none font-medium text-primary hover:underline print:text-inherit ${AREA} ${cites.length > 1 ? BESIDE : ALONE}`}
            >
              <span className="relative z-[1]">[{cite.source}]</span>
            </button>
            {isOpen ? <Panel source={source} passages={cite.passages.map((n) => passages[n])} atEnd={atEnd} /> : null}
          </span>
        ) : null;
      })}
    </span>
  );
}
