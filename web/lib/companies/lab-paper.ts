// The whole valuation as one document (SPEC-0028 REQ-2852): which views stand in it and which are left out, each with one line that says
// why, the years of a wide table in parts that fit a sheet, and a text made safe for the head of every sheet. No figure is made here.
import type { LabValuation } from "./lab-ask";
import { isDrawn } from "./lab-picture";
import { TABS, type Tab } from "./lab-words";
import type { Bar, Case } from "./valuation";
import { CASE_NAMES } from "./valuation-words";

export type Out = { tab: Tab; why: string };

/** The views that have figures, in the order of the tabs, and the others with the reason. */
export function paperViews({ lab, table }: LabValuation, which: Case, /** The bars of the tab "Multiples". */ multiples: Bar[], /** A year of the money flow can be drawn. */ flow: boolean): { views: Tab[]; out: Out[] } {
  const its = lab?.views?.cases[which];
  const years = its?.forecast?.years ?? [];
  const name = CASE_NAMES[which];
  const why: Record<Tab, string | null> = {
    summary: null,
    forecast: years.length || lab?.views?.history.years.length ? null : `${name} has no forecast years, and no reported year is stored.`,
    wacc: its?.cost_of_capital ? null : "There is no cost of capital to show: one of its parts is missing.",
    dcf: its?.discounting ? null : `${name} has no value, so there is no working to show.`,
    scenarios: null,
    sensitivity: lab?.one_at_a_time || table || lab?.growth_by_margin?.rows.length ? null : "Base has no value, so nothing can be moved around it.",
    multiples: multiples.some(isDrawn) ? null : "There are no figures; the football field under Scenarios says why.",
    "monte-carlo": "It was not run; this view comes later.",
    "money-flow": flow ? null : "There are no forecast years to draw for this case.",
  };
  return {
    views: TABS.filter((tab) => why[tab] === null),
    out: TABS.flatMap((tab) => {
      const said = why[tab];
      return said === null ? [] : [{ tab, why: said }];
    }),
  };
}

/** From where to where the columns of each part run: the reported years apart from the forecast, at most `most` in one part. */
export function parts(past: number, next: number, most: number): [from: number, to: number][] {
  const cut = (from: number, to: number): [number, number][] => (from >= to ? [] : [[from, Math.min(to, from + most)], ...cut(from + most, to)]);
  return [...cut(0, past), ...cut(past, past + next)];
}

/** A text as a string of CSS: whatever is no letter, digit or space is written by its number, so that no name can end the string. */
export const cssText = (text: string): string => `"${[...text].map((one) => (/[A-Za-z0-9 ]/.test(one) ? one : `\\${one.codePointAt(0)!.toString(16)} `)).join("")}"`;
