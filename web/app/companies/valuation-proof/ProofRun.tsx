"use client";

// The one button of the trial and its result as plain text to copy (PLAN-0018 T0 (a)).
import { useState } from "react";
import { CardBlock } from "@/app/components/CardBlock";
import PendingButton from "@/app/components/PendingButton";
import { buttonClass } from "@/app/portfolio/ui";
import { refusalText, reportText, type Report } from "@/lib/valuation-proof-text";

export default function ProofRun() {
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  async function run() {
    setRunning(true);
    setResult(null);
    setCopied(null);
    try {
      const answer = await fetch("/api/valuation-proof-run", { method: "POST", cache: "no-store" });
      setResult(answer.ok ? reportText((await answer.json()) as Report) : refusalText(answer.status, answer.headers.get("content-type"), await answer.text()));
    } catch {
      setResult("RESULT: the trial did not run. The site did not answer; try again in a minute.");
    }
    setRunning(false);
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(result ?? "");
      setCopied("Copied.");
    } catch {
      setCopied("Could not copy: select the text below and copy it by hand.");
    }
  }

  return (
    <CardBlock title="Can Python calculate beside the site?">
      <p className="type-body text-ink-2">
        One press makes the site ask a small calculation 21 times and measures each answer, then sends four requests that must be refused, and runs the real calculation four times on an invented company. It takes up to a minute and changes nothing.
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <PendingButton type="button" onClick={run} pending={running} pendingText="Running…" className={buttonClass("primary")}>
          Run the trial
        </PendingButton>
        {result ? (
          <button type="button" onClick={copy} className={buttonClass("outline")}>
            Copy the result
          </button>
        ) : null}
        <span role="status" className="type-meta text-ink-2">
          {copied}
        </span>
      </div>
      {result ? <pre data-testid="proof-result" className="type-body mt-4 whitespace-pre-wrap break-words">{result}</pre> : null}
    </CardBlock>
  );
}
