"use client";

// The whole valuation as one document for the browser's own "Save as PDF" (SPEC-0028 REQ-2852), as the company's page and Compare print
// theirs: no package and no request, only what the last answer holds. It is put on the page when the print window opens (./Lab) and stands
// on paper alone. The same views as behind the tabs, drawn for paper (./on-paper); the styles are in app/globals.css, "valuation".
import { Fragment } from "react";
import type { LabValuation } from "@/lib/companies/lab-ask";
import { cssText, paperViews } from "@/lib/companies/lab-paper";
import { LAB, METHOD_WORDS, PAPER, RAIL, TAB_NAMES, TO_ONE_SHARE, type Method, type Tab } from "@/lib/companies/lab-words";
import type { Bar, Case, Field as Id, Mine, Num } from "@/lib/companies/valuation";
import { mineOf } from "@/lib/companies/valuation-address";
import { CASE_NAMES, dollars, FIELD_NAMES, outsideOf, reasonOf, SAY, unit } from "@/lib/companies/valuation-words";
import Dcf from "./Dcf";
import Field from "./Field";
import Forecast from "./Forecast";
import MoneyFlow, { hasFlow } from "./MoneyFlow";
import { OnPaper } from "./on-paper";
import { Changed } from "./Rail";
import Scenarios from "./Scenarios";
import Sensitivity from "./Sensitivity";
import Strip from "./Strip";
import Summary from "./Summary";
import Wacc from "./Wacc";

type Its = {
  name: string;
  ticker: string | null;
  /** The day it was made. */
  day: string;
  /** The version of the site's code, which holds the rules and the calculation; null: not known. */
  version: string | null;
  methods: Method[];
  valuation: LabValuation;
  which: Case;
  mine: Mine;
  /** The bars of the football field that the screen shows. */
  bars: Bar[];
  /** The bars of the tab "Multiples": all of them, whichever methods were chosen. */
  multiples: Bar[];
  /** The year the money flow stands on; null: its first. */
  year: string | null;
};

export default function Paper({ name, ticker, day, version, methods, valuation, which, mine, bars, multiples, year }: Its) {
  const views = valuation.lab!.views!;
  const { price, priceDay } = valuation;
  const shown = paperViews(valuation, which, multiples, hasFlow(views, which));
  const implied = methods.includes("implied");
  const view: Partial<Record<Tab, React.ReactNode>> = {
    summary: <Summary valuation={valuation} views={views} which={which} bars={bars} implied={implied} old={false} />,
    forecast: <Forecast valuation={valuation} views={views} which={which} old={false} />,
    wacc: <Wacc valuation={valuation} views={views} which={which} old={false} />,
    dcf: <Dcf valuation={valuation} views={views} which={which} old={false} />,
    scenarios: <Scenarios valuation={valuation} views={views} bars={bars} old={false} />,
    sensitivity: <Sensitivity valuation={valuation} old={false} />,
    multiples: <Field title={PAPER.multiples} bars={multiples} price={price} old={false} opened />,
    "money-flow": <MoneyFlow views={views} which={which} old={false} only={year} />,
  };
  return (
    <OnPaper value={true}>
      <article data-lab-paper="" className="hidden print:block">
        <style>{`@page valuation { @top-left { content: ${cssText(`${name}, valuation`)}; font: 7.5pt sans-serif; } @top-right { content: ${cssText(day)}; font: 7.5pt sans-serif; } }`}</style>
        <header>
          <h1 className="type-page-title">{name}, valuation</h1>
          <p className="type-body text-ink-2">{[ticker, "dollars a share", `the case ${CASE_NAMES[which]}`, `made on ${day}`].filter(Boolean).join(" \u00b7 ")}</p>
          <p className="type-meta text-ink-2">
            Methods: {methods.map((id) => METHOD_WORDS[id].name).join(", ")}. {LAB.depth}: {LAB.calculation.name}.
          </p>
        </header>
        <Strip valuation={valuation} which={which} implied={implied} old={false} />
        {shown.views.map((tab) => (
          <div key={tab} data-paper-view={tab}>
            <h2 data-paper-title="">{TAB_NAMES[tab]}</h2>
            {view[tab]}
          </div>
        ))}
        <div data-paper-part="assumptions">
          <h2 data-paper-title="">{PAPER.assumptions(which)}</h2>
          <Assumptions valuation={valuation} which={which} mine={mine} />
          <Changed v={{ mine }} valuation={valuation} old={false} />
        </div>
        <div data-paper-part="about">
          <h2 data-paper-title="">{PAPER.about}</h2>
          <ul className="type-body list-disc pl-4" data-testid="lab-paper-about">
            <li>
              Made on {day}, for the case {CASE_NAMES[which]}.
            </li>
            <li>{price ? `Price: the stored close, ${dollars(price)}${priceDay ? `, ${priceDay}` : ""}.` : SAY.noClose}</li>
            <li>{version ? PAPER.version(version) : PAPER.noVersion}</li>
            <li>{PAPER.sources}</li>
          </ul>
          <h3 className="type-body mt-2 font-semibold">{PAPER.out}</h3>
          <ul className="type-body list-disc pl-4" data-testid="lab-left-out">
            {shown.out.map(({ tab, why }) => (
              <li key={tab}>
                {TAB_NAMES[tab]}: {why}
              </li>
            ))}
          </ul>
        </div>
      </article>
    </OnPaper>
  );
}

const GROUPS: { title: string; fields: Id[] }[] = [...RAIL.map(({ title, sliders, fields }) => ({ title, fields: [...sliders, ...fields] })), { title: LAB.toOneShare, fields: TO_ONE_SHARE }];

/** Every input of the case: the figure in use, the suggestion, why it is that and where it comes from. */
function Assumptions({ valuation, which, mine }: { valuation: LabValuation; which: Case; mine: Mine }) {
  const { cost } = valuation;
  const { inputs } = valuation.cases![which];
  const words = (id: Id, one: Num | string | null, none: string) => (one === null ? none : one === "middle" || one === "end" ? SAY.timings[one] : unit(one, FIELD_NAMES[id].unit));
  return (
    <table className="w-full border-collapse" data-testid="lab-paper-assumptions">
      <thead>
        <tr className="type-meta text-ink-2">
          {PAPER.columns.map((name, i) => (
            <th key={name} scope="col" className={["w-[25%] text-left font-semibold", "w-[15%] text-right font-semibold", "w-[16%] pl-3 text-right font-semibold", "pl-4 text-left font-semibold"][i]}>
              {name}
            </th>
          ))}
        </tr>
      </thead>
      {GROUPS.map(({ title, fields }) => (
        <tbody key={title}>
          <tr className="border-t">
            <th colSpan={4} scope="colgroup" className="type-meta pt-3 text-left font-semibold text-ink-2">
              {title}
            </th>
          </tr>
          {fields.map((id) => {
            const direct = id === "wacc_direct";
            const { used, suggestion, origin } = inputs[id];
            const { why, source } = reasonOf(id, which, valuation);
            const his = origin === "mine" || mineOf(mine, id, which) !== undefined;
            return (
              <Fragment key={id}>
                <tr className="border-t align-top" data-assumption={id}>
                  <th scope="row" className="type-body pr-3 text-left font-medium">
                    {FIELD_NAMES[id].name}
                  </th>
                  <td className="type-body text-right font-semibold">
                    {words(id, direct ? cost.used : used, SAY.notSet)}
                    {his ? <span className="type-meta block">{SAY.mine}</span> : null}
                  </td>
                  <td className="type-body pl-3 text-right">{direct ? words(id, cost.parts, "\u2013") : origin === "follows" ? SAY.follows : words(id, suggestion, "\u2013")}</td>
                  <td className="type-meta pl-4 font-sans break-words normal-nums">
                    {why} {source ? <span className="text-ink-2">{source}.</span> : null}
                  </td>
                </tr>
                {id === "growth" && valuation.cases![which].growthLine ? (
                  <tr>
                    <td colSpan={4} className="type-meta font-sans normal-nums" data-testid="valuation-path">
                      {valuation.cases![which].growthLine}
                    </td>
                  </tr>
                ) : null}
                {outsideOf(valuation, which, id) ? (
                  <tr>
                    <td colSpan={4} className="type-meta font-sans normal-nums" data-testid="valuation-outside">
                      {outsideOf(valuation, which, id)}
                    </td>
                  </tr>
                ) : null}
                {direct && cost.line ? (
                  <tr>
                    <td colSpan={4} className="type-meta font-sans normal-nums">
                      {cost.line}
                    </td>
                  </tr>
                ) : null}
              </Fragment>
            );
          })}
        </tbody>
      ))}
    </table>
  );
}
