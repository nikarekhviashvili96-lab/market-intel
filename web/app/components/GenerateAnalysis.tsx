"use client";

// SPEC-0018 REQ-1812, REQ-1814 (PLAN-0014 T7): the owner's Generate of a country page's "What is happening". It asks
// the site's own route for the state when the page opens — runs left today, when the next may start, a run still going,
// or why no analysis can be written for this country — and starts a run ONLY when the button is pressed: the route's
// POST names the country, and the server starts the workflow in its `generate` mode (lib/country-generate.ts). While a
// run goes it shows its steps and the time; when the run has ended the page is read again, and a new text stands above
// only if it passed the checks. Anyone but the owner gets 401/403 from the route and sees nothing here.
// The control keeps one height (44 px) in every state, so the card does not move when the state arrives.
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import PendingButton from "./PendingButton";
import { tbilisiClock } from "@/lib/load-digest";
import { PHASES, type Phase } from "@/lib/regenerate";
import { cn } from "@/lib/utils";

const ROUTE = "/api/economy/analysis";
const POLL_MS = 5_000;
/** The site's limit (lib/country-generate.ts DAILY_RUNS; REQ-1812 "10 runs in a Tbilisi day"), for the words only. */
const DAILY_RUNS = 10;
/** How long a pressed run may take to appear in GitHub's list before the control stops waiting for it. */
const APPEAR_MS = 90_000;

type State = { remaining: number; nextAt: string | null; reason: "ok" | "cooldown" | "limit" | "running"; phase: Phase | null };
type View =
  | { kind: "loading" }
  | { kind: "hidden" }
  | { kind: "error"; message: string }
  | { kind: "refused"; why: string }
  | { kind: "idle"; state: State; ended: boolean }
  | { kind: "running"; since: number; phase: Phase; seen: boolean };

type Fetched = { ok: true; state: State } | { ok: false; view: View };

async function fetchState(country: string): Promise<Fetched> {
  const unavailable = (message = "Generate is unavailable right now."): Fetched => ({ ok: false, view: { kind: "error", message } });
  const res = await fetch(`${ROUTE}?country=${encodeURIComponent(country)}`, { cache: "no-store" }).catch(() => null);
  if (!res) return unavailable();
  if (res.status === 401 || res.status === 403) return { ok: false, view: { kind: "hidden" } };
  const body = (await res.json().catch(() => ({}))) as Partial<State> & { error?: string; refusal?: string };
  if (!res.ok) return unavailable(body.error);
  if (typeof body.refusal === "string") return { ok: false, view: { kind: "refused", why: body.refusal } };
  return typeof body.remaining === "number" && typeof body.reason === "string" ? { ok: true, state: body as State } : unavailable();
}

function Steps({ phase }: { phase: Phase }) {
  const current = phase === "retry" ? "writing" : phase;
  return (
    <span className="inline-flex flex-wrap items-center gap-x-1" data-testid="generate-steps">
      {phase === "starting" ? <span className="font-medium text-foreground">Starting…</span> : null}
      {PHASES.map((p, i) => (
        <span key={p.key} className="inline-flex items-center gap-x-1">
          {i ? <span aria-hidden="true">→</span> : null}
          <span className={cn(p.key === current && "font-medium text-foreground")} aria-current={p.key === current ? "step" : undefined}>
            {p.key === current && phase === "retry" ? "Writing (second attempt)" : p.label}
          </span>
        </span>
      ))}
    </span>
  );
}

function elapsed(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function left(s: State): string {
  const runs = `${s.remaining === 0 ? "none" : s.remaining} of ${DAILY_RUNS} left today`;
  if (s.reason === "limit") return s.nextAt ? `${runs} · next at ${tbilisiClock(s.nextAt)}` : runs;
  return s.reason === "cooldown" && s.nextAt ? `next at ${tbilisiClock(s.nextAt)} · ${runs}` : runs;
}

const BUTTON =
  "inline-flex min-h-11 items-center gap-1.5 rounded-md border px-3 text-sm font-medium transition-colors hover:border-primary/60 hover:text-primary disabled:cursor-not-allowed disabled:text-muted-foreground disabled:hover:border-border disabled:hover:text-muted-foreground";
const BASE = "inline-flex min-h-11 flex-wrap items-center gap-x-2 text-sm";
const NOTE = "type-meta text-ink-3 tabular-nums";

export default function GenerateAnalysis({ country, className }: { country: string; className?: string }) {
  const router = useRouter();
  const [view, setView] = useState<View>({ kind: "loading" });
  const [now, setNow] = useState(() => Date.now());
  const [starting, setStarting] = useState(false);
  const since = useRef(0);

  // the state when the page opens: a question to the site's own server, which starts nothing
  useEffect(() => {
    let live = true;
    void fetchState(country).then((f) => {
      if (!live) return;
      if (!f.ok) setView(f.view);
      else if (f.state.reason === "running") {
        since.current = Date.now();
        setView({ kind: "running", since: since.current, phase: f.state.phase ?? "starting", seen: true });
      } else setView({ kind: "idle", state: f.state, ended: false });
    });
    return () => {
      live = false;
    };
  }, [country]);

  // while a run goes: a clock every second, its step every five
  useEffect(() => {
    if (view.kind !== "running") return;
    const tick = setInterval(() => setNow(Date.now()), 1000);
    const poll = setInterval(async () => {
      const f = await fetchState(country);
      if (!f.ok) return setView(f.view);
      if (f.state.reason === "running") return setView({ kind: "running", since: view.since, phase: f.state.phase ?? "starting", seen: true });
      // not in GitHub's list yet: wait for it to appear, for a while
      if (!view.seen && Date.now() - view.since < APPEAR_MS) return;
      setView({ kind: "idle", state: f.state, ended: true });
      router.refresh(); // the page is read again: a text that passed the checks now stands above
    }, POLL_MS);
    return () => {
      clearInterval(tick);
      clearInterval(poll);
    };
  }, [view, country, router]);

  async function start() {
    setStarting(true); // SPEC-0016 REQ-1623: the button answers at once and cannot be sent twice
    const res = await fetch(ROUTE, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ country }) }).catch(() => null);
    setStarting(false);
    const body = res ? ((await res.json().catch(() => ({}))) as Partial<State> & { error?: string }) : null;
    if (res?.status === 202) {
      since.current = Date.now();
      setNow(since.current);
      return setView({ kind: "running", since: since.current, phase: "starting", seen: false });
    }
    if (res?.status === 409 && body?.error) return setView({ kind: "refused", why: body.error });
    setView({ kind: "error", message: body?.error ?? "The run could not be started." });
  }

  if (view.kind === "hidden") return <span data-state="hidden" hidden />;
  // the same height before the state is known, so nothing moves when it arrives
  if (view.kind === "loading") return <span className={cn(BASE, className)} data-testid="generate" data-state="loading" aria-hidden="true" />;
  if (view.kind === "running")
    return (
      <span className={cn(BASE, "text-muted-foreground", className)} data-testid="generate" data-state="running" role="status">
        <span className="size-2 animate-pulse rounded-full bg-primary motion-reduce:animate-none" aria-hidden="true" />
        <Steps phase={view.phase} />
        <span className="tabular-nums">{elapsed(now - view.since)}</span>
      </span>
    );
  if (view.kind === "error")
    return (
      <span className={cn(BASE, NOTE, className)} data-testid="generate" data-state="error">
        {view.message}
      </span>
    );
  const refused = view.kind === "refused";
  return (
    <span className={cn(BASE, className)} data-testid="generate" data-state={view.kind}>
      <PendingButton type="button" onClick={start} pending={starting} pendingText="Starting…" disabled={refused || view.state.reason !== "ok"} className={BUTTON}>
        Generate
      </PendingButton>
      {refused ? (
        <span className={NOTE} data-testid="generate-why">
          {view.why}
        </span>
      ) : (
        <span className={NOTE} data-testid="generate-left">
          {view.ended ? "The run has ended · " : ""}
          {left(view.state)}
        </span>
      )}
    </span>
  );
}
