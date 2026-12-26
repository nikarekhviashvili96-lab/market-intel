"use client";

// Choose, create, rename and delete watchlists (SPEC-0006 REQ-604) — the portfolio picker's pattern. The choice lives in
// the address (?list=<id>); General is never deleted, so it has no Delete button.
import { useRouter } from "next/navigation";
import { useActionState, useState } from "react";
import { createWatchlist, deleteWatchlist, renameWatchlist, type ActionState } from "./actions";
import PendingButton from "@/app/components/PendingButton";
import { ActionMessage, buttonClass, inputClass } from "./ui";
import { useBusyStart } from "@/lib/busy";
import type { WatchList } from "@/lib/load-portfolio";

type Mode = "idle" | "create" | "rename" | "delete";

export default function WatchlistBar({ lists, selected, count }: { lists: WatchList[]; selected: WatchList; count: number }) {
  const router = useRouter();
  const go = useBusyStart(); // the header's mark runs while the chosen list is on its way
  const [mode, setMode] = useState<Mode>("idle");
  const [created, create, creating] = useActionState<ActionState, FormData>(createWatchlist, null);
  const [renamed, rename, renaming] = useActionState<ActionState, FormData>(async (prev, form) => {
    const r = await renameWatchlist(prev, form);
    if (r?.ok) setMode("idle");
    return r;
  }, null);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex min-w-0 flex-1 flex-col gap-1 text-xs font-medium text-muted-foreground sm:max-w-xs sm:flex-none">
          List
          <select className={inputClass} value={selected.id} onChange={(e) => { const id = e.target.value; go(() => router.push(`/portfolio?list=${id}`)); }}>
            {lists.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        </label>
        <div className="flex gap-2">
          <button type="button" className={buttonClass("outline")} onClick={() => setMode(mode === "create" ? "idle" : "create")}>
            New
          </button>
          <button type="button" className={buttonClass("outline")} onClick={() => setMode(mode === "rename" ? "idle" : "rename")}>
            Rename
          </button>
          {selected.isDefault ? null : (
            <button type="button" className={buttonClass("ghost")} onClick={() => setMode(mode === "delete" ? "idle" : "delete")}>
              Delete
            </button>
          )}
        </div>
      </div>

      {mode === "create" ? (
        <form action={create} className="flex flex-col gap-2 sm:max-w-md">
          <div className="flex gap-2">
            <label htmlFor="new-list" className="sr-only">
              New list name
            </label>
            <input id="new-list" name="name" placeholder="Name, e.g. MAG7" maxLength={60} required className={inputClass} />
            <PendingButton pending={creating} pendingText="Creating…" className={buttonClass("primary")}>
              Create
            </PendingButton>
          </div>
          <ActionMessage state={created} />
        </form>
      ) : null}

      {mode === "rename" ? (
        <form action={rename} className="flex flex-col gap-2 sm:max-w-md">
          <input type="hidden" name="id" value={selected.id} />
          <div className="flex gap-2">
            <label htmlFor="rename-list" className="sr-only">
              New name
            </label>
            <input id="rename-list" name="name" defaultValue={selected.name} maxLength={60} required className={inputClass} />
            <PendingButton pending={renaming} pendingText="Saving…" className={buttonClass("primary")}>
              Save
            </PendingButton>
          </div>
          <ActionMessage state={renamed} />
        </form>
      ) : null}

      {mode === "delete" && !selected.isDefault ? (
        <form action={deleteWatchlist} role="alertdialog" aria-label="Delete list" className="flex flex-col gap-3 rounded-panel border border-[var(--down)]/40 bg-card p-[var(--card-pad)] text-sm sm:max-w-md sm:p-[var(--card-pad-wide)]">
          <input type="hidden" name="id" value={selected.id} />
          <p>
            Delete the list <strong>{selected.name}</strong> and its {count} {count === 1 ? "ticker" : "tickers"}? The tickers stay
            in your other lists.
          </p>
          <div className="flex gap-2">
            <PendingButton pendingText="Deleting…" className={buttonClass("danger")}>
              Delete list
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
