// Radar themes (owner, 2026-12-08): each regulator item gets one theme from plain keyword rules on its title, no
// model. Tried in this order, the first match wins — the narrow topics before the broad ones, so "bank resolution
// fund" is Resolution, not Capital; anything that matches none is "Other". Computed on the site, so items stored
// before the rules existed get a theme too.

export const THEMES = [
  ["AML/sanctions", /\b(?:aml|anti-money|money laundering|terroris[mt] financing|sanctions?|financial crime|fatf)\b/i],
  ["Crypto", /\b(?:crypto(?:-?assets?|currenc(?:y|ies))?|stablecoins?|bitcoin|mica|tokeni[sz](?:ed|ation)|distributed ledger|dlt|digital assets?)\b/i],
  ["Climate", /\b(?:climate|sustainab(?:le|ility)|green|transition plans?|esg|net[- ]zero|environmental|nature-related)\b/i],
  ["Resolution & crisis management", /\b(?:resolution|resolvability|recovery plans?|bail-?in|crisis management|crisis|failing|wind-?down|deposit (?:guarantee|insurance)|mrel|tlac)\b/i],
  ["Payments & fintech", /\b(?:payments?|fintech|digital euro|cbdc|central bank digital|instant payments|open banking|psd[23]?|tokenised deposits|innovation hub)\b/i],
  ["Liquidity", /\b(?:liquidity|lcr|nsfr|funding|repo|money markets?|lender of last resort|standing facilit(?:y|ies))\b/i],
  ["Capital", /\b(?:capital|basel|crr|crd|leverage ratio|own funds|buffers?|risk-weighted|rwa|stress tests?|irrbb|frtb)\b/i],
  ["Consumer protection", /\b(?:consumers?|customers?|mortgage borrowers|conduct|mis-?selling|fair (?:value|treatment)|retail investors?|complaints?)\b/i],
  ["Supervision", /\b(?:supervis(?:ion|ory|or|ors)|inspection|srep|governance|guidelines?|reporting|enforcement|fines?|penalt(?:y|ies)|licen[cs]es?|authori[sz]ation|cyber|operational resilience|outsourcing|dora)\b/i],
] as const;

export type ThemeName = (typeof THEMES)[number][0] | "Other";
export const THEME_NAMES: ThemeName[] = [...THEMES.map(([name]) => name), "Other"];

export function themeOf(title: string): ThemeName {
  return THEMES.find(([, rule]) => rule.test(title))?.[0] ?? "Other";
}
