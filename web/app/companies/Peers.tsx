// Peers on a company's page (SPEC-0026 REQ-2613; PLAN-0017 T7): where the set comes from, the table, what is missing for a set of four,
// and the owner's own choice beside the heading.
import Link from "next/link";
import { SectionCard } from "@/app/components/SectionCard";
import { buttonClass } from "@/app/portfolio/ui";
import { MOST_PEERS } from "@/lib/companies/peer-rules";
import type { Peers } from "@/lib/companies/peers";
import PeersChoice from "./PeersChoice";
import PeersList from "./PeersList";
import PeersTable from "./PeersTable";

export default function PeersBlock({ peers, abroad = false }: { peers: Peers | null; /** It reports in another currency than the US dollar. */ abroad?: boolean }) {
  if (!peers) {
    return (
      <SectionCard label="Peers" title="Peers">
        <p className="type-body text-ink-2 max-sm:px-3" data-testid="peers">
          {abroad ? "Peers are shown for US companies only so far: amounts in other currencies are not set beside each other yet." : "The peers cannot be shown now: they could not be read."}
        </p>
      </SectionCard>
    );
  }
  const { columns, chosen, none, missing, failed, period, compare, options, list } = peers;
  const any = columns.length > 1;
  const now = columns.slice(1).map(({ id }) => id);
  return (
    <SectionCard label="Peers" title="Peers">
      <div className="flex flex-col gap-3" data-testid="peers">
        {list ? <PeersList company={peers.company} list={list} /> : (
        <div className="flex items-center justify-between gap-3 max-sm:px-3">
          <p className="type-body min-w-0 text-ink-2" data-testid="peers-which">
            {any ? (chosen ? "Your choice." : "Proposed: the same industry, nearest in revenue.") : none}
            {any && missing ? ` ${missing} more needed for a set of four.` : ""}
          </p>
          {options.length ? <PeersChoice company={peers.company} now={now} chosen={chosen} most={MOST_PEERS} options={options} /> : null}
        </div>
        )}
        {list && any ? <p className="type-meta text-ink-2 max-sm:px-3">The figures of those the site has read:</p> : null}
        {any ? <PeersTable columns={columns} rows={peers.rows} named={period === null} /> : null}
        {any ? (
          <p className="type-meta text-ink-3 max-sm:px-3" data-testid="peers-period">
            {period ? `${period}, for all of them.` : "Each company’s latest fiscal year; they do not end on the same day."}
          </p>
        ) : null}
        {failed.length ? (
          <p className="type-meta text-ink-2 max-sm:px-3" data-testid="peers-failed">
            An audit check failed behind these figures, so they are never marked as best. {failed.join("; ")}.
          </p>
        ) : null}
        {compare && !list ? (
          <Link href={compare} className={buttonClass("outline", "self-start max-sm:mx-3 print:hidden")}>
            Compare with peers
          </Link>
        ) : null}
      </div>
    </SectionCard>
  );
}
