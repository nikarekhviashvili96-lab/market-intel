"use client";

// The valuation lab (D-772 to D-774), in the form the owner accepted on 2026-12-31: "Generate valuation" with the methods and the depth, the
// strip that stays on top, the rail of today's Assumptions, and the views as tabs. Nothing is asked before Generate; then one question for
// each change (../useValuation). It calculates and rounds nothing: every figure is the engine's text. It stores only what "Save my case"
// asks for, the owner's inputs (./Saved).
import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { CARD } from "@/app/components/CardBlock";
import SavePdfButton from "@/app/components/issues/SavePdfButton";
import { TickerLogo } from "@/app/components/Logo";
import { buttonClass } from "@/app/portfolio/ui";
import { askLab, type LabValuation } from "@/lib/companies/lab-ask";
import { isDrawn } from "@/lib/companies/lab-picture";
import { isMultiple, LAB, METHOD_WORDS, methodOf, notHanded, type Method, type Tab } from "@/lib/companies/lab-words";
import type { Bar, Case, Num } from "@/lib/companies/valuation";
import { caseIn, inputsOf, openedAddress, SAVED, SAVED_WORDS, savedId, usable, type Saved, type SavedCase } from "@/lib/companies/saved-valuations";
import { readAddress, sameMine } from "@/lib/companies/valuation-address";
import { missingLines, SAY, whole } from "@/lib/companies/valuation-words";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { savedNow } from "../saved-actions";
import { fromAddress, useValuation } from "../useValuation";
import Dcf from "./Dcf";
import Field from "./Field";
import Forecast from "./Forecast";
import Generate from "./Generate";
import MoneyFlow from "./MoneyFlow";
import Paper from "./Paper";
import Rail from "./Rail";
import { MyValuations, Opened, SaveCase } from "./Saved";
import Scenarios from "./Scenarios";
import Sensitivity from "./Sensitivity";
import Strip from "./Strip";
import Summary from "./Summary";
import Tabs from "./Tabs";
import Wacc from "./Wacc";
import { WorkingFrame } from "./Working";

type Company = { company: string; name: string; ticker: string | null; bank: boolean; /** The owner has confirmed peers of it. */ confirmed: boolean; /** The version of the site's code; null: not known. */ version: string | null; /** His saved cases of it. */ saved: Saved };
type Chosen = { methods: Method[]; /** The day it was made. */ day: string; /** One more after each "Generate". */ run: number };
/** Whether figures stand that can be printed: none, those from before a change that is being calculated, or those of now. */
type Stands = "none" | "old" | "now";

export default function Lab({ company, name, ticker, bank, confirmed, version, saved: stored }: Company) {
  const [chosen, setChosen] = useState<Chosen | null>(null);
  const [choosing, setChoosing] = useState(true);
  const [stands, setStands] = useState<Stands>("none");
  const top = useRef<HTMLHeadingElement | null>(null);
  /** The list as the page brought it, then as each saving leaves it. */
  const [saved, setSaved] = useState(stored);
  /** What the page stands on now, as the address carries it; null while there is nothing to save. */
  const [inputs, setInputs] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [list, setList] = useState(false);
  /** The saved case on the page, by its id in the address. */
  const [opened, setOpened] = useState<string | null>(null);
  const onStands = useCallback((now: Stands, held: string | null) => {
    setStands(now);
    setInputs(held);
  }, []);
  const generate = (methods: Method[]) => {
    setOpened(savedId(window.location.search));
    setChosen({ methods, day: today(), run: (chosen?.run ?? 0) + 1 });
    setChoosing(false);
    setSaving(false);
    top.current?.focus({ preventScroll: true });
  };
  const open = (one: SavedCase) => {
    const { pathname, search, hash } = window.location;
    window.history.replaceState(null, "", pathname + openedAddress(search, one) + hash);
    // the peers may not be confirmed any more: that method is then grey, as in "Generate valuation", and the opened case says so
    const fitting = usable(one.methods, confirmed);
    setList(false);
    generate(fitting.length ? fitting : ["dcf"]);
    window.scrollTo({ top: 0 });
    // the page may have been open for a day: what has changed is held against today
    void savedNow(company).then((now) => now.is === "ready" && setSaved(now), () => undefined);
  };
  const kept = (id: string, now: Saved) => {
    const { pathname, search, hash } = window.location;
    const params = new URLSearchParams(search);
    params.set(SAVED, id);
    window.history.replaceState(null, "", `${pathname}?${params}${hash}`);
    if (now.is === "ready") setSaved(now);
    setOpened(id);
    setSaving(false);
  };
  return (
    <>
      <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="flex min-w-0 items-center gap-3">
          {ticker ? <TickerLogo ticker={ticker} name={name} size={40} /> : null}
          <h1 ref={top} tabIndex={-1} className="type-page-title min-w-0 break-words outline-none max-sm:text-[22px]">
            {name}, valuation
          </h1>
          <span className="type-meta text-ink-2 max-sm:hidden">{[ticker, "dollars a share"].filter(Boolean).join(" \u00b7 ")}</span>
        </div>
        {chosen && !choosing ? (
          <div className="flex flex-wrap items-center gap-2">
            {/* while a change is calculated it keeps its place, out of reach: the figures on the screen are from before it */}
            {stands === "none" ? null : (
              <span className={cn("inline-flex", stands === "old" && "invisible")}>
                <SavePdfButton />
              </span>
            )}
            {saved.is === "ready" ? (
              <>
                {stands === "none" ? null : (
                  <button type="button" onClick={() => setSaving(!saving)} aria-expanded={saving} className={buttonClass("outline", stands === "old" ? "invisible" : undefined)}>
                    {SAVED_WORDS.save}
                  </button>
                )}
                <button type="button" onClick={() => setList(!list)} aria-expanded={list} className={buttonClass("outline")}>
                  {SAVED_WORDS.mine}
                </button>
              </>
            ) : null}
            <button type="button" onClick={() => setChoosing(true)} className={buttonClass("primary")} data-testid="lab-generate-again">
              {LAB.generate}
            </button>
          </div>
        ) : null}
      </header>
      {choosing ? (
        <Generate
          name={name}
          bank={bank}
          confirmed={confirmed}
          before={chosen?.methods ?? null}
          onCancel={chosen ? () => setChoosing(false) : null}
          onGenerate={generate}
        />
      ) : chosen ? (
        <p className="type-body -mt-1 flex flex-wrap items-center gap-x-5 gap-y-1 text-ink-2" data-testid="lab-chosen">
          <span>
            Methods: <span className="font-semibold text-foreground">{chosen.methods.map((one) => METHOD_WORDS[one].name).join(", ")}</span>
          </span>
          <span>
            {LAB.depth}: <span className="font-semibold text-foreground">{LAB.calculation.name}</span>
          </span>
          <span>
            Made on <span className="font-semibold text-foreground">{chosen.day}</span>
          </span>
          <button type="button" onClick={() => setChoosing(true)} className="inline-flex min-h-11 min-w-11 items-center font-semibold text-primary underline underline-offset-2 sm:min-h-6">
            Change
          </button>
        </p>
      ) : null}
      {saving && chosen && !choosing && stands !== "none" ? <SaveCase company={company} name={caseIn(saved, opened)?.name ?? ""} inputs={inputs} methods={chosen.methods} onSaved={kept} onCancel={() => setSaving(false)} /> : null}
      {choosing || list || saved.is !== "ready" ? <MyValuations company={company} saved={saved} onOpen={open} onMoved={(now) => now.is === "ready" && setSaved(now)} /> : null}
      {chosen ? <Generated key={chosen.run} company={company} methods={chosen.methods} sheet={{ name, ticker, day: chosen.day, version }} saved={saved} opened={opened} confirmed={confirmed} onStands={onStands} /> : null}
    </>
  );
}

/** The reader's own day: after midnight in Tbilisi the UTC day is still the one before. */
function today(): string {
  const now = new Date();
  return formatDate([now.getFullYear(), now.getMonth() + 1, now.getDate()].map((part) => String(part).padStart(2, "0")).join("-"));
}

/** What the printed document says of itself. */
type Sheet = { name: string; ticker: string | null; day: string; version: string | null };

function Generated({ company, methods, sheet, saved, opened, confirmed, onStands }: { company: string; methods: Method[]; sheet: Sheet; saved: Saved; opened: string | null; confirmed: boolean; onStands: (stands: Stands, inputs: string | null) => void }) {
  const v = useValuation(company, askLab);
  const [tab, setTab] = useState<Tab>("summary");
  const { shown, phase, which } = v;
  const old = phase === "asking";
  const notUsed = fromAddress(v.refused);
  const views = shown?.lab?.views;
  const field = views?.football_field ?? [];
  const multiples = field.filter(isMultiple);
  // a method he did not choose is not shown; one that has no figures stands grey with its reason, chosen or not
  const bars = field.filter((bar) => {
    const method = methodOf(bar);
    return method === null || methods.includes(method) || (method === "peers" && !isDrawn(bar));
  });
  const implied = methods.includes("implied");
  const box = useRef<HTMLDivElement | null>(null);
  const [paper, setPaper] = useState<{ of: LabValuation; which: Case; year: string | null } | null>(null);
  const stands: Stands = !shown?.cases || !views ? "none" : phase === "ready" ? "now" : "old";
  const held = stands === "now" ? inputsOf(v.mine, which) : null;
  useEffect(() => onStands(stands, held), [onStands, stands, held]);
  const its = caseIn(saved, opened);
  // The document is made when the print window opens, by the button or by the browser's own keys, and asks for nothing. It is not taken away
  // when the window closes, since a phone may say so before it has drawn the sheets: it goes with the next change of the figures.
  useEffect(() => {
    if (stands !== "now" || !shown) return;
    const make = () => flushSync(() => setPaper({ of: shown, which, year: box.current?.querySelector<HTMLElement>("[data-testid=money-flow]")?.dataset.year ?? null }));
    window.addEventListener("beforeprint", make);
    return () => window.removeEventListener("beforeprint", make);
  }, [stands, shown, which]);
  return (
    <>
    <WorkingFrame>
      <div ref={box} className="flex flex-col gap-[var(--card-gap)] max-lg:pb-20" data-testid="lab" data-phase={phase} aria-busy={old}>
        {v.wrong.length || notUsed.length ? (
          <p className="type-body text-down-text" role="alert" data-testid="lab-address">
            {SAY.address(v.wrong, notUsed)}
          </p>
        ) : null}
        {opened && saved.is === "ready" && phase !== "asking" ? <Opened one={its} now={saved.now} moved={its !== null && !sameMine(readAddress(its.inputs).mine, v.mine)} confirmed={confirmed} methods={methods} /> : null}
        {shown?.cases ? <Strip valuation={shown} which={which} implied={implied} old={old} /> : null}
        <p role="status" className={cn("type-body text-ink-2", !old && "sr-only")} data-testid="lab-status">
          {old ? `${SAY.asking}${shown ? ` ${SAY.old}` : ""}` : ""}
        </p>
        {phase === "failed" ? (
          <div className={cn(CARD, "flex flex-wrap items-center gap-3")} role="alert" data-testid="lab-failed">
            <p className="type-body">{SAY.failed(v.why)}</p>
            <button type="button" onClick={v.again} className={buttonClass("outline")}>
              {SAY.again}
            </button>
          </div>
        ) : null}
        {shown && !shown.cases ? (
          <div className={cn(CARD, "type-body")} data-testid="lab-no-value">
            {shown.noFigures ? (
              <>
                <p>{SAY.noFigures}</p>
                <ul className="mt-1.5 flex list-disc flex-col gap-1.5 pl-4">
                  {missingLines(shown).map((one) => (
                    <li key={one}>{one}</li>
                  ))}
                </ul>
              </>
            ) : (
              <p>{whole(shown.refusals.at(0)?.sentence ?? shown.kind.sentence)}</p>
            )}
          </div>
        ) : null}
        {shown?.cases && views ? (
          <div className="grid min-w-0 gap-[var(--card-gap)] lg:grid-cols-[372px_minmax(0,1fr)] lg:items-start">
            <Rail v={v} valuation={shown} old={old} />
            <div className="flex min-w-0 flex-col gap-[var(--card-gap)]">
              <Tabs tab={tab} onTab={setTab} multiples={multiples.some(isDrawn)}>
                {tab === "summary" ? <Summary valuation={shown} views={views} which={which} bars={bars} implied={implied} old={old} /> : null}
                {tab === "forecast" ? <Forecast valuation={shown} views={views} which={which} old={old} /> : null}
                {tab === "wacc" ? <Wacc valuation={shown} views={views} which={which} old={old} /> : null}
                {tab === "dcf" ? <Dcf valuation={shown} views={views} which={which} old={old} /> : null}
                {tab === "scenarios" ? <Scenarios valuation={shown} views={views} bars={bars} old={old} /> : null}
                {tab === "sensitivity" ? <Sensitivity valuation={shown} old={old} /> : null}
                {tab === "multiples" ? <Multiples bars={multiples} price={shown.price} old={old} /> : null}
                {tab === "money-flow" ? <MoneyFlow views={views} which={which} old={old} /> : null}
                {tab === "monte-carlo" ? (
                  <p className={cn(CARD, "type-body text-ink-2")} data-testid="lab-later">
                    {LAB.later[tab]}
                  </p>
                ) : null}
              </Tabs>
            </div>
          </div>
        ) : null}
      </div>
    </WorkingFrame>
    {paper && stands === "now" && paper.of === shown && paper.which === which ? <Paper {...sheet} methods={methods} valuation={paper.of} which={which} mine={v.mine} bars={bars} multiples={multiples} year={paper.year} /> : null}
    </>
  );
}

/** The bars of the peers and of the company's own multiples, or the reasons why there is none. */
function Multiples({ bars, price, old }: { bars: Bar[]; price: Num | null; old: boolean }) {
  if (bars.some(isDrawn)) return <Field title="Multiples" bars={bars} price={price} old={old} />;
  return (
    <div className={cn(CARD, "type-body text-ink-2")} data-testid="lab-no-multiples">
      <p>No multiples can be shown:</p>
      <ul className="mt-1.5 flex list-disc flex-col gap-1.5 pl-4">
        {[...new Set(bars.flatMap(({ reason }) => (reason ? [reason] : [])))].map((one) => (
          <li key={one}>{one}</li>
        ))}
      </ul>
      {bars.some(notHanded) ? (
        <p className="type-meta mt-2" data-testid="lab-not-handed">
          {LAB.notHanded}
        </p>
      ) : null}
    </div>
  );
}
