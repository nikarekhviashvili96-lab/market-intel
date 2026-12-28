"use client";

// "Generate weekly letter" on Markets → Weekly (SPEC-0020 REQ-2009; PLAN-0011 T11 and its deviations of 2026-12-28), the
// owner's alone. It is the regulatory newsletter's Generate (GenerateNewsletter.tsx) for a letter: the place sets the
// kind, so the form asks for the days only — the last finished week, a past week from the server's list, or "My own
// dates" with From and To — each marked "partial" from the stored data. Every word about a choice comes from the server
// (/api/weekly/generate?week=…, the project's own database only); the browser works out no count and only looks at two
// typed dates before it asks (lib/weekly-own-dates.ts), and the server checks a press again. The runs left are the
// Weekly's own, the button says so when no letter can start because the newsletter is being written, and while a letter
// is being written its steps stand in the button's place.
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ask, RunLink, Running, STILL, type Answer } from "@/app/components/GenerateNewsletter";
import PendingButton from "@/app/components/PendingButton";
import { buttonClass, Field, inputClass } from "@/app/portfolio/ui";
import { tbilisiClock } from "@/lib/load-digest";
import type { Phase } from "@/lib/newsletter-generate";
import { cn } from "@/lib/utils";
import type { WeeklyChoice, WeeklyState } from "@/lib/weekly-generate";
import { ownDatesRule, readOwnDates } from "@/lib/weekly-own-dates";

const ROUTE = "/api/weekly/generate";
const POLL_MS = 5_000;
/** Asked a little after the moment the server named, so that its clock has passed it too. */
const AFTER_MS = 5_000;
const LAST = "last";
const PAST = "past";
const OWN = "own";
type Kind = typeof LAST | typeof PAST | typeof OWN;

function runsLeft(s: WeeklyState): string {
  if (s.closed) return s.closed;
  const left = `${s.remaining || "No"} ${s.remaining === 1 ? "letter" : "letters"} left today`;
  return s.nextAt ? `${left} · next at ${tbilisiClock(s.nextAt)}` : left;
}

function Form({ onStarted, blocked }: { onStarted: () => void; blocked: boolean }) {
  const [kind, setKind] = useState<Kind>(LAST);
  const [chosen, setChosen] = useState<string | null>(null);
  const [dates, setDates] = useState({ from: "", to: "" });
  /** The first answer, for the last finished week: it brings the list of past weeks. */
  const [first, setFirst] = useState<WeeklyChoice | null>(null);
  const [answer, setAnswer] = useState<{ query: string; got: Answer<WeeklyChoice>["body"] } | null>(null);
  const [starting, setStarting] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const weeks = first?.weeks ?? [];
  const own = kind === OWN;
  const past = chosen ?? weeks[0]?.friday ?? "";
  const week = kind === PAST ? past : kind;
  const typed = own && dates.from && dates.to ? readOwnDates(dates.from, dates.to, first?.lastClose ?? undefined) : null;
  const wrong = typed && "error" in typed ? typed.error : null;
  /** null: nothing to ask the server yet. */
  const query = own && (!typed || wrong) ? null : new URLSearchParams(own ? { week, ...dates } : { week }).toString();

  useEffect(() => {
    if (query === null) return;
    let live = true;
    void ask<WeeklyChoice>(`${ROUTE}?${query}`).then(({ body }) => {
      if (!live) return; // another week was chosen meanwhile
      setAnswer({ query, got: body });
      if (body.error === undefined && body.friday !== null) setFirst((had) => had ?? body);
    });
    return () => {
      live = false;
    };
  }, [query]);

  const known = query !== null && answer?.query === query ? answer.got : null;
  const choice = known && known.error === undefined ? known : null;

  async function start(event: React.FormEvent) {
    event.preventDefault();
    setStarting(true); // the button answers at once and cannot be sent twice; the server holds a second press too
    setProblem(null);
    const { status, body } = await ask<WeeklyState>(ROUTE, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(own ? { week, ...dates } : { week, friday: choice?.friday }) });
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
    <form onSubmit={start} aria-label="Generate weekly letter" className="flex max-w-2xl flex-col gap-4 rounded-panel border bg-card p-[var(--card-pad)] shadow-none sm:p-[var(--card-pad-wide)]" data-testid="generate-form">
      <fieldset className="flex flex-col gap-1">
        <legend className="pb-1 text-xs font-semibold text-muted-foreground">Period</legend>
        {radio(LAST, "The last finished week")}
        {radio(PAST, "A past week", !weeks.length)}
        {kind === PAST ? (
          <Field label="Week" className="pb-2 sm:max-w-80 sm:pl-6.5">
            <select
              value={past}
              onChange={(e) => {
                setChosen(e.target.value);
                setProblem(null);
              }}
              className={control}
            >
              {weeks.map((w) => (
                <option key={w.friday} value={w.friday}>
                  {w.partial ? `${w.label} (partial)` : w.label}
                </option>
              ))}
            </select>
          </Field>
        ) : null}
        {radio(OWN, "My own dates")}
        {own ? (
          <div className="flex flex-col gap-2 pb-2 sm:pl-6.5">
            <div className="grid grid-cols-1 gap-3 sm:max-w-md sm:grid-cols-2">
              {(["from", "to"] as const).map((end) => (
                <Field key={end} label={end === "from" ? "From" : "To"}>
                  <input
                    type="date"
                    max={first?.lastClose ?? undefined}
                    value={dates[end]}
                    onChange={(e) => {
                      setDates({ ...dates, [end]: e.target.value });
                      setProblem(null);
                    }}
                    required
                    className={control}
                  />
                </Field>
              ))}
            </div>
            <p className="text-xs text-muted-foreground" data-testid="generate-rule">
              {ownDatesRule(first?.lastClose ?? null)}
            </p>
          </div>
        ) : null}
      </fieldset>
      <div role="status" className="flex min-h-16 flex-col gap-1 border-t pt-3 text-sm" data-testid="generate-choice">
        {wrong ? <p className="text-down-text">{wrong}</p> : null}
        {own && !typed ? <p className="text-muted-foreground">Choose both dates to see what is stored for them.</p> : null}
        {query !== null && !known ? <p className="text-muted-foreground">Counting…</p> : null}
        {known?.error !== undefined ? <p className="text-down-text">{known.error}</p> : null}
        {choice ? (
          <>
            <p className="font-semibold" data-testid="generate-period">
              {choice.words}
            </p>
            {/* a sentence that refuses says it all: a line of counts beside it adds nothing */}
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

export default function GenerateWeekly() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<Answer<WeeklyState>["body"] | null>(null);
  const [view, setView] = useState<View>({ kind: "idle" });
  const [now, setNow] = useState(() => Date.now());
  const startedAt = useRef(0);

  const running = view.kind === "running";
  const nextAt = state?.error === undefined ? (state?.nextAt ?? null) : null;

  // the runs left today, asked when the page opens and once more when the next run may start; a run already going
  // is shown as running
  const [due, setDue] = useState(0);
  useEffect(() => {
    if (nextAt === null || running) return;
    const timer = setTimeout(() => setDue((n) => n + 1), Math.max(0, Date.parse(nextAt) - Date.now()) + AFTER_MS);
    return () => clearTimeout(timer);
  }, [nextAt, running]);
  useEffect(() => {
    let live = true;
    void ask<WeeklyState>(ROUTE).then(({ body }) => {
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
      const { body } = await ask<WeeklyState>(ROUTE);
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
    <section aria-label="Generate weekly letter" className="flex flex-col gap-3" data-testid="generate">
      {running ? <Running since={view.since} url={view.url} phase={view.phase} now={now} /> : null}
      {view.kind === "done" ? (
        <p role="status" className="text-sm text-up">
          Done — the new letter is in the list
        </p>
      ) : null}
      {view.kind === "failed" ? (
        <p role="status" className="text-sm text-down-text">
          The run failed and no letter was added — <RunLink url={view.url}>see the run</RunLink>
        </p>
      ) : null}
      {!running ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <PendingButton type="button" pending={false} pendingText="" onClick={() => setOpen(!open)} aria-expanded={open} className={buttonClass("outline", STILL)}>
            Generate weekly letter
          </PendingButton>
          {state ? (
            <span className="text-xs text-muted-foreground tabular-nums" data-testid="generate-left">
              {state.error ?? runsLeft(state)}
            </span>
          ) : null}
        </div>
      ) : null}
      {open && !running ? <Form onStarted={started} blocked={!state || state.error !== undefined || state.closed !== null || state.reason !== "ok"} /> : null}
    </section>
  );
}
