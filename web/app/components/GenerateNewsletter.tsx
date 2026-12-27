"use client";

// "Generate newsletter" on Regulatory → Newsletter (SPEC-0022 REQ-2201 to REQ-2208; SPEC-0019 REQ-1904, REQ-1914), the
// owner's alone. The button opens the form: three period choices, "Skip what I already have", the period in words and
// what it holds. Every word about a choice comes from the server (/api/newsletter/generate?choice=…, the project's own
// database only); the browser works out no date and no count, and the server checks a press again. While a run is going
// its steps stand in the button's place, as the digest's Regenerate shows them.
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import PendingButton from "@/app/components/PendingButton";
import { buttonClass, Field, inputClass } from "@/app/portfolio/ui";
import { tbilisiClock } from "@/lib/load-digest";
import type { Choice, GenerateState, Phase } from "@/lib/newsletter-generate";
import { cn } from "@/lib/utils";

const ROUTE = "/api/newsletter/generate";
const POLL_MS = 5_000;
const TYPING_MS = 250;
/** Asked a little after the moment the server named, so that its clock has passed it too. */
const AFTER_MS = 5_000;
const STEPS: { key: Phase | "done"; label: string }[] = [
  { key: "reading", label: "Reading sources" },
  { key: "writing", label: "Writing" },
  { key: "checking", label: "Checking" },
  { key: "done", label: "Done" },
];

/** No colour fade: half-way through a change of theme a button's text would be unreadable (as lib/nav.ts SEGMENT). */
export const STILL = "transition-none";

type Kind = "since" | "range" | "month";
export type Answer<T> = { status: number; body: (T & { error?: undefined }) | { error: string } };

// `ask`, `runsLeft`, `Running` and `RunLink` are also what "Generate" at Markets → Weekly is made of
// (GenerateWeekly.tsx, PLAN-0011 T11), which asks its own route with them.
export async function ask<T>(address: string, init?: RequestInit): Promise<Answer<T>> {
  const res = await fetch(address, { cache: "no-store", ...init }).catch(() => null);
  const body = res ? await res.json().catch(() => null) : null;
  return { status: res?.status ?? 0, body: body ?? { error: "The site could not be reached." } };
}

function elapsed(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export function runsLeft(s: GenerateState): string {
  const left = `${s.remaining || "No"} ${s.remaining === 1 ? "run" : "runs"} left today, both kinds`;
  return s.nextAt ? `${left} · next at ${tbilisiClock(s.nextAt)}` : left;
}

/** A run that is going: its steps, the current one in bold, the time passed and the run's own page. */
export function Running({ since, url, phase, now }: { since: number; url: string | null; phase: Phase; now: number }) {
  const current = phase === "retry" ? "writing" : phase;
  return (
    <p className="flex min-h-11 flex-wrap items-center gap-x-2 text-sm text-muted-foreground" data-testid="generate-steps" role="status">
      <span className="size-2 animate-pulse rounded-full bg-primary motion-reduce:animate-none" aria-hidden="true" />
      {phase === "starting" ? <span className="font-medium text-foreground">Starting…</span> : null}
      {STEPS.map((s, i) => (
        <span key={s.key} className="inline-flex items-center gap-x-2">
          {i ? <span aria-hidden="true">→</span> : null}
          <span className={cn(s.key === current && "font-medium text-foreground")} aria-current={s.key === current ? "step" : undefined}>
            {s.key === current && phase === "retry" ? "Writing (second attempt)" : s.label}
          </span>
        </span>
      ))}
      {/* the clock is not announced: a status that changes every second would be read out every second */}
      <span className="tabular-nums" aria-hidden="true">{elapsed(now - since)}</span>
      {url ? <RunLink url={url}>run</RunLink> : null}
    </p>
  );
}

export function RunLink({ url, children }: { url: string; children: string }) {
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className="text-primary underline underline-offset-2">
      {children}
    </a>
  );
}

function Form({ onStarted, blocked }: { onStarted: () => void; blocked: boolean }) {
  const [kind, setKind] = useState<Kind>("since");
  const [skip, setSkip] = useState(true);
  const [dates, setDates] = useState<{ from?: string; to?: string }>({});
  const [chosenMonth, setMonth] = useState<string | null>(null);
  /** The first answer, for "Since my last issue": it brings today's day, the list of months and the dates to begin with. */
  const [first, setFirst] = useState<Choice | null>(null);
  const [answer, setAnswer] = useState<{ query: string; got: Answer<Choice>["body"] } | null>(null);
  const [starting, setStarting] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const months = first?.months ?? [];
  const from = dates.from ?? first?.start ?? "";
  const to = dates.to ?? first?.end ?? "";
  const month = chosenMonth ?? months[0]?.month ?? "";
  const sent: Record<string, string> = kind === "range" ? { choice: kind, from, to } : kind === "month" ? { choice: kind, month } : { choice: kind };
  const query = new URLSearchParams({ ...sent, skip: skip ? "1" : "0" }).toString();

  useEffect(() => {
    let live = true;
    const wait = setTimeout(async () => {
      const { body } = await ask<Choice>(`${ROUTE}?${query}`);
      if (!live) return; // another choice was made meanwhile
      setAnswer({ query, got: body });
      if (body.error === undefined) setFirst((had) => had ?? body);
    }, TYPING_MS);
    return () => {
      live = false;
      clearTimeout(wait);
    };
  }, [query]);

  const known = answer?.query === query ? answer.got : null;
  const choice = known && known.error === undefined ? known : null;

  async function start(event: React.FormEvent) {
    event.preventDefault();
    setStarting(true); // the button answers at once and cannot be sent twice; the server holds a second press too
    setProblem(null);
    const { status, body } = await ask<GenerateState>(ROUTE, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...sent, skip }) });
    setStarting(false);
    if (status === 202) onStarted();
    else setProblem(body.error ?? "The run could not be started.");
  }

  const pick = (next: Kind) => {
    setKind(next);
    setProblem(null);
  };
  const radio = (value: Kind, label: string, disabled = false) => (
    <label className="flex min-h-11 w-fit items-center gap-2.5 text-sm sm:min-h-8">
      <input type="radio" name="choice" value={value} checked={kind === value} onChange={() => pick(value)} disabled={disabled} className="size-4 accent-[var(--accent)]" />
      {label}
    </label>
  );
  const control = cn(inputClass, "min-h-11 sm:min-h-0");
  return (
    <form onSubmit={start} aria-label="Generate newsletter" className="flex max-w-2xl flex-col gap-4 rounded-panel border bg-card p-[var(--card-pad)] shadow-none sm:p-[var(--card-pad-wide)]" data-testid="generate-form">
      <fieldset className="flex flex-col gap-1">
        <legend className="pb-1 text-xs font-semibold text-muted-foreground">Period</legend>
        {radio("since", "Since my last issue")}
        {radio("range", "From - to", !first)}
        {kind === "range" ? (
          <div className="grid grid-cols-1 gap-3 pb-2 sm:max-w-md sm:grid-cols-2 sm:pl-6.5">
            <Field label="First day">
              <input type="date" max={first?.end} value={from} onChange={(e) => setDates({ from: e.target.value, to })} required className={control} />
            </Field>
            <Field label="Last day">
              <input type="date" max={first?.end} value={to} onChange={(e) => setDates({ from, to: e.target.value })} required className={control} />
            </Field>
          </div>
        ) : null}
        {radio("month", "One past month", !months.length)}
        {kind === "month" ? (
          <Field label="Month" className="pb-2 sm:max-w-52 sm:pl-6.5">
            <select value={month} onChange={(e) => setMonth(e.target.value)} className={control}>
              {months.map((m) => (
                <option key={m.month} value={m.month}>
                  {m.partial ? `${m.label} (partial)` : m.label}
                </option>
              ))}
            </select>
          </Field>
        ) : null}
      </fieldset>
      <label className="flex min-h-11 w-fit items-center gap-2.5 text-sm sm:min-h-8">
        <input type="checkbox" checked={skip} onChange={(e) => setSkip(e.target.checked)} className="size-4 accent-[var(--accent)]" />
        Skip what I already have
      </label>
      <div role="status" className="flex min-h-16 flex-col gap-1 border-t pt-3 text-sm" data-testid="generate-choice">
        {!known ? <p className="text-muted-foreground">Counting…</p> : null}
        {known?.error !== undefined ? <p className="text-down-text">{known.error}</p> : null}
        {choice ? (
          <>
            <p className="font-semibold" data-testid="generate-period">
              {choice.words}
            </p>
            {/* a sentence that refuses says it all: a line of zeros beside it adds nothing */}
            {choice.refusal ? <p>{choice.refusal}</p> : <p data-testid="generate-count">{choice.count}</p>}
            {choice.notes.map((note) => (
              <p key={note} className="text-muted-foreground">
                {note}
              </p>
            ))}
          </>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <PendingButton pending={starting} pendingText="Starting…" disabled={blocked || !choice || choice.refusal !== null} className={buttonClass("primary", STILL)}>
          Generate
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

type View = { kind: "idle" } | { kind: "running"; since: number; url: string | null; phase: Phase } | { kind: "done" } | { kind: "failed"; url: string };

export default function GenerateNewsletter() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<Answer<GenerateState>["body"] | null>(null);
  const [view, setView] = useState<View>({ kind: "idle" });
  const [now, setNow] = useState(() => Date.now());
  const startedAt = useRef(0);

  const running = view.kind === "running";
  const nextAt = state?.error === undefined ? (state?.nextAt ?? null) : null;

  // the runs left today, asked when the page opens and once more when the next run may start; a run already going is
  // shown as running
  const [due, setDue] = useState(0);
  useEffect(() => {
    if (nextAt === null || running) return;
    const timer = setTimeout(() => setDue((n) => n + 1), Math.max(0, Date.parse(nextAt) - Date.now()) + AFTER_MS);
    return () => clearTimeout(timer);
  }, [nextAt, running]);
  useEffect(() => {
    let live = true;
    void ask<GenerateState>(ROUTE).then(({ body }) => {
      if (!live) return;
      setState(body);
      if (body.error !== undefined || !body.latest || body.latest.status === "completed") return;
      startedAt.current = Date.parse(body.latest.createdAt);
      setView({ kind: "running", since: startedAt.current, url: body.latest.url, phase: body.phase ?? "starting" });
    });
    return () => {
      live = false;
    };
  }, [due]);

  useEffect(() => {
    if (view.kind !== "running") return;
    const clock = setInterval(() => setNow(Date.now()), 1000);
    const poll = setInterval(async () => {
      const { body } = await ask<GenerateState>(ROUTE);
      if (body.error !== undefined) return; // one answer missed: the next one tells
      const run = body.latest;
      // the run started here is the newest one made after the press (GitHub's clock may lag a few seconds)
      if (!run || Date.parse(run.createdAt) < startedAt.current - 60_000) return;
      setState(body);
      if (run.status !== "completed") setView({ kind: "running", since: view.since, url: run.url, phase: body.phase ?? "starting" });
      else if (run.conclusion === "success") {
        setView({ kind: "done" });
        router.refresh();
      } else setView({ kind: "failed", url: run.url });
    }, POLL_MS);
    return () => {
      clearInterval(clock);
      clearInterval(poll);
    };
  }, [view, router]);

  function started() {
    startedAt.current = Date.now();
    setNow(startedAt.current);
    setOpen(false);
    setView({ kind: "running", since: startedAt.current, url: null, phase: "starting" });
  }

  return (
    <section aria-label="Generate newsletter" className="flex flex-col gap-3" data-testid="generate">
      {running ? <Running since={view.since} url={view.url} phase={view.phase} now={now} /> : null}
      {view.kind === "done" ? (
        <p role="status" className="text-sm text-up">
          Done — the new issue is in the list
        </p>
      ) : null}
      {view.kind === "failed" ? (
        <p role="status" className="text-sm text-down-text">
          The run failed and no issue was added — <RunLink url={view.url}>see the run</RunLink>
        </p>
      ) : null}
      {!running ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <PendingButton type="button" pending={false} pendingText="" onClick={() => setOpen(!open)} aria-expanded={open} className={buttonClass("outline", STILL)}>
            Generate newsletter
          </PendingButton>
          {state ? (
            <span className="text-xs text-muted-foreground tabular-nums" data-testid="generate-left">
              {state.error ?? runsLeft(state)}
            </span>
          ) : null}
        </div>
      ) : null}
      {open && !running ? <Form onStarted={started} blocked={!state || state.error !== undefined || state.reason !== "ok"} /> : null}
    </section>
  );
}
