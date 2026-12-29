"use client";

// The small numbers in a Research report (the owner's orders of 2026-12-28, point 3, and 2026-12-29, point 6; PLAN-0016,
// deviations): the sources of a sentence stand at its end as one small group, "1, 4", and the group is one button. A tap
// opens a panel with each of its documents, the article and the quotation, in the original and translated; one is open at a
// time, and Escape, a tap outside or the keyboard moving on closes it. The quotations come to the browser once, in the frame
// around the report, however many sentences rest on them. Every string is a text node, every address passed safeLink.
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { SOURCE_LINK } from "@/lib/issue-look";
import type { Cite, Passage, ReportBody, Source } from "@/lib/research";

const Evidence = createContext<Pick<ReportBody, "sources" | "passages">>({ sources: [], passages: [] });

export function EvidenceFrame({ sources, passages, children }: Pick<ReportBody, "sources" | "passages"> & { children: React.ReactNode }) {
  return <Evidence value={{ sources, passages }}>{children}</Evidence>;
}

/** The touch area: at least 44 px square under a finger, without a line growing for it or the text spreading apart. */
const AREA =
  "after:absolute after:top-1/2 after:left-1/2 after:h-11 after:w-full after:min-w-11 after:-translate-x-1/2 after:-translate-y-1/2 after:content-[''] pointer-fine:after:h-6 pointer-fine:after:min-w-6 print:after:hidden";

/** Only spans: the panel stands inside a paragraph, right after its numbers, so the keyboard reaches its link next. */
function Panel({ quoted }: { quoted: { source: Source; passages: Passage[] }[] }) {
  const box = useRef<HTMLSpanElement | null>(null);
  useEffect(() => {
    void box.current?.scrollIntoView?.({ block: "nearest" }); // a promise in a new Chrome: never the effect's own answer
  }, []);
  return (
    <span
      ref={box}
      role="dialog"
      aria-label={quoted.length > 1 ? "Sources" : "Source"}
      tabIndex={-1}
      className="absolute inset-x-0 z-20 mt-2 flex max-h-[60vh] scroll-my-28 flex-col gap-4 overflow-y-auto rounded-panel border border-ctl-border bg-card p-4 text-left text-sm leading-relaxed font-normal whitespace-normal text-foreground normal-nums sm:right-auto sm:w-[520px] lg:left-12 print:hidden"
      data-testid="research-source-panel"
    >
      {quoted.map(({ source, passages }) => (
        <span key={source.number} className="flex flex-col gap-2 border-t pt-4 first:border-t-0 first:pt-0">
          <span className="font-semibold break-words">
            <span className="text-muted-foreground">{source.number}</span> {source.title}
          </span>
          {passages.map((p, i) => (
            <span key={i} className="flex flex-col gap-1.5 border-l border-[var(--tint-border)] pl-3">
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
      ))}
    </span>
  );
}

/** The numbers after one sentence, line or row. `word`: the sentence's last word, which they never leave for a line of
 *  their own. */
export default function Cites({ cites, word }: { cites: Cite[]; word: string }) {
  const { sources, passages } = useContext(Evidence);
  const [open, setOpen] = useState(false);
  const group = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const outside = (event: Event) => {
      if (!group.current?.contains(event.target as Node)) setOpen(false);
    };
    const pressed = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      group.current?.querySelector<HTMLElement>("button")?.focus();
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

  const quoted = cites.flatMap((cite) => {
    const source = sources.find((s) => s.number === cite.source);
    return source ? [{ source, passages: cite.passages.map((n) => passages[n]) }] : [];
  });
  const numbers = quoted.map((q) => q.source.number).sort((a, b) => a - b).join(", ");
  return (
    <span ref={group} data-testid="research-cites">
      <span className="whitespace-nowrap">
        <span className="whitespace-normal" data-testid="research-word">
          {word}
        </span>
        {numbers ? (
          <button
            type="button"
            aria-expanded={open}
            aria-label={`${quoted.length > 1 ? "Sources" : "Source"} ${numbers}`}
            onClick={() => setOpen(!open)}
            className={`relative -top-[0.45em] ml-[3px] rounded-[3px] text-[11px] leading-none font-normal text-muted-foreground hover:text-primary aria-expanded:text-primary print:text-[7pt] print:text-inherit ${AREA}`}
          >
            <span className="relative z-[1]">{numbers}</span>
          </button>
        ) : null}
      </span>
      {open ? <Panel quoted={quoted} /> : null}
    </span>
  );
}
