// Radar themes (owner, 2026-12-08; SPEC-0013 REQ-1304): each item gets one theme from plain keyword rules on its title,
// no model. Tried in RULES order, the first match wins — the narrow topics before the broad ones, so "bank resolution
// fund" is Resolution, not Capital, and "AI in finance" is AI, not Supervision; anything that matches none is "Other".
// Computed on the site, so items stored before the rules existed get a theme too.
//
// Shown in THEMES order, each with a neutral icon (drawn in the text colour) and its name; a theme has no colour of its
// own (SPEC-0016 REQ-1641: one accent, colour by meaning). The active pill is the accent tint, set by the pill itself.

export const THEMES = [
  { name: "Monetary policy & economy", short: "Economy", icon: "rate" },
  { name: "Capital & stability", short: "Capital", icon: "shield" },
  { name: "Resolution", short: "Resolution", icon: "lifebuoy" },
  { name: "Crypto", short: "Crypto", icon: "coin" },
  { name: "AI", short: "AI", icon: "chip" },
  { name: "Climate", short: "Climate", icon: "leaf" },
  { name: "Payments & fintech", short: "Payments", icon: "card" },
  { name: "Supervision & conduct", short: "Supervision", icon: "eye" },
] as const;

export type ThemeName = (typeof THEMES)[number]["name"] | "Other";
export type ThemeIcon = (typeof THEMES)[number]["icon"] | "dot";
export const OTHER_THEME = { name: "Other" as const, short: "Other", icon: "dot" as const };
export const THEME_NAMES: ThemeName[] = [...THEMES.map((t) => t.name), "Other"];

const RULES: [ThemeName, RegExp][] = [
  ["AI", /\b(?:ai|a\.i\.|artificial intelligence|machine learning|generative|large language models?|llms?|ai-agentic|agentic|algorithmic)\b/i],
  ["Crypto", /\b(?:crypto(?:-?assets?|currenc(?:y|ies))?|stablecoins?|bitcoin|mica|tokeni[sz](?:ed|ation)|tokens?|distributed ledger|dlt|digital assets?|genius act|cryptography)\b/i],
  ["Climate", /\b(?:climate|sustainab(?:le|ility)|green|transition plans?|esg|net[- ]zero|environmental|nature-related|renewables?|solar|wind (?:farms?|power)|battery|energy(?:-efficient| efficiency| transition)?|emissions?|decarboni[sz]\w*|adaptation|biodiversity|water|floods?|droughts?|disasters?|carbon|low-carbon)\b/i],
  ["Resolution", /\b(?:resolution|resolvability|recovery plans?|bail-?in|crisis management|crises|crisis|failing|failed banks?|bank failures?|wind-?down|assumes (?:substantially )?all (?:of the )?deposits|deposit (?:guarantee|insurance)|insured deposits?|mrel|tlac|srb|single resolution)\b/i],
  ["Payments & fintech", /\b(?:payments?|fintech|digital euro|cbdc|central bank digital|instant payments|open (?:banking|finance)|psd[23]?|innovation hub|rtgs|chaps|settlement|banknotes?|cash|big techs?|project meridian|fx apac)\b/i],
  ["Monetary policy & economy", /\b(?:monetary policy|monetary|interest rates?|bank rate|policy rate|rates? (?:cut|hike|decision)s?|fomc|federal open market|mpc|inflation|cpi|prices?|economic (?:projections|outlook|update|bulletin)|outlook|yield curve|balance sheet|asset purchase|apf|quantitative|qt|gilts?|(?<!federal )reserves?|discount rate|sonia|money markets?|exchange rates?|currenc(?:y|ies)|fx|gdp|growth|recession|econom(?:y|ies)|macroeconomic|business conditions|wage|labou?r market|debt|forecasts?|quarterly review|weekly report|decision maker panel|market participants|credit shocks?|jobs?|employment|investment survey|households?)\b/i],
  ["Capital & stability", /\b(?:capital|basel|crr|crd|leverage ratio|own funds|buffers?|risk-weighted|rwa|stress tests?|irrbb|frtb|liquidity|lcr|nsfr|funding|repo|lender of last resort|standing facilit(?:y|ies)|financial stability|financial policy committee|fpc|systemic(?:ally)?|g-sibs?|macroprudential|resilience|securiti[sz]ation|derivatives|otc|credit losses|reinsurance|insurers?|solvency|central counterpart(?:y|ies)|ccps?|return on assets|net income|quarterly banking profile)\b/i],
  ["Supervision & conduct", /\b(?:supervis(?:ion|ory|or|ors)|inspection|srep|governance|guidelines?|guidance|reporting|notification|enforcement|fines?|penalt(?:y|ies)|licen[cs]es?|authori[sz]ation|approv(?:al|es|ed)|applications?|cyber|operational resilience|outsourcing|third-party risk|dora|aml|anti-money|money laundering|terroris[mt] financing|sanctions?|financial crime|fatf|consumers?|customers?|mortgages?|conduct|mis-?selling|fair (?:value|treatment)|retail investors?|complaints?|financial (?:literacy|education)|senior managers?|regulat(?:ory|ion|ions|ors)|rules?|regime|thresholds?|appraisal|cra|compliance|examined|credit unions?|deposit insurance application|board of directors|sunshine act|camels|exams?|examinations?|call reports?|reports of condition|monitorship)\b/i],
];

export function themeOf(title: string): ThemeName {
  return RULES.find(([, rule]) => rule.test(title))?.[0] ?? "Other";
}

/** A theme's short label and icon ("Other" included). */
export function themeStyle(name: ThemeName): { short: string; icon: ThemeIcon } {
  return THEMES.find((t) => t.name === name) ?? OTHER_THEME;
}
