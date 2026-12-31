"use client";

// One assumption that is typed (SPEC-0027 REQ-2725, §4m): the number field with what waits in it, which a slider shares, and a row of the
// list under "Assumptions": the value, the suggestion, why, where from, "changed by me" and the way back. It calculates nothing.
import { useEffect, useId, useRef, useState } from "react";
import { inputClass } from "@/app/portfolio/ui";
import type { Field, Input, Num } from "@/lib/companies/valuation";
import { sameNumber, TIMINGS, typed } from "@/lib/companies/valuation-address";
import { FIELD_NAMES, SAY, unit as withUnit } from "@/lib/companies/valuation-words";
import { cn } from "@/lib/utils";

type Draft = {
  field: Field;
  /** The owner's own value, as he gave it. */
  own: string | null;
  /** What is shown while there is none. */
  now: string;
  /** What "back to the suggestion" gives; null: that follows from other inputs. */
  back: Num | null;
  /** The other of the cost of debt and its spread is his, and the one set last counts: any number typed here is his, the suggestion too. */
  counts?: boolean;
  /** It stands there and is not used: typed again, the same number is a change. */
  unused?: boolean;
  onSet: (value: string | null) => void;
  /** One more after each "Return all": what is half typed goes too. */
  cleared: number;
  /** A calculation runs, so `now` may be from before it. */
  old: boolean;
  /** False when a failure, not the switch, took this field away. */
  stands: () => boolean;
};

/** So long after the last key a typed number is handed on by itself: longer than between two keys. */
const TYPED_MS = 700;

/** What is dragged or typed and not handed on yet, and the handing on. */
export function useDraft({ field, own, now, back, counts = false, unused = false, onSet, cleared, old, stands }: Draft) {
  const [draft, setDraft] = useState<string | null>(null);
  const [bad, setBad] = useState(false);
  const [seen, setSeen] = useState(cleared);
  /** What the pause handed on while he may still be typing: leaving the field, or Enter, is then no second change. */
  const [handed, setHanded] = useState<string | null>(null);
  const clear = () => {
    setDraft(null);
    setHanded(null);
    setBad(false);
  };
  if (seen !== cleared) {
    setSeen(cleared);
    clear();
  }
  /** Hands on what waits: once, and the suggestion's shown value, set by hand or by typing, as the suggestion. While he may still be
   *  typing, the field keeps his text, and what is no number yet is no mistake. */
  const take = (typing = false) => {
    if (draft === null) return;
    const value = typed(field, draft);
    if (!typing) setBad(value === null);
    if (value === null) return;
    if (draft === handed) return typing ? undefined : clear();
    if (typing) setHanded(draft);
    else setDraft(null);
    // while a calculation runs `now` may be from before it, so only the suggestion can be compared with
    if (!counts && (own === null ? (old ? back !== null && sameNumber(field, draft, back.text) : sameNumber(field, draft, now)) : back !== null && sameNumber(field, draft, back.text))) {
      if (own !== null) onSet(null);
    } else if (value !== own || (counts && unused)) onSet(value);
  };
  const latest = useRef({ take, stands });
  useEffect(() => {
    latest.current = { take, stands };
  });
  // what waits when the switch, or closing the list, takes the field away belongs to its own case and is not lost
  useEffect(() => () => void (latest.current.stands() && latest.current.take()), []);
  const pause = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(pause.current), []);
  const write = (text: string) => {
    clearTimeout(pause.current);
    setBad(false);
    setHanded(null);
    setDraft(text);
  };
  return {
    draft,
    bad,
    text: draft ?? own?.replace("-", "\u2212") ?? now,
    write,
    /** A key in the number field: handed on by itself when no other follows. */
    type: (text: string) => {
      write(text);
      pause.current = setTimeout(() => latest.current.take(true), TYPED_MS);
    },
    take: () => take(),
    /** Back to the suggestion, with nothing half typed left. */
    toSuggestion: () => {
      clear();
      onSet(null);
    },
    takeLatest: () => latest.current.take(),
  };
}

export function NumberField({ field, draft, told, wide = false }: { field: Field; draft: ReturnType<typeof useDraft>; told: string; wide?: boolean }) {
  const { name, unit, said } = FIELD_NAMES[field];
  return (
    <form
      data-typed="" // on paper its number stays, for it is what the values rest on
      className="flex shrink-0 items-center gap-1.5"
      onSubmit={(event) => {
        event.preventDefault();
        draft.take();
      }}
    >
      <input
        type="text"
        inputMode="text"
        autoComplete="off"
        aria-label={`${name}, ${said}`}
        aria-invalid={draft.bad || undefined}
        aria-describedby={told}
        value={draft.text}
        onChange={(event) => draft.type(event.target.value)}
        onBlur={draft.take}
        className={cn(inputClass, "h-11 text-right font-semibold tabular-nums", wide ? "w-24" : "w-20")}
      />
      <span aria-hidden="true" className={cn("type-body text-ink-2", /^\w/.test(unit) ? "w-13" : "w-4")}>
        {unit}
      </span>
    </form>
  );
}

/** "Back to the suggestion", at the one input it brings back. */
export function Back({ name, onBack }: { name: string; onBack: () => void }) {
  return (
    <button type="button" onClick={onBack} aria-label={`${SAY.back}: ${name}`} className="inline-flex min-h-11 items-center font-semibold text-primary underline underline-offset-2 sm:min-h-6">
      {SAY.back}
    </button>
  );
}

type Props = Omit<Draft, "now" | "back"> & { input: Input; why: string; source: string; notes: string[]; refused: string | null; /** The other weight is his, so this one follows it and not its suggestion. */ follows: boolean; /** Set by a slider of the main view: shown here, changed there. */ fixed: boolean };

export default function ValuationField({ field, own, input, why, source, notes, refused, follows, counts, fixed, onSet, cleared, old, stands }: Props) {
  const { name, unit } = FIELD_NAMES[field];
  const { suggestion, used, origin } = input;
  const text = (one: Num | string | null) => (one === null || typeof one === "string" ? "" : one.text);
  const draft = useDraft({ field, own, now: text(used), back: follows || typeof suggestion === "string" ? null : suggestion, counts, unused: origin === "not used", onSet, cleared, old, stands });
  const id = useId();
  const told = draft.bad ? SAY.typeNumber : refused;
  // the cost of capital set directly has no suggestion of its own: its reason says what stands in its place
  const none = field === "wacc_direct" ? null : SAY.noSuggestion;
  const suggested = suggestion === null ? none : `${SAY.suggested} ${field === "timing" ? SAY.timings.middle.toLowerCase() : withUnit(suggestion, unit)}`;
  const marks = [origin === "follows" && !follows ? SAY.follows : suggested, own === null ? null : SAY.mine, origin === "not used" ? SAY.notUsed : null].filter(Boolean).join(", ");
  return (
    <div className="flex flex-col py-2.5" data-input={field}>
      <div className="flex items-center justify-between gap-3">
        <span className="type-body min-w-0 font-medium">{field === "wacc_direct" ? SAY.direct : name}</span>
        {fixed ? (
          <span className="type-body text-right font-medium whitespace-nowrap tabular-nums" data-used>
            {own !== null ? `${own.replace("-", "\u2212")}${unit}` : used === null ? SAY.notSet : withUnit(used, unit)}
          </span>
        ) : field === "timing" ? (
          <Timing name={name} value={own ?? (typeof used === "string" ? used : "")} onSet={(value) => onSet(value === suggestion ? null : value)} told={`${id}note`} />
        ) : (
          <NumberField field={field} draft={draft} told={told ? `${id}told` : `${id}note`} wide />
        )}
      </div>
      <p className="type-meta mt-0.5 max-w-prose break-words text-ink-2">
        <span id={`${id}note`}>{marks ? `${marks}.` : ""}</span> {why} {source ? <span className="text-ink-3">{source}.</span> : null}
      </p>
      {own === null || fixed ? null : (
        <div className="type-meta">
          <Back name={name} onBack={draft.toSuggestion} />
        </div>
      )}
      {notes.map((one) => (
        <p key={one} className="type-body mt-1 max-w-prose break-words" data-note>
          {one}
        </p>
      ))}
      {told ? (
        <p id={`${id}told`} role="alert" className="type-body text-down-text" data-testid="valuation-refused">
          {told}
        </p>
      ) : null}
    </div>
  );
}

/** The one input that is a word: two choices. */
function Timing({ name, value, onSet, told }: { name: string; value: string; onSet: (value: string) => void; told: string }) {
  const group = useId();
  return (
    <div role="radiogroup" aria-label={name} aria-describedby={told} className="flex shrink-0 rounded-ctl bg-[var(--seg-track)] p-1">
      {TIMINGS.map((one) => (
        <label key={one} className="type-body relative inline-flex min-h-11 min-w-14 cursor-pointer items-center justify-center rounded-ctl px-3 has-checked:bg-[var(--seg-on)] has-checked:font-semibold has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent">
          <input type="radio" name={group} value={one} checked={value === one} onChange={() => onSet(one)} className="absolute inset-0 cursor-pointer appearance-none rounded-ctl outline-none" />
          {SAY.timings[one]}
        </label>
      ))}
    </div>
  );
}
