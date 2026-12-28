"use client";

// Start and Delete of one Research request (SPEC-0025 REQ-2508, REQ-2509; PLAN-0016 T8), under its card and on its report,
// the owner's alone. Nothing is asked when the page opens. "Start" asks the site's server what the start uses and what is
// left today, or why it cannot start, and only "Start report" starts it; "Delete" is confirmed the same way, in the words
// of the portfolio's own confirmation. The server checks everything again.
import { useRouter } from "next/navigation";
import { useState } from "react";
import PendingButton from "@/app/components/PendingButton";
import { buttonClass } from "@/app/portfolio/ui";
import type { StartState } from "@/lib/research-start";

const START = "/api/research/start";
const DELETE = "/api/research/delete";
/** No colour fade: half-way through a change of theme a button's text would be unreadable (as lib/nav.ts SEGMENT). */
const SMALL = "px-3 text-xs transition-none";
const NOT_REACHED = "The site could not be reached.";

type View = { kind: "idle" } | { kind: "start"; state: StartState } | { kind: "delete" } | { kind: "said"; words: string };
type Props = {
  /** The request's id. */
  request: string;
  /** "Country — topic", so that a screen reader tells one card's buttons from another's. */
  title: string;
  /** False: a saved request that has no report yet, which can be started. */
  reported: boolean;
  /** Where to go once it is deleted; without it the page is read again. */
  leaveTo?: string;
};

async function ask(address: string, init?: RequestInit): Promise<{ ok: boolean; body: Record<string, unknown> }> {
  const res = await fetch(address, { cache: "no-store", ...init }).catch(() => null);
  const body = (await res?.json().catch(() => null)) as Record<string, unknown> | null | undefined;
  return { ok: Boolean(res?.ok && body), body: body ?? { error: NOT_REACHED } };
}

export default function ResearchActions({ request, title, reported, leaveTo }: Props) {
  const router = useRouter();
  const [view, setView] = useState<View>({ kind: "idle" });
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function send(address: string, init?: RequestInit) {
    setBusy(true); // the button answers at once and cannot be sent twice
    setProblem(null);
    const { ok, body } = await ask(address, init);
    setBusy(false);
    if (ok) return body;
    setProblem(typeof body.error === "string" ? body.error : NOT_REACHED);
    return null;
  }
  const post = (address: string) => send(address, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ request }) });

  async function look() {
    const state = await send(`${START}?request=${request}`);
    if (state) setView({ kind: "start", state: state as StartState });
  }
  async function start() {
    if (await post(START)) setView({ kind: "said", words: "Started. The report is shown here when the run has ended. Open this page again later." });
  }
  async function remove() {
    if (!(await post(DELETE))) return;
    setView({ kind: "said", words: "Deleted." });
    if (leaveTo) router.push(leaveTo);
    router.refresh();
  }
  const show = (next: View) => {
    setProblem(null);
    setView(next);
  };

  const what = reported ? "report" : "request";
  const back = (words: string) => (
    <button type="button" className={buttonClass("outline", SMALL)} disabled={busy} onClick={() => show({ kind: "idle" })}>
      {words}
    </button>
  );
  return (
    <div role="group" aria-label={title} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm" data-testid="research-actions">
      {view.kind === "said" ? <p role="status">{view.words}</p> : null}
      {view.kind === "idle" ? (
        <>
          {reported ? null : (
            <PendingButton type="button" pending={busy} pendingText="Checking…" onClick={look} className={buttonClass("outline", SMALL)}>
              Start
            </PendingButton>
          )}
          <PendingButton type="button" pending={false} pendingText="" disabled={busy} onClick={() => show({ kind: "delete" })} className={buttonClass("ghost", SMALL)}>
            Delete
          </PendingButton>
        </>
      ) : null}
      {view.kind === "start" ? (
        <>
          <p role="status" className="w-full" data-testid="research-allowance">
            {view.state.refusal ?? `This report uses ${view.state.cost} of the ${view.state.left} ${view.state.left === 1 ? "unit" : "units"} left today. One report runs at a time, and starts are 15 minutes apart. Start it?`}
          </p>
          {view.state.refusal ? null : (
            <PendingButton type="button" pending={busy} pendingText="Starting…" onClick={start} className={buttonClass("primary", SMALL)}>
              Start report
            </PendingButton>
          )}
          {back(view.state.refusal ? "Close" : "Not now")}
        </>
      ) : null}
      {view.kind === "delete" ? (
        <>
          <p role="status" className="w-full">
            {reported ? "Delete this report and its request? This cannot be undone." : "Delete this request? This cannot be undone."}
          </p>
          <PendingButton type="button" pending={busy} pendingText="Deleting…" onClick={remove} className={buttonClass("danger", SMALL)}>
            {`Delete ${what}`}
          </PendingButton>
          {back("Keep")}
        </>
      ) : null}
      {problem ? (
        <p role="alert" className="w-full text-down-text">
          {problem}
        </p>
      ) : null}
    </div>
  );
}
