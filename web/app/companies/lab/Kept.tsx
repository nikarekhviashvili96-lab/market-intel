"use client";

// Keeping what stands in the lab (SPEC-0028 REQ-2846, REQ-2856, section 4j; PLAN-0019 T9b): once after a "Generate" that gave a valuation, and by
// "Save my case" with a name. A slider's move asks for nothing here; the line then says that what is on the screen is not kept. The
// server calculates again and keeps its own answer (app/api/companies/valuation/kept). Without the tables of the kept valuations nothing of
// this is on the page. A name is the owner's own words and is shown as text alone.
import { useEffect, useId, useRef, useState } from "react";
import { CARD } from "@/app/components/CardBlock";
import PendingButton from "@/app/components/PendingButton";
import { buttonClass, Field, inputClass } from "@/app/portfolio/ui";
import type { LabValuation } from "@/lib/companies/lab-ask";
import type { Method } from "@/lib/companies/lab-words";
import { cleanName, keepValuation, KEPT_WORDS, LONGEST_NAME, type Kept } from "@/lib/companies/saved-valuations";
import type { Mine } from "@/lib/companies/valuation";
import { sameMine } from "@/lib/companies/valuation-address";
import { cn } from "@/lib/utils";

type Props = { company: string; methods: Method[]; /** What the page stands on. */ mine: Mine; /** The answer on the screen. */ shown: LabValuation | null; phase: "asking" | "ready" | "failed"; /** The server has kept this answer under this number. */ onKept: (kept: { id: string; of: LabValuation }) => void };
type Outcome = { /** The values it is of. */ mine: Mine; kept: Kept };

export default function KeptLine({ company, methods, mine, shown, phase, onKept }: Props) {
  const [last, setLast] = useState<Outcome | null>(null);
  const [naming, setNaming] = useState(false);
  /** The first answer of this "Generate" has been dealt with. */
  const dealt = useRef(false);
  const here = useRef(true);
  useEffect(() => {
    here.current = true;
    return () => void (here.current = false);
  }, []);
  useEffect(() => {
    if (dealt.current || phase !== "ready" || !shown) return;
    // once for each "Generate": whatever this answer is, a later one comes from a slider
    dealt.current = true;
    if (!shown.cases) return;
    void keepValuation(company, mine, methods, shown.print ?? null).then((kept) => {
      if (!here.current) return;
      setLast({ mine, kept });
      if (kept.is === "kept") onKept({ id: kept.id, of: shown });
    });
  }, [company, methods, mine, shown, phase, onKept]);
  if (!last || last.kept.is === "off" || !shown?.cases || phase === "failed") return null;
  const old = phase === "asking";
  const lines = sameMine(mine, last.mine) ? KEPT_WORDS.lines(last.kept) : [{ text: KEPT_WORDS.moved, bad: false }];
  return (
    <div className="flex flex-col gap-3" data-testid="lab-kept" data-kept={last.kept.is}>
      <div className={cn("flex flex-wrap items-center justify-between gap-x-6 gap-y-2", old && "invisible")}>
        <div role="status" className="type-body min-w-0 flex-1 basis-60" data-testid="lab-kept-line">
          {lines.map(({ text, bad }) => (
            <p key={text} className={cn("break-words", bad ? "text-down-text" : "text-ink-2")}>
              {text}
            </p>
          ))}
        </div>
        <button type="button" onClick={() => setNaming(!naming)} aria-expanded={naming} className={buttonClass("outline")} data-testid="lab-save-open">
          {KEPT_WORDS.save}
        </button>
      </div>
      {naming ? (
        <SaveCase
          ready={!old}
          onSave={async (name) => {
            const kept = await keepValuation(company, mine, methods, shown.print ?? null, name);
            if (kept.is !== "kept") return kept.is === "off" ? "This valuation could not be kept: the tables of the kept valuations are not there." : KEPT_WORDS.lines(kept)[0].text;
            if (here.current) {
              setLast({ mine, kept });
              onKept({ id: kept.id, of: shown });
              setNaming(false);
            }
            return null;
          }}
          onCancel={() => setNaming(false)}
        />
      ) : null}
    </div>
  );
}

/** The name, and "Save". `onSave` gives the reason when nothing was kept; what was kept before is as it was. */
function SaveCase({ ready, onSave, onCancel }: { /** false: a change is being calculated. */ ready: boolean; onSave: (name: string) => Promise<string | null>; onCancel: () => void }) {
  const [text, setText] = useState("");
  const [refused, setRefused] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const about = useId();
  return (
    <form
      className={cn(CARD, "flex flex-col gap-3")}
      aria-label={KEPT_WORDS.save}
      noValidate
      onSubmit={async (event) => {
        event.preventDefault();
        if (!ready || saving) return;
        const name = cleanName(text);
        if (name === null) return setRefused(`Not kept: ${KEPT_WORDS.badName}.`);
        setRefused(null);
        setSaving(true);
        setRefused(await onSave(name));
        setSaving(false);
      }}
      data-testid="lab-save"
    >
      <h2 className="type-card-title">{KEPT_WORDS.save}</h2>
      <Field label="Name" className="max-w-[420px]">
        <input value={text} onChange={(event) => setText(event.target.value)} maxLength={LONGEST_NAME} autoComplete="off" aria-describedby={about} className={cn(inputClass, "min-h-11 sm:min-h-0")} />
      </Field>
      <p id={about} className="type-meta text-ink-2">
        {KEPT_WORDS.about}
      </p>
      {refused ? (
        <p role="alert" className="type-body text-down-text">
          {refused}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <PendingButton pending={saving} pendingText={KEPT_WORDS.saving} disabled={!ready} className={buttonClass()}>
          Save
        </PendingButton>
        <button type="button" onClick={onCancel} className={buttonClass("ghost")}>
          Cancel
        </button>
      </div>
    </form>
  );
}
