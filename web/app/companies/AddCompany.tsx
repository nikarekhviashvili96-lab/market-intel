"use client";

// The box on top of the list of companies (SPEC-0026 REQ-2602, REQ-2625; PLAN-0017 T9): a ticker, "Add", and one line under them.
// The line is what the last press was answered; without one it is what the site's server says of the company asked for last, so a page
// opened again says the same. While one is on its way the list is read again by itself, from the database alone, and stops at the
// moment the server named.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState, useTransition } from "react";
import { ask } from "@/app/components/GenerateNewsletter";
import PendingButton from "@/app/components/PendingButton";
import { buttonClass, inputClass } from "@/app/portfolio/ui";
import { BAD_TICKER, cleanTicker, type CompanyLink, type Said } from "@/lib/companies/ask";
import { cn } from "@/lib/utils";

const LOOK_AGAIN_MS = 15_000;
const HINT = "A US company by its ticker, at most ten new ones a day. Its figures come from its reports at the SEC.";
/** `waits`: true only until the company asked for has an answer, which then takes its place. */
type Line = Omit<Said, "left"> & { waits?: boolean };

export default function AddCompany({ said }: { said: Said | null }) {
  const router = useRouter();
  const [ticker, setTicker] = useState("");
  const [answer, setAnswer] = useState<Line | null>(null);
  const [sending, setSending] = useState(false);
  const [reading, startReading] = useTransition();
  const line = useId();

  const left = said?.left ?? null;
  useEffect(() => {
    if (left === null) return;
    const end = Date.now() + left;
    const look = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    const timer = setInterval(() => {
      look();
      if (Date.now() > end) clearInterval(timer); // the look after the last moment brings the sentence that says so
    }, LOOK_AGAIN_MS);
    document.addEventListener("visibilitychange", look);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", look);
    };
  }, [left, router]);

  async function add(event: React.FormEvent) {
    event.preventDefault();
    const asked = cleanTicker(ticker);
    if (!asked) return setAnswer({ text: BAD_TICKER, link: null, bad: true });
    setAnswer(null);
    setSending(true); // the button answers at once and cannot be sent twice; the server holds a second press too
    const { status, body } = await ask<{ unsure?: string }>("/api/companies/add", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ticker: asked }) });
    setSending(false);
    if (body.error !== undefined) {
      const { error, link = null, stored } = body as { error: string; link?: CompanyLink | null; stored?: boolean };
      setAnswer({ text: error, link, bad: link === null, waits: stored });
      if (!stored) return;
    } else if (status === 202) {
      setTicker("");
      if (body.unsure) setAnswer({ text: body.unsure, link: null, bad: false, waits: true });
    }
    startReading(() => router.refresh());
  }

  const answered = answer?.waits && !reading && said !== null && left === null;
  const shown: Line = (answered ? null : answer) ?? said ?? { text: HINT, link: null, bad: false };
  return (
    <form onSubmit={add} noValidate aria-label="Add a company" className="flex flex-col gap-2" data-testid="add-company">
      <div className="flex max-w-md items-center gap-2">
        <input
          value={ticker}
          onChange={(e) => {
            setTicker(e.target.value);
            setAnswer(null);
          }}
          aria-label="Ticker"
          aria-describedby={line}
          aria-invalid={answer?.bad || undefined}
          placeholder="Ticker, for example MSFT"
          autoComplete="off"
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          maxLength={40}
          // 16 px: under that a phone zooms into the box
          className={cn(inputClass, "min-h-11 flex-1 text-[16px] uppercase placeholder:normal-case sm:min-h-0")}
        />
        <PendingButton pending={sending || reading} pendingText="Adding…" className={buttonClass("primary", "transition-none")}>
          Add
        </PendingButton>
      </div>
      <p id={line} role={shown.bad ? "alert" : "status"} className={cn("max-w-2xl text-sm", shown.bad ? "text-down-text" : "text-muted-foreground")} data-testid="add-said">
        {shown.text}
        {shown.link ? (
          <>
            {" "}
            <Link href={shown.link.href} className="font-medium text-foreground underline underline-offset-2">
              Open {shown.link.name}
            </Link>
          </>
        ) : null}
      </p>
    </form>
  );
}
