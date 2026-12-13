"use client";

// SPEC-0008 REQ-810, REQ-813: the owner's Regenerate — on the digest card and the digest page. It asks the server route
// for the state (runs left today, cooldown, a run still going), starts a run, shows its steps as they happen
// (Fetching news → Writing → Checking → Done) with the elapsed time while it polls, then reloads the digest; a failed
// run shows its link. Anyone but the owner gets 401/403 from the route and sees
// nothing here.
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import PendingButton from "./PendingButton";
import { tbilisiClock } from "@/lib/load-digest";
import { PHASES, type Phase, type RegenState } from "@/lib/regenerate";
import { cn } from "@/lib/utils";

const ROUTE = "/api/digest/regenerate";
const POLL_MS = 5_000;

type View =
  | { kind: "loading" }
  | { kind: "hidden" }
  | { kind: "error"; message: string }
  | { kind: "idle"; state: RegenState }
  | { kind: "running"; since: number; url: string | null; phase: Phase }
  | { kind: "failed"; url: string | null }
  | { kind: "done" };

type Fetched = { ok: true; state: RegenState } | { ok: false; view: View };

async function fetchState(): Promise<Fetched> {
  const unavailable = (message = "Regenerate is unavailable right now."): Fetched => ({ ok: false, view: { kind: "error", message } });
  const res = await fetch(ROUTE, { cache: "no-store" }).catch(() => null);
  if (!res) return unavailable();
  if (res.status === 401 || res.status === 403) return { ok: false, view: { kind: "hidden" } };
  const body = (await res.json().catch(() => ({}))) as RegenState & { error?: string };
  return res.ok ? { ok: true, state: body } : unavailable(body.error);
}

/** "Fetching news → Writing → Checking → Done", the current step in bold. */
function Steps({ phase }: { phase: Phase }) {
  const current = phase === "retry" ? "writing" : phase;
  return (
    <span className="inline-flex flex-wrap items-center gap-x-1" data-testid="regenerate-steps">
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

export default function RegenerateButton({ className }: { className?: string }) {
  const router = useRouter();
  const [view, setView] = useState<View>({ kind: "loading" });
  const [now, setNow] = useState(() => Date.now());
  const startedAt = useRef<number | null>(null);
  const [starting, setStarting] = useState(false);

  // a run already going when the page opens is shown as running
  useEffect(() => {
    let live = true;
    void fetchState().then((f) => {
      if (!live) return;
      if (!f.ok) setView(f.view);
      else if (f.state.reason === "running" && f.state.latest) {
        startedAt.current = new Date(f.state.latest.createdAt).getTime();
        setView({ kind: "running", since: startedAt.current, url: f.state.latest.url, phase: f.state.phase ?? "starting" });
      } else setView({ kind: "idle", state: f.state });
    });
    return () => {
      live = false;
    };
  }, []);

  // while running: a clock every second, the run's status every ten
  useEffect(() => {
    if (view.kind !== "running") return;
    const tick = setInterval(() => setNow(Date.now()), 1000);
    const poll = setInterval(async () => {
      const f = await fetchState();
      if (!f.ok) return setView(f.view);
      const s = f.state;
      const run = s.latest;
      // the dispatched run is the newest one created after the click (GitHub's clock may lag a few seconds)
      if (!run || new Date(run.createdAt).getTime() < (startedAt.current ?? 0) - 60_000) return;
      if (run.status !== "completed") {
        setView({ kind: "running", since: view.since, url: run.url, phase: s.phase ?? "starting" });
        return;
      }
      if (run.conclusion === "success") {
        setView({ kind: "done" });
        router.refresh();
      } else setView({ kind: "failed", url: run.url });
    }, POLL_MS);
    return () => {
      clearInterval(tick);
      clearInterval(poll);
    };
  }, [view, router]);

  async function start() {
    setStarting(true); // SPEC-0016 REQ-1623: the button answers at once and cannot be sent twice
    const res = await fetch(ROUTE, { method: "POST" }).catch(() => null);
    setStarting(false);
    const body = res ? ((await res.json().catch(() => ({}))) as RegenState & { error?: string }) : null;
    if (!res || res.status !== 202) {
      setView({ kind: "error", message: body?.error ?? "The run could not be started." });
      return;
    }
    startedAt.current = Date.now();
    setNow(Date.now());
    setView({ kind: "running", since: startedAt.current, url: null, phase: "starting" });
  }

  if (view.kind === "hidden" || view.kind === "loading") return null;
  const base = "inline-flex min-h-11 items-center gap-2 text-sm";
  if (view.kind === "running")
    return (
      <span className={cn(base, "text-muted-foreground", className)} data-testid="regenerate" role="status">
        <span className="size-2 animate-pulse rounded-full bg-primary motion-reduce:animate-none" aria-hidden="true" />
        <Steps phase={view.phase} />
        <span className="tabular-nums">{elapsed(now - view.since)}</span>
        {view.url ? (
          <a href={view.url} target="_blank" rel="noopener noreferrer" className="text-primary underline-offset-2 hover:underline">
            run
          </a>
        ) : null}
      </span>
    );
  if (view.kind === "done")
    return (
      <span className={cn(base, "text-up", className)} data-testid="regenerate" role="status">
        Done — the digest is updated
      </span>
    );
  if (view.kind === "failed")
    return (
      <span className={cn(base, "text-down-text", className)} data-testid="regenerate" role="status">
        The run failed —{" "}
        {view.url ? (
          <a href={view.url} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
            see the run
          </a>
        ) : (
          "see GitHub Actions"
        )}
      </span>
    );
  if (view.kind === "error")
    return (
      <span className={cn(base, "text-xs text-muted-foreground", className)} data-testid="regenerate">
        {view.message}
      </span>
    );
  const s = view.state;
  const note =
    s.reason === "limit"
      ? "none left today"
      : s.reason === "cooldown" && s.nextAt
        ? `next at ${tbilisiClock(s.nextAt)} · ${s.remaining} left today`
        : `${s.remaining} of 6 left today`;
  return (
    <span className={cn("inline-flex flex-wrap items-center gap-x-2", className)} data-testid="regenerate">
      <PendingButton
        type="button"
        onClick={start}
        pending={starting}
        pendingText="Starting…"
        disabled={s.reason !== "ok"}
        className="inline-flex min-h-11 items-center gap-1.5 rounded-md border px-3 text-sm font-medium transition-colors hover:border-primary/60 hover:text-primary disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:border-border disabled:hover:text-current"
        title="Fetch the latest headlines and rewrite the digest. Prices stay at the last close."
      >
        Regenerate
      </PendingButton>
      <span className="text-xs text-muted-foreground tabular-nums" data-testid="regenerate-left">
        {note}
      </span>
    </span>
  );
}
