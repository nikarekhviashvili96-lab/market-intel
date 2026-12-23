"use client";

// Choose, create, rename and delete portfolios (SPEC-0005 REQ-505). Deleting asks once more and names what goes with it.
// "Show on Today" (PLAN-0003 T24) flags the open portfolio as the one whose day change the Today page shows.
import { useRouter } from "next/navigation";
import { useActionState, useState } from "react";
import { createPortfolio, deletePortfolio, renamePortfolio, setTodayPortfolio, type ActionState } from "../actions";
import PendingButton from "@/app/components/PendingButton";
import { ActionMessage, buttonClass, inputClass } from "../ui";
import { useBusyStart } from "@/lib/busy";
import { useScriptReady } from "@/lib/script-ready";
import type { Portfolio } from "@/lib/load-portfolio";

type Mode = "idle" | "create" | "rename" | "delete";

export default function PortfolioBar({ portfolios, selected, lotCount }: { portfolios: Portfolio[]; selected: Portfolio | null; lotCount: number }) {
  const router = useRouter();
  const go = useBusyStart(); // the header's mark runs while the chosen portfolio is on its way
  const [mode, setMode] = useState<Mode>(portfolios.length ? "idle" : "create");
  const [created, create, creating] = useActionState<ActionState, FormData>(createPortfolio, null);
  const [renamed, rename, renaming] = useActionState<ActionState, FormData>(async (prev, form) => {
    const r = await renamePortfolio(prev, form);
    if (r?.ok) setMode("idle");
    return r;
  }, null);
  const [flagged, flag, flagging] = useActionState<ActionState, FormData>(setTodayPortfolio, null);
  const ready = useScriptReady();

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end gap-2">
        {selected ? (
          <label className="flex min-w-0 flex-1 flex-col gap-1 text-xs font-medium text-muted-foreground sm:max-w-xs sm:flex-none">
            Portfolio
            <select
              className={inputClass}
              value={selected.id}
              onChange={(e) => {
                const id = e.target.value;
                go(() => router.push(`/portfolio/portfolios?p=${id}`));
              }}
            >
              {portfolios.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <div className="flex gap-2">
          <button type="button" className={buttonClass("outline")} onClick={() => setMode(mode === "create" ? "idle" : "create")}>
            New
          </button>
          {selected ? (
            <>
              <button type="button" className={buttonClass("outline")} onClick={() => setMode(mode === "rename" ? "idle" : "rename")}>
                Rename
              </button>
              <button type="button" className={buttonClass("ghost")} onClick={() => setMode(mode === "delete" ? "idle" : "delete")}>
                Delete
              </button>
            </>
          ) : null}
        </div>
        {selected ? (
          // "Show on Today" (owner, 2026-12-20 — PLAN-0003 T24): flags this portfolio, or clears the flag; at most one
          // portfolio of the account is flagged, so flagging this one takes the flag from the other
          <form action={flag} className="flex flex-col gap-1">
            <input type="hidden" name="id" value={selected.id} />
            <input type="hidden" name="on" value={selected.showOnToday ? "0" : "1"} />
            <button
              type="submit"
              aria-pressed={selected.showOnToday}
              disabled={flagging || !ready}
              data-testid="today-flag"
              title={selected.showOnToday ? "The Today page shows this portfolio's day change. Press to show no portfolio there." : "Show this portfolio's day change on the Today page (one portfolio at a time)."}
              className={`${buttonClass("outline")} aria-pressed:bg-accent aria-pressed:text-accent-on`}
            >
              {selected.showOnToday ? "Shown on Today" : "Show on Today"}
            </button>
            {flagged && !flagged.ok ? <ActionMessage state={flagged} /> : null}
          </form>
        ) : null}
      </div>

      {mode === "create" ? (
        <form action={create} className="flex flex-col gap-2 sm:max-w-md">
          <div className="flex gap-2">
            <label htmlFor="new-portfolio" className="sr-only">
              New portfolio name
            </label>
            <input id="new-portfolio" name="name" placeholder="Name, e.g. Core" maxLength={60} required className={inputClass} />
            <PendingButton pending={creating} pendingText="Creating…" className={buttonClass("primary")}>
              Create
            </PendingButton>
          </div>
          <ActionMessage state={created} />
        </form>
      ) : null}

      {mode === "rename" && selected ? (
        <form action={rename} className="flex flex-col gap-2 sm:max-w-md">
          <input type="hidden" name="id" value={selected.id} />
          <div className="flex gap-2">
            <label htmlFor="rename-portfolio" className="sr-only">
              New name
            </label>
            <input id="rename-portfolio" name="name" defaultValue={selected.name} maxLength={60} required className={inputClass} />
            <PendingButton pending={renaming} pendingText="Saving…" className={buttonClass("primary")}>
              Save
            </PendingButton>
          </div>
          <ActionMessage state={renamed} />
        </form>
      ) : null}

      {mode === "delete" && selected ? (
        <form action={deletePortfolio} role="alertdialog" aria-label="Delete portfolio" className="flex flex-col gap-3 rounded-panel border border-[var(--down)]/40 bg-card p-4 text-sm sm:max-w-md">
          <input type="hidden" name="id" value={selected.id} />
          <p>
            Delete <strong>{selected.name}</strong> and its {lotCount} {lotCount === 1 ? "lot" : "lots"}? This cannot be undone.
          </p>
          <div className="flex gap-2">
            <PendingButton pendingText="Deleting…" className={buttonClass("danger")}>
              Delete portfolio
            </PendingButton>
            <button type="button" className={buttonClass("outline")} onClick={() => setMode("idle")}>
              Cancel
            </button>
          </div>
        </form>
      ) : null}
    </div>
  );
}
