"use client";

// The peers as a list (SPEC-0026 REQ-2613; D-761 point 3): logo, name, one short reason, "weak match" where the evidence is thin; the owner confirms
// the set, removes one, or adds one with the site's search field. Each press is a new row in his name (actions.ts) and wins over every proposal.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ask } from "@/app/components/GenerateNewsletter";
import { TickerLogo } from "@/app/components/Logo";
import PendingButton from "@/app/components/PendingButton";
import SearchField, { type Taken } from "@/app/components/SearchField";
import { buttonClass } from "@/app/portfolio/ui";
import { BAD_TICKER, cleanTicker, sameListing, type CompanySuggestion } from "@/lib/companies/ask";
import { MOST_PEERS } from "@/lib/companies/peer-rules";
import type { PeerList } from "@/lib/companies/peers";
import { cn } from "@/lib/utils";
import { addPeer, confirmPeers, removePeer, type Saved } from "./actions";

const SILENT: Saved = { ok: false, message: "Not saved: the site did not answer. Try again in a minute." };

export default function PeersList({ company, list }: { company: string; list: PeerList }) {
  const [refused, setRefused] = useState<string | null>(null);
  const [pressed, setPressed] = useState<string | null>(null);
  const [saving, start] = useTransition();
  const save = (what: string, action: () => Promise<Saved>) => {
    setPressed(what);
    setRefused(null);
    start(async () => {
      const answer = await action().catch(() => SILENT);
      setRefused(answer.ok ? null : answer.message);
    });
  };
  const open = list.peers.filter(({ his }) => !his);
  const full = list.peers.length - open.length >= MOST_PEERS;

  async function add({ symbol, suggestion }: Taken<CompanySuggestion>): Promise<null | "keep"> {
    const ticker = cleanTicker(suggestion?.symbol ?? symbol);
    const answer: Saved = ticker ? await addPeer(company, ticker).catch(() => SILENT) : { ok: false, message: BAD_TICKER };
    setRefused(answer.ok ? null : answer.message);
    return answer.ok ? null : "keep";
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3 max-sm:px-3">
        <p className="type-body min-w-0 text-ink-2" data-testid="peers-which">
          {list.text}
        </p>
        {open.length ? (
          <PendingButton type="button" pending={saving && pressed === "all"} disabled={saving} pendingText="Saving…" onClick={() => save("all", () => confirmPeers(company, list.peers.map(({ cik }) => cik)))} className={buttonClass("outline")}>
            Confirm all
          </PendingButton>
        ) : null}
      </div>
      <ul aria-label="Peers and why" className="flex flex-col" data-testid="peers-list">
        {list.peers.map((peer) => (
          <li key={peer.cik} data-peer={peer.ticker} className="flex items-start gap-3 border-b py-2 last:border-b-0 max-sm:px-3">
            <TickerLogo ticker={peer.ticker} name={peer.name} size={32} pictured />
            <div className="min-w-0 flex-1">
              <p className="type-body flex flex-wrap items-center gap-x-2">
                {peer.href ? (
                  <Link href={peer.href} className="inline-flex min-h-11 min-w-11 items-center sm:min-h-0 font-semibold text-primary underline underline-offset-2">
                    {peer.name}
                  </Link>
                ) : (
                  <span className="font-semibold">{peer.name}</span>
                )}
                <span className="type-meta text-ink-2">{peer.ticker}</span>
                {peer.weak ? <span className="type-meta rounded-ctl border px-1 text-ink-2" data-weak="">weak match</span> : null}
                {peer.his ? <span className="type-meta rounded-ctl border px-1 text-ink-2" data-his="">your choice</span> : null}
              </p>
              <p className="type-meta text-ink-2">{peer.reason}</p>
              {peer.quote && peer.link ? (
                <p className="type-meta text-ink-2">
                  <q>{peer.quote}</q>{" "}
                  <a href={peer.link} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 min-w-11 items-center sm:min-h-0 text-primary underline underline-offset-2">
                    Annual report
                  </a>
                </p>
              ) : null}
            </div>
            <PendingButton type="button" pending={saving && pressed === peer.cik} disabled={saving} pendingText="Removing…" compact aria-label={`Remove ${peer.name} from the peers`} onClick={() => save(peer.cik, () => removePeer(company, peer.cik))} className={buttonClass("ghost")}>
              Remove
            </PendingButton>
          </li>
        ))}
      </ul>
      <div className="max-sm:px-3">
        {full ? (
          <p className="type-meta text-ink-2 print:hidden">Six peers are the most: remove one to add another.</p>
        ) : (
          <SearchField<CompanySuggestion>
            onAdd={add}
            invalid={refused !== null}
            endpoint="/api/companies/search"
            id="peer-company"
            label="Company to add as a peer"
            listLabel="Companies to add as a peer"
            placeholder="Add a peer: ticker or name"
            same={sameListing}
            pick={(typed) => `No company has the ticker ${typed.toUpperCase()}: choose one of these.`}
            describedBy="peers-said"
            waits
            onType={() => setRefused(null)}
            inputClassName="min-h-11 text-[16px] sm:min-h-0"
            form={{ "aria-label": "Add a peer", "data-testid": "peers-add", noValidate: true }}
            row={(found) => (
              <>
                <TickerLogo ticker={found.site?.ticker ?? found.symbol} name={found.name} pictured={found.site !== null} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{found.name}</span>
                  <span className="block text-xs text-muted-foreground">{[found.symbol, found.exchange].filter(Boolean).join(" · ")}</span>
                </span>
              </>
            )}
            buttons={() => (
              <button type="submit" className={buttonClass("outline")}>
                Add
              </button>
            )}
          />
        )}
        <p id="peers-said" role={refused ? "alert" : "status"} className={cn("type-meta", refused ? "text-down-text" : "sr-only")} data-testid="peers-said">
          {refused ?? ""}
        </p>
      </div>
      {list.compare ? <CompareWith {...list.compare} /> : null}
    </div>
  );
}

/** Opens Compare with this company and its first three peers; those the site has not read are asked for first, for a comparison only. */
function CompareWith({ href, with: names, unread }: NonNullable<PeerList["compare"]>) {
  const router = useRouter();
  const [why, setWhy] = useState<string[]>([]);
  const [sending, setSending] = useState(false);
  const [opening, startOpening] = useTransition();
  const press = async () => {
    setSending(true);
    const refusals: string[] = [];
    // one after another: each is a wish of its own, and the site's server counts them against the day's limit
    for (const ticker of unread) {
      const { body } = await ask<object>("/api/companies/add", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ticker, comparison: true }) });
      if (body.error) refusals.push(body.error);
    }
    setSending(false);
    setWhy([...new Set(refusals)]);
    if (!refusals.length) startOpening(() => router.push(href));
  };
  return (
    <div className="flex flex-col items-start gap-1 max-sm:px-3" data-testid="peers-compare">
      {unread.length ? (
        <PendingButton type="button" onClick={press} pending={sending || opening} pendingText="Opening…" className={buttonClass("outline")}>
          Compare with peers
        </PendingButton>
      ) : (
        <Link href={href} className={buttonClass("outline", "print:hidden")}>
          Compare with peers
        </Link>
      )}
      <p className="type-meta text-ink-2">
        Compare holds four companies: this one and the first {names.length === 1 ? "peer" : `${names.length} peers`}, {names.join(", ")}.
        {unread.length ? ` Not read yet: ${unread.join(", ")}; read for this comparison only, which takes a few minutes.` : ""}
      </p>
      {why.length ? (
        <p role="alert" className="type-meta text-down-text">
          {why.join(" ")}{" "}
          <Link href={href} className="inline-flex min-h-11 min-w-11 items-center sm:min-h-0 underline underline-offset-2">
            Open Compare without them
          </Link>
        </p>
      ) : null}
    </div>
  );
}
