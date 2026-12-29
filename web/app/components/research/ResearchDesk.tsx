"use client";

// The top of Regulatory → Research (the owner's order of 2026-12-29, points 1, 3 and 4): the form when nothing runs, and in
// its place the live card while a report is made. The state comes whole from the site's server (/api/research/state) and
// nothing is kept in the browser, so the card is the same after leaving the page and on another device. A report that is
// ready, or the newest attempt that failed, stands above the open form.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { ask } from "@/app/components/GenerateNewsletter";
import PendingButton from "@/app/components/PendingButton";
import { buttonClass } from "@/app/portfolio/ui";
import type { Now, ResearchState } from "@/lib/research-live";
import { STAGES, type Stage } from "@/lib/research-stages";
import { cn } from "@/lib/utils";
import DeleteResearch from "./DeleteResearch";
import ResearchForm, { type Asked } from "./ResearchForm";

const POLL_MS = 20_000;
/** While the page lies behind another one. */
const SLOW_MS = 120_000;
/** Asked a little after the moment the server named, so that its clock has passed it too. */
const AFTER_MS = 5_000;
const STILL = "transition-none";
const CARD = "flex flex-col gap-4 rounded-panel border bg-card p-[var(--card-pad)] sm:p-[var(--card-pad-wide)]";
const NO_WORD = "How far it is could not be read just now. This card asks again by itself.";

/** The six steps, each with its mark: done, going on, still to come. */
function Steps({ stage }: { stage: Stage | null }) {
  const current = STAGES.findIndex((s) => s.key === stage);
  return (
    <ol className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:gap-x-7" data-testid="research-steps">
      {STAGES.map((s, i) => {
        const done = i < current || stage === "ready";
        const now = i === current && !done;
        return (
          <li key={s.key} aria-current={now ? "step" : undefined} className={cn("flex items-center gap-2 text-sm", now ? "font-semibold" : done ? "" : "text-muted-foreground")}>
            <span aria-hidden="true" className={cn("inline-flex size-5 shrink-0 items-center justify-center rounded-full border", done && "border-accent bg-accent text-accent-on", now && "border-accent")}>
              {done ? (
                <svg viewBox="0 0 12 12" className="size-3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M2.5 6.5 5 9l4.5-6" />
                </svg>
              ) : null}
              {now ? <span className="size-2 animate-pulse rounded-full bg-accent motion-reduce:animate-none" /> : null}
            </span>
            {s.label}
            {done ? <span className="sr-only"> (done)</span> : null}
          </li>
        );
      })}
    </ol>
  );
}

function Running({ now, usual, note }: { now: Extract<Now, { kind: "running" }>; usual: number; note: string | null }) {
  const [clock, setClock] = useState<number | null>(null); // the browser's clock: only after the page is there
  useEffect(() => {
    const tick = () => setClock(Date.now());
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, 10_000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, []);
  const minutes = clock === null ? null : Math.max(0, Math.floor((clock - Date.parse(now.since)) / 60_000));
  return (
    <section aria-label="The report being made" className={CARD} data-testid="research-running">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="type-card-title min-w-0 break-words">{now.title}</h2>
        <p className="text-sm text-muted-foreground tabular-nums" data-testid="research-time">
          {minutes === null ? "" : `${minutes} min so far, `}usually about {usual}
        </p>
      </div>
      <Steps stage={now.stage} />
      <p role="status" className="text-sm">
        {STAGES.find((s) => s.key === now.stage)?.says ?? "Looking how far it is…"}
      </p>
      <p className="text-xs text-muted-foreground">You can leave this page: the work goes on, and the report will be here.</p>
      {note ? (
        <p className="text-xs text-muted-foreground" data-testid="research-note">
          {note}
        </p>
      ) : null}
    </section>
  );
}

function Ready({ now }: { now: Extract<Now, { kind: "ready" }> }) {
  return (
    <section aria-label="The report is ready" className={CARD} data-testid="research-ready">
      <h2 className="type-card-title break-words">{now.title}</h2>
      <Steps stage="ready" />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <Link href={now.href} className={buttonClass("primary", STILL)}>
          Open the report
        </Link>
        <p role="status" className="text-sm">
          Your report is ready.
        </p>
      </div>
    </section>
  );
}

function Failed({ now, refusal, busy, onAgain, onDeleted }: { now: Extract<Now, { kind: "failed" }>; refusal: string | null; busy: boolean; onAgain: () => Promise<string | null>; onDeleted: () => void }) {
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const line = useId();
  async function again() {
    setProblem(null);
    setSending(true);
    const why = await onAgain();
    setSending(false);
    setProblem(why);
  }
  return (
    <section aria-label="The last attempt did not finish" className={CARD} data-testid="research-failed">
      <div className="flex flex-col gap-1.5">
        <h2 className="type-card-title break-words">{now.title}</h2>
        <p role="status" className="text-sm">
          {now.reason}
        </p>
      </div>
      <div className="flex flex-col gap-x-4 gap-y-2 sm:flex-row sm:items-center">
        <PendingButton type="button" pending={sending} pendingText="Starting…" disabled={busy || refusal !== null} aria-describedby={line} onClick={again} className={buttonClass("outline", STILL)}>
          Try again
        </PendingButton>
        <p id={line} role={problem ? "alert" : undefined} className={cn("text-sm", problem ? "text-down-text" : "text-muted-foreground")}>
          {problem ?? refusal ?? "Starts the same report anew."}
        </p>
      </div>
      <div className="-my-2 text-muted-foreground">
        <DeleteResearch request={now.request} title={now.title} what="attempt" onDeleted={onDeleted} />
      </div>
    </section>
  );
}

export default function ResearchDesk({ initial }: { initial: ResearchState }) {
  const router = useRouter();
  const [state, setState] = useState(initial);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const pressing = useRef(false);
  const latest = useRef(0); // the newest look, press or delete: an answer to an older look is no longer true
  const kind = useRef(initial.now.kind);

  /** The list under the desk is the server's: it is read again when what stands on top becomes something else. */
  const show = useCallback((next: ResearchState) => {
    if (next.now.kind !== kind.current) router.refresh();
    kind.current = next.now.kind;
    // a stage that could not be read now leaves the last one that was
    setState((had) => (next.now.kind === "running" && next.now.stage === null && had.now.kind === "running" ? { ...next, now: { ...next.now, stage: had.now.stage } } : next));
  }, [router]);

  const look = useCallback(async () => {
    if (pressing.current) return;
    const mine = ++latest.current;
    const { body } = await ask<ResearchState>("/api/research/state");
    if (mine !== latest.current) return;
    if (body.error !== undefined) return setNote(NO_WORD);
    show(body);
    setNote(body.now.kind === "running" && (!body.asked || body.now.stage === null) ? NO_WORD : null);
  }, [show]);

  useEffect(() => {
    const first = setTimeout(() => void look(), 0);
    const back = () => {
      if (document.visibilityState === "visible") void look();
    };
    document.addEventListener("visibilitychange", back);
    return () => {
      clearTimeout(first);
      document.removeEventListener("visibilitychange", back);
    };
  }, [look]);

  const { now, refusal, nextAt, usual } = state;
  const running = now.kind === "running";
  useEffect(() => {
    if (!running && !refusal) return; // nothing goes and nothing is held: nothing to ask
    let timer: ReturnType<typeof setTimeout>;
    let live = true;
    const wait = () => {
      if (!live) return;
      clearTimeout(timer);
      const pause = document.visibilityState === "visible" ? POLL_MS : SLOW_MS;
      // the server named the moment: wait for it. Once it has passed, a look that fails or a clock that runs ahead is no
      // reason to hurry
      const left = !running && nextAt ? Date.parse(nextAt) - Date.now() : 0;
      timer = setTimeout(() => void look().then(wait), left > 0 ? Math.min(left + AFTER_MS, 24 * 60 * 60_000) : pause);
    };
    wait();
    document.addEventListener("visibilitychange", wait); // the other pace from now on
    return () => {
      live = false;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", wait);
    };
  }, [running, refusal, nextAt, look]);

  /** One press: the server stores and starts, and the card stands there at once. Gives the sentence of a press refused. */
  async function start(sent: Asked | { again: string }, title: string): Promise<string | null> {
    pressing.current = true;
    latest.current++;
    setBusy(true);
    const { status, body } = await ask<{ unsure?: string }>("/api/research/start", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(sent) });
    pressing.current = false;
    setBusy(false);
    if (status === 202) {
      show({ ...state, now: { kind: "running", title, since: new Date().toISOString(), stage: "planning" } });
      setNote(body.error === undefined ? (body.unsure ?? null) : null);
      return null;
    }
    const why = body.error ?? "The site could not be reached.";
    // it may be another tab's start, or a limit reached meanwhile; should a card take the button's place, it says why too
    void look().then(() => setNote(why));
    return why;
  }

  function deleted() {
    show({ ...state, now: { kind: "form" } });
    void look(); // an older attempt may be the newest one now
  }

  if (running) return <Running now={now} usual={usual} note={note} />;
  return (
    <>
      {now.kind === "ready" ? <Ready now={now} /> : null}
      {now.kind === "failed" ? <Failed key={now.request} now={now} refusal={refusal} busy={busy} onAgain={() => start({ again: now.request }, now.title)} onDeleted={deleted} /> : null}
      <ResearchForm refusal={refusal} usual={usual} busy={busy} onStart={(asked) => start(asked, `${asked.country.trim()} — ${asked.topic.trim()}`)} />
    </>
  );
}
