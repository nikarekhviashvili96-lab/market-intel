"use client";

// "New report" on Regulatory → Research (SPEC-0025 REQ-2502, AC-2502), the owner's alone. The form has one working button,
// "Save request": it stores what is asked and shows the request's id. Nothing is started: Start stands under its card.
// Comparison and Georgian are not offered yet. The route checks every field again.
import { useRouter } from "next/navigation";
import { useState } from "react";
import PendingButton from "@/app/components/PendingButton";
import { buttonClass, Field, inputClass } from "@/app/portfolio/ui";
import { COUNTRY_MAX, FOCUS_MAX, OWN_TOPIC_MAX, readRequest, TOPICS } from "@/lib/research-request";
import { cn } from "@/lib/utils";

const ROUTE = "/api/research/request";
const OWN = "own";
/** No colour fade: half-way through a change of theme a button's text would be unreadable (as lib/nav.ts SEGMENT). */
const STILL = "transition-none";
const NOT_SAVED = "The request could not be saved. Nothing was stored and nothing was started.";
const CONTROL = cn(inputClass, "min-h-11 sm:min-h-0");

/** A choice with one value for now. */
function Only({ legend, name, label }: { legend: string; name: string; label: string }) {
  return (
    <fieldset className="flex flex-col gap-1">
      <legend className="pb-1 text-xs font-semibold text-muted-foreground">{legend}</legend>
      <label className="flex min-h-11 w-fit items-center gap-2.5 text-sm sm:min-h-8">
        <input type="radio" name={name} defaultChecked className="size-4 accent-[var(--accent)]" />
        {label}
      </label>
    </fieldset>
  );
}

function Form({ onSaved }: { onSaved: (id: string) => void }) {
  const [country, setCountry] = useState("");
  const [topic, setTopic] = useState("resolution");
  const [own, setOwn] = useState("");
  const [focus, setFocus] = useState("");
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    const request = readRequest({ mode: "overview", language: "en", country, topic, own_topic: own, focus });
    if ("error" in request) return setProblem(request.error);
    setSaving(true);
    setProblem(null);
    const res = await fetch(ROUTE, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(request) }).catch(() => null);
    const answer = (await res?.json().catch(() => null)) as { id?: string; error?: string } | null;
    setSaving(false);
    if (res?.status === 201 && answer?.id) onSaved(answer.id);
    else setProblem(answer?.error ?? NOT_SAVED);
  }

  return (
    // a sentence about a field goes as soon as a field is changed
    <form onSubmit={save} onChange={() => setProblem(null)} noValidate aria-label="New report" className="flex max-w-2xl flex-col gap-4 rounded-panel border bg-card p-[var(--card-pad)] shadow-none sm:p-[var(--card-pad-wide)]" data-testid="research-form">
      <Field label="Country">
        <input value={country} onChange={(e) => setCountry(e.target.value)} maxLength={COUNTRY_MAX} autoComplete="off" aria-required className={CONTROL} />
      </Field>
      <div className="flex flex-col gap-3">
        <Field label="Topic">
          <select value={topic} onChange={(e) => setTopic(e.target.value)} className={CONTROL}>
            {Object.entries(TOPICS).map(([code, name]) => (
              <option key={code} value={code}>
                {name}
              </option>
            ))}
            <option value={OWN}>In my own words</option>
          </select>
        </Field>
        {topic === OWN ? (
          <Field label="Topic in your own words">
            <input value={own} onChange={(e) => setOwn(e.target.value)} maxLength={OWN_TOPIC_MAX} autoComplete="off" aria-required className={CONTROL} />
          </Field>
        ) : null}
        <Field label="What interests me most (optional)">
          <textarea value={focus} onChange={(e) => setFocus(e.target.value)} maxLength={FOCUS_MAX} rows={3} autoComplete="off" className={cn(inputClass, "h-auto resize-y py-2 leading-snug")} />
        </Field>
        <p className="text-xs text-muted-foreground">What you type here is sent to a web search when the report is made. Write nothing private or internal.</p>
      </div>
      <Only legend="Mode" name="mode" label="Overview" />
      <Only legend="Report language" name="language" label="English" />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <PendingButton pending={saving} pendingText="Saving…" className={buttonClass("primary", STILL)}>
          Save request
        </PendingButton>
        {problem ? (
          <p role="alert" className="text-sm text-down-text">
            {problem}
          </p>
        ) : null}
      </div>
    </form>
  );
}

export default function ResearchForm() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);

  function done(id: string) {
    setSaved(id);
    setOpen(false);
    router.refresh(); // the list below shows it as "Not run yet"
  }

  return (
    <section aria-label="New report" className="flex flex-col gap-3">
      <PendingButton type="button" pending={false} pendingText="" onClick={() => setOpen(!open)} aria-expanded={open} className={buttonClass("outline", `${STILL} w-fit`)}>
        New report
      </PendingButton>
      {saved ? (
        <p role="status" className="text-sm [overflow-wrap:anywhere]" data-testid="research-saved">
          Saved, not started. Request id: {saved}
        </p>
      ) : null}
      {open ? <Form onSaved={done} /> : null}
    </section>
  );
}
