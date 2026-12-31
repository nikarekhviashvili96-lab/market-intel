"use client";

// "Save my case" and "My valuations" of the lab (SPEC-0027 REQ-2729; D-772 point 2): the form with the name, the list of the saved names,
// newest first, those put away behind one press, and above an opened case what has changed since it was saved. A saved case holds inputs
// only: every value on the page is calculated anew. Names are the owner's own words and are shown as text alone.
import { useId, useState, useTransition } from "react";
import { CARD } from "@/app/components/CardBlock";
import PendingButton from "@/app/components/PendingButton";
import { buttonClass, Field, inputClass } from "@/app/portfolio/ui";
import { changesSince, LONGEST_NAME, methodsNotUsed, notUsed, SAVED_WORDS, type Basis, type Named, type Saved, type SavedCase } from "@/lib/companies/saved-valuations";
import { METHOD_WORDS, type Method } from "@/lib/companies/lab-words";
import { cn } from "@/lib/utils";
import { putAway, saveCase } from "../saved-actions";

const NO_ANSWER = { ok: false as const, message: "Not saved: the site did not answer. Try again in a minute." };

/** The name of the case, and "Save". `inputs`: what the page stands on now; null: a change is being calculated. */
export function SaveCase({ company, name, inputs, methods, onSaved, onCancel }: { company: string; name: string; inputs: string | null; methods: Method[]; onSaved: (id: string, saved: Saved) => void; onCancel: () => void }) {
  const [text, setText] = useState(name);
  const [refused, setRefused] = useState<string | null>(null);
  const [saving, start] = useTransition();
  const about = useId();
  return (
    <form
      className={cn(CARD, "flex flex-col gap-3")}
      aria-label={SAVED_WORDS.save}
      onSubmit={(event) => {
        event.preventDefault();
        if (inputs === null) return;
        setRefused(null);
        start(async () => {
          const answer = await saveCase(company, text, inputs, methods).catch(() => NO_ANSWER);
          if (answer.ok) onSaved(answer.id, answer.saved);
          else setRefused(answer.message);
        });
      }}
      data-testid="lab-save"
    >
      <h2 className="type-card-title">{SAVED_WORDS.save}</h2>
      <Field label="Name" className="max-w-[420px]">
        <input value={text} onChange={(event) => setText(event.target.value)} required maxLength={LONGEST_NAME} autoComplete="off" aria-describedby={about} className={cn(inputClass, "min-h-11 sm:min-h-0")} />
      </Field>
      <p id={about} className="type-meta text-ink-2">
        Keeps your inputs with today&rsquo;s price, not the values. A name used before gets a new version; the earlier ones stay.
      </p>
      {refused ? (
        <p role="alert" className="type-body text-down-text">
          {refused}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <PendingButton pending={saving} pendingText={"Saving\u2026"} disabled={inputs === null} className={buttonClass()}>
          Save
        </PendingButton>
        <button type="button" onClick={onCancel} className={buttonClass("ghost")}>
          Cancel
        </button>
      </div>
    </form>
  );
}

type List = { company: string; saved: Saved; onOpen: (one: SavedCase) => void; onMoved: (saved: Saved) => void };
export function MyValuations({ company, saved, onOpen, onMoved }: List) {
  const [refused, setRefused] = useState<string | null>(null);
  const [moving, start] = useTransition();
  if (saved.is !== "ready")
    return (
      <p role="status" className="type-body text-ink-2" data-testid="lab-saved-none">
        {saved.is === "not yet" ? SAVED_WORDS.notYet : SAVED_WORDS.failed}
      </p>
    );
  const { listed, away, now } = saved;
  const move = (id: string, hide: boolean) => {
    setRefused(null);
    start(async () => {
      const answer = await putAway(company, id, hide).catch(() => NO_ANSWER);
      if (answer.ok) onMoved(answer.saved);
      else setRefused(answer.message);
    });
  };
  const row = (one: Named, hide: boolean) => <Row key={one.name} one={one} now={now} onOpen={onOpen} moving={moving} moveText={hide ? "Put away" : "Bring back"} onMove={() => move(one.newest.id, hide)} />;
  return (
    <section className={CARD} aria-label={SAVED_WORDS.mine} data-testid="lab-mine">
      <h2 className="type-card-title">{SAVED_WORDS.mine}</h2>
      {refused ? (
        <p role="alert" className="type-body mt-2 text-down-text">
          {refused}
        </p>
      ) : null}
      {listed.length ? <ul className="mt-2">{listed.map((one) => row(one, true))}</ul> : <p className="type-body mt-2 text-ink-2">{SAVED_WORDS.none}</p>}
      {away.length ? (
        <details className="border-t" data-testid="lab-away">
          <summary className="type-body flex min-h-11 cursor-pointer items-center font-semibold">Put away ({away.length})</summary>
          <ul>{away.map((one) => row(one, false))}</ul>
        </details>
      ) : null}
    </section>
  );
}

type RowProps = { one: Named; now: Basis | null; onOpen: (one: SavedCase) => void; moving: boolean; moveText: string; onMove: () => void };
function Row({ one: { name, newest, earlier }, now, onOpen, moving, moveText, onMove }: RowProps) {
  return (
    <li className="border-t py-2.5" data-saved={name}>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
        <Said one={newest} title={name} now={now} />
        <div className="flex gap-2">
          <button type="button" onClick={() => onOpen(newest)} aria-label={`Open ${name}`} className={buttonClass("outline")}>
            Open
          </button>
          <button type="button" onClick={onMove} disabled={moving} aria-label={`${moveText} ${name}`} className={buttonClass("ghost")}>
            {moveText}
          </button>
        </div>
      </div>
      {earlier.length ? (
        <details>
          <summary className="type-meta flex min-h-11 cursor-pointer items-center text-ink-2">Earlier versions ({earlier.length})</summary>
          <ul>
            {earlier.map((version) => (
              <li key={version.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t py-2">
                <Said one={version} now={null} />
                <button type="button" onClick={() => onOpen(version)} aria-label={`Open ${name} of ${version.day}`} className={buttonClass("outline")}>
                  Open
                </button>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </li>
  );
}

function Said({ one, title, now }: { one: SavedCase; title?: string; now: Basis | null }) {
  return (
    <div className="type-body min-w-0 flex-1 basis-60">
      {title ? <p className="break-words font-semibold">{title}</p> : null}
      <p className="text-ink-2">
        {SAVED_WORDS.valued(one)}.{title ? ` ${SAVED_WORDS.now(now)}.` : ""}
      </p>
      <p className="type-meta text-ink-2">{one.methods.map((method) => METHOD_WORDS[method].name).join(", ")}</p>
    </div>
  );
}

/** Above the values of an opened case: whose they are, what has changed since, and what of it is not used. `moved`: he has changed an input since.
 *  `confirmed`: the owner's choice of peers stands. `methods`: those on the page. */
export function Opened({ one, now, moved, confirmed, methods }: { one: SavedCase | null; now: Basis | null; moved: boolean; confirmed: boolean; methods: Method[] }) {
  if (!one)
    return (
      <p className="type-body text-ink-2" data-testid="lab-opened">
        {SAVED_WORDS.gone}
      </p>
    );
  const { basis } = one;
  const method = methodsNotUsed(one, confirmed, methods);
  return (
    <div className={cn(CARD, "type-body flex flex-col gap-1")} data-testid="lab-opened">
      <p className="break-words font-semibold">{one.name}</p>
      <p>{now ? SAVED_WORDS.since(one.day, changesSince(basis, now)) : SAVED_WORDS.unknown}</p>
      {[...(method ? [method] : []), ...notUsed(one.inputs)].map((said) => (
        <p key={said} className="text-down-text">
          {said}
        </p>
      ))}
      {moved ? <p className="text-ink-2">{SAVED_WORDS.moved}</p> : null}
      {now?.site_version && basis.site_version && now.site_version !== basis.site_version ? <p className="type-meta text-ink-2">{SAVED_WORDS.versions(basis.site_version, now.site_version)}</p> : null}
    </div>
  );
}
