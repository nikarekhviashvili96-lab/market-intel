"use client";

// The calculation behind the valuation block and the valuation lab (SPEC-0027 REQ-2703, REQ-2712; D-772): one question when it starts and one
// after each change, what is accepted, what is refused with its reason, and the address. It stores nothing and makes no figure.
import { useCallback, useEffect, useRef, useState } from "react";
import type { Case, Field, Line, Mine, Valuation } from "@/lib/companies/valuation";
import { asShown, causeOf, changesOf, inAddress, nothingMine, readAddress, sameField, sameMine, stillOlder, withAll, withoutDirect, writeAddress, type Change, type OlderGrowth } from "@/lib/companies/valuation-address";
import { FIELD_NAMES, SAY } from "@/lib/companies/valuation-words";

/** Asks for one calculation: the block's own question, or the lab's with its views. It never throws. */
export type Ask<V extends Valuation> = (company: string, mine: Mine, stop: AbortSignal) => Promise<{ ok: true; valuation: V } | { ok: false; why: string }>;

/** The refusals that say "no" to a value, not those that state a fact of the company: what is missing, or a split after its balance sheet. */
const hard = ({ refusals }: Valuation): Line[] => refusals.filter(({ sentence }) => !/ is missing$|^the number of shares changed by a factor of /.test(sentence));
/** A change not accepted yet; `address`: it came with the address, not from a slider. */
type Pending = Change & { address?: true };
export type Refused = { change: Pending; sentences: string[]; /** Other changes made with it are used. */ rest: boolean };
type State<V> = {
  phase: "asking" | "ready" | "failed";
  why: string;
  /** The values asked for last, or the accepted ones. */
  mine: Mine;
  /** The last accepted answer; the first state of a page has none. */
  shown: V | null;
  refused: Refused[];
  /** His growth from an address made before the path of growth, as long as it stands; the page says so once (§4m). */
  older: OlderGrowth;
};

function write(mine: Mine, which: Case, older: OlderGrowth) {
  const { pathname, search, hash } = window.location;
  const next = writeAddress(search, mine, which, older);
  if (next !== search) window.history.replaceState(null, "", pathname + next + hash);
}

/** `askFor` stays the same function for as long as the page stands. */
export function useValuation<V extends Valuation>(company: string, askFor: Ask<V>) {
  const [state, setState] = useState<State<V>>({ phase: "asking", why: "", mine: {}, shown: null, refused: [], older: {} });
  const [which, setWhich] = useState<Case>("base");
  const [wrong, setWrong] = useState<string[]>([]);
  const [cleared, setCleared] = useState(0);
  /** `accepted`: the values the address holds and the last shown answer is of. `pending`: what was changed since and is not judged yet; a
   *  failure keeps both, so that "Try again" asks for the same. */
  const last = useRef<{ stop: AbortController | null; here: boolean; accepted: Mine; pending: Pending[]; shown: V | null; which: Case; older: OlderGrowth }>({ stop: null, here: true, accepted: {}, pending: [], shown: null, which: "base", older: {} });

  const ask = useCallback(async () => {
    const now = last.current;
    if (!now.here) return; // the page was left
    now.stop?.abort();
    const stop = (now.stop = new AbortController());
    const { accepted } = now;
    const settle = (mine: Mine, shown: V, refused: Refused[] = []) => {
      const older = stillOlder(now.older, mine);
      Object.assign(now, { accepted: mine, pending: [], shown, older });
      write(mine, now.which, older);
      setState({ phase: "ready", why: "", mine, shown, refused, older });
    };
    const real = (all: Pending[]) => all.filter((one) => !sameMine(withAll(accepted, [one]), accepted)); // the mark of the cost in use is a difference too
    let changes = real(now.pending);
    let target = withAll(accepted, changes);
    /** The cost set directly is the parts' own cost as shown (valuation-address `asShown`): it is taken away, as when the owner clears it.
     *  `pending` keeps what he set until an answer is accepted, so that "Try again" asks the same. */
    const plain = () => {
      changes = real([...changes.filter((one) => one.field !== "wacc_direct"), { field: "wacc_direct", which: now.which, value: null }]);
      target = withAll(accepted, changes);
    };
    // the answer shown says what the parts give only if nothing but the cost set directly differs from it; otherwise the answer asked for
    // below decides: a cost typed while a part is still on its way is never held against the cost of the old parts
    if (now.shown && sameMine(withoutDirect(target), withoutDirect(accepted)) && asShown(target.shared?.wacc_direct, now.shown.cost.parts?.text)) {
      plain();
      // nothing of his own is left: the answer shown is the answer, and there is nothing to ask
      if (!changes.length) return settle(accepted, now.shown);
    }
    setState((s) => ({ ...s, phase: "asking", mine: target, refused: [] }));
    /** null: a newer change took over, or it failed and the page says so with no number left on it. */
    const one = async (values: Mine): Promise<V | null> => {
      const answer = await askFor(company, values, stop.signal);
      if (stop.signal.aborted) return null;
      if (answer.ok) return answer.valuation;
      now.shown = null;
      setState((s) => ({ ...s, phase: "failed", why: answer.why, shown: null }));
      return null;
    };
    /** The answer for these values and the values it is of: without the cost set directly where the answer says that it is the parts' own
     *  cost as shown. That is one more question and never a third: what is asked then holds no cost set directly. */
    const own = async (values: Mine): Promise<[Mine, V] | null> => {
      const first = await one(values);
      if (!first || !asShown(values.shared?.wacc_direct, first.cost.parts?.text)) return first && [values, first];
      const second = await one(withoutDirect(values));
      return second && [withoutDirect(values), second];
    };
    let got = await one(target);
    if (!got) return;
    if (asShown(target.shared?.wacc_direct, got.cost.parts?.text)) {
      // never shown: the value of the cost set directly is not the value of the same cost from its parts
      plain();
      const mine = target;
      setState((s) => ({ ...s, mine }));
      got = await one(target);
      if (!got) return;
    }
    // the company's own suggestions are never refused, and neither is what was accepted before
    if (nothingMine(target) || !changes.length || !hard(got).length) return settle(target, got);
    const before = now.shown ?? (await one(accepted));
    if (!before) return;
    // held against what stood before, by the sentence alone: the engine may say one matter of all three cases, or of each
    const known = new Set(hard(before).map((one) => one.sentence));
    const fresh = (one: Valuation) => hard(one).filter(({ sentence }) => !known.has(sentence));
    const said = fresh(got);
    if (!said.length) return settle(target, got);
    const refuse = (out: Pending[], by: Line[], of: Mine, rest: boolean): Refused[] =>
      out.map((change) => {
        const its = by.filter((one) => causeOf(one, changes, of) === change);
        return { change, sentences: [...new Set((its.length ? its : by).map((one) => one.sentence))], rest };
      });
    // one more question, so that a valid change is kept: without those the refusals speak of, or else without the newest
    const named = changes.filter((change) => said.some((one) => causeOf(one, changes, target) === change));
    const out = named.length ? named : changes.slice(-1);
    const kept = changes.filter((change) => !out.includes(change));
    if (kept.length) {
      const its = await own(withAll(accepted, kept));
      if (!its) return;
      const [mine, second] = its;
      const again = fresh(second);
      if (nothingMine(mine) || !again.length) return settle(mine, second, refuse(out, said, target, true));
      // and the other half by itself, before all of them are dropped
      const alone = await own(withAll(accepted, out));
      if (!alone) return;
      const [other, third] = alone;
      if (nothingMine(other) || !fresh(third).length) return settle(other, third, refuse(kept, again, mine, true));
      return settle(accepted, before, [...refuse(kept, again, mine, false), ...refuse(out, said, target, false)]);
    }
    settle(accepted, before, refuse(changes, said, target, false));
  }, [company, askFor]);

  useEffect(() => {
    const now = last.current;
    const from = readAddress(window.location.search);
    Object.assign(now, { here: true, which: from.which, older: from.older, accepted: {}, pending: changesOf(from.mine).map((one) => ({ ...one, address: true })) });
    // the address is the browser's own: it is known only once the page stands there
    setWhich(from.which); // eslint-disable-line react-hooks/set-state-in-effect
    setWrong(from.wrong);
    void ask();
    return () => {
      now.here = false;
      now.stop?.abort();
    };
  }, [ask]);

  const change = (...asked: Change[]) => {
    const now = last.current;
    now.pending = [...now.pending.filter((one) => !asked.some((newer) => sameField(one, newer))), ...asked];
    setWrong([]);
    void ask();
  };
  return {
    ...state,
    which,
    wrong,
    cleared,
    choose: (of: Case) => {
      last.current.which = of;
      setWhich(of);
      write(last.current.accepted, of, last.current.older);
    },
    change,
    returnAll: () => {
      setCleared((n) => n + 1);
      change(...changesOf(withAll(last.current.accepted, last.current.pending)).map((one) => ({ ...one, value: null })));
    },
    again: () => void ask(),
    /** False once a failure has taken the values, and the sliders with them, off the page. */
    stands: () => last.current.shown !== null,
  };
}

/** A refused change at its slider or field, or above the sliders when that is not on the screen. */
export function refusedLine({ change: { field, value }, sentences, rest }: Refused): string {
  const { name, unit } = FIELD_NAMES[field];
  return [value === null ? SAY.notBack(name) : SAY.refused(name, value.replace("-", "\u2212"), /^\w/.test(unit) ? ` ${unit}` : unit), ...sentences, rest ? SAY.restKept : SAY.kept].join(" ");
}

export const refusedAt = (refused: Refused[], field: Field, which: Case): string | null => {
  const here = refused.find(({ change }) => !change.address && sameField(change, { field, which }));
  return here ? refusedLine(here) : null;
};

/** What of the address was refused, in words, one entry each. */
export const fromAddress = (refused: Refused[]): string[] =>
  refused.filter((one) => one.change.address).map(({ change, sentences }) => `${inAddress(change)}: ${sentences.join(" ").replace(/\.$/, "")}`);
