"use client";

// The form on top of Regulatory → Research (SPEC-0025 REQ-2502, AC-2502; the owner's order of 2026-12-29, points 1 and 2),
// the owner's alone: a country of the list, a topic, what interests him most, and one button that starts the report at once. The mode
// and the language have one value each and are not asked for. When nothing can start, the button's own line says why and
// when it can. The server checks every field and every limit again.
import { useId, useState } from "react";
import PendingButton from "@/app/components/PendingButton";
import { buttonClass, Field, inputClass } from "@/app/portfolio/ui";
import { BANKING, FOCUS_MAX, readRequest } from "@/lib/research-request";
import { cn } from "@/lib/utils";
import CountryField from "./CountryField";
import TopicField from "./TopicField";

/** 16 px on a phone: at smaller type it zooms into the page as soon as a field is touched. */
const CONTROL = cn(inputClass, "min-h-11 text-[16px] font-normal text-foreground sm:min-h-0 sm:text-sm");
/** They fill the topic and start nothing. */
const EXAMPLES = [BANKING, "Stablecoins", "Open banking", "Cyber risk", "Consumer credit"];

export type Asked = { country: string; topic: string; focus: string };
type Props = {
  /** Why nothing can start now, and when it can. */
  refusal: string | null;
  usual: number;
  busy: boolean;
  /** Starts the report; the sentence that says why it did not, or null. */
  onStart: (asked: Asked) => Promise<string | null>;
};

export default function ResearchForm({ refusal, usual, busy, onStart }: Props) {
  const [country, setCountry] = useState("");
  const [topic, setTopic] = useState("");
  const [focus, setFocus] = useState("");
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const line = useId();

  async function start(event: React.FormEvent) {
    event.preventDefault();
    const read = readRequest({ country, topic, focus });
    if ("error" in read) return setProblem(read.error);
    const asked = { country: read.country, topic, focus }; // the list's name, whichever of its names was typed
    setProblem(null);
    setSending(true); // the button answers at once and cannot be sent twice; the server holds a second press too
    const why = await onStart(asked);
    setSending(false);
    setProblem(why);
  }
  /** A sentence about a field goes as soon as a field is changed. */
  const change = (set: (value: string) => void) => (value: string) => {
    set(value);
    setProblem(null);
  };

  return (
    <form onSubmit={start} noValidate aria-label="New report" className="flex flex-col gap-4 rounded-panel border bg-card p-[var(--card-pad)] shadow-none sm:p-[var(--card-pad-wide)]" data-testid="research-form">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <CountryField value={country} onValue={change(setCountry)} className={CONTROL} />
        <TopicField value={topic} onValue={change(setTopic)} className={CONTROL} />
      </div>
      <div role="group" aria-label="Example topics" className="flex flex-wrap items-center gap-x-2 gap-y-3 text-xs text-muted-foreground sm:gap-y-2">
        <span>For example</span>
        {EXAMPLES.map((example) => (
          <button key={example} type="button" onClick={() => change(setTopic)(example)} className="min-h-9 rounded-full border bg-soft px-3 text-foreground transition-none hover:border-[var(--ctl-border-hover)] sm:min-h-7">
            {example}
          </button>
        ))}
      </div>
      <Field label="What interests me most (optional)">
        <textarea
          value={focus}
          onChange={(e) => {
            change(setFocus)(e.target.value);
            // one line that grows with what is written: its own height first, then the text's, with the two edges
            e.target.style.height = "auto";
            e.target.style.height = `${e.target.scrollHeight + 2}px`;
          }}
          maxLength={FOCUS_MAX}
          rows={1}
          autoComplete="off"
          placeholder="A question the report must answer"
          className={cn(CONTROL, "h-auto resize-none overflow-hidden py-[9px] leading-snug")}
        />
      </Field>
      <div className="flex flex-col gap-x-4 gap-y-2 sm:flex-row sm:items-center">
        <PendingButton pending={sending} pendingText="Starting…" disabled={busy || refusal !== null} aria-describedby={line} className={buttonClass("primary", "transition-none")}>
          Start research
        </PendingButton>
        {problem ? (
          <p id={line} role="alert" className="text-sm text-down-text">
            {problem}
          </p>
        ) : (
          <p id={line} className={cn("text-sm", refusal ? "text-foreground" : "text-muted-foreground")} data-testid="research-when">
            {refusal ?? `Usually ready in about ${usual} minutes. You can leave the page.`}
          </p>
        )}
      </div>
      <p className="text-xs text-muted-foreground">What you type is sent to a web search. Write nothing private.</p>
    </form>
  );
}
