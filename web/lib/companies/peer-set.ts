// The peers of a company as the page shows them (SPEC-0026 REQ-2613; D-761 point 3): the newest proposal of the job
// (ingest/companies/peers.py) with the owner's own words laid over it. His word on a peer always wins: what he removed never comes back with a
// later proposal, what he confirmed or added stays. Nothing is stored here and no figure is calculated.
import { FEWEST_PEERS, MOST_PEERS } from "./peer-rules";

/** A row of companies.peer_proposals_current. */
export type Proposed = { place: number; peer_cik: string; ticker: string; name: string; evidence: string; weak: boolean; reason: string; quote: string | null; link: string | null };
/** A row of companies.peer_choices_current: his newest word on one peer. */
export type PeerWord = { peer_cik: string; choice: "confirmed" | "added" | "removed"; created_at: string };
export type SetPeer = { cik: string; /** He confirmed or added it. */ his: boolean; /** What the job found for it; null: he chose it himself, and nothing was found. */ proposed: Proposed | null };
export type PeerSet = { peers: SetPeer[]; /** He confirmed the set: no later proposal joins it. */ confirmed: boolean };

/** `once`: he has confirmed a set of this company at some time, whatever he said of its peers later. `before`: his set from the time when only companies of the site could be chosen (companies.peers), in his order; it counts as confirmed.
 *  His own stand first, in the order he chose them. Until he has confirmed a set, proposals fill it up: good ones to six, weak ones only as
 *  far as four; so one that he removes makes room for the next. */
export function peerSet(proposals: readonly Proposed[], words: readonly PeerWord[], before: readonly string[] = [], once = false): PeerSet {
  const said = new Map(words.map((word) => [word.peer_cik, word]));
  const of = new Map(proposals.map((one) => [one.peer_cik, one]));
  const place = (cik: string): number => of.get(cik)?.place ?? Infinity;
  const old = before.filter((cik) => !said.has(cik));
  const chosen = words.filter(({ choice }) => choice !== "removed").sort((a, b) => a.created_at.localeCompare(b.created_at) || (place(a.peer_cik) === place(b.peer_cik) ? 0 : place(a.peer_cik) - place(b.peer_cik)));
  const his = [...old, ...chosen.map((word) => word.peer_cik)].slice(0, MOST_PEERS);
  const confirmed = once || before.length > 0 || chosen.some(({ choice }) => choice === "confirmed");
  const taken = [...his];
  if (!confirmed) {
    const open = [...proposals].sort((a, b) => a.place - b.place).filter(({ peer_cik }) => !said.has(peer_cik));
    for (const one of [...open.filter(({ weak }) => !weak), ...open.filter(({ weak }) => weak)]) if (taken.length < (one.weak ? FEWEST_PEERS : MOST_PEERS)) taken.push(one.peer_cik);
  }
  return { peers: taken.map((cik) => ({ cik, his: his.includes(cik), proposed: of.get(cik) ?? null })), confirmed };
}
