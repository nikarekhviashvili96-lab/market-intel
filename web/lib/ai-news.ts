// News → AI (SPEC-0013 REQ-1308, REQ-1310): which Finnhub headlines belong on the AI tab, and the AI tab's five topics.
// Plain keyword rules, no model. The AI rule's word list is shared with the digest (lib/ai-news.json, read by
// ingest/ai_news.py), so the headlines the site shows on the AI tab are the ones the digest scores.
import terms from "./ai-news.json";

const AI_RULE = new RegExp(`\\b(?:${terms.ai.join("|")})\\b`, "i");

/** True when a headline is about AI by the shared keyword rule. */
export function isAiHeadline(title: string): boolean {
  return AI_RULE.test(title);
}

/** Whether an AI source's own item is shown on the AI tab. NVIDIA's feed is its whole blog, not only AI, so its items
 *  pass the rule too (SPEC-0020 REQ-2011); the digest's copy is ingest/ai_news.py on_ai_tab. */
export function onAiTab(item: { source_id: string; title: string }): boolean {
  return item.source_id !== "nvidia" || isAiHeadline(item.title);
}

// The AI tab's topics, tried in order, the first match wins; a headline that matches none is "Other". Policy comes first
// so a lawsuit against a lab is policy, not a lab story; finance before stocks so "banks deploy AI" is AI in finance.
// Colours: the dataviz reference palette's first four slots (globals.css --viz-1…4), validated in both themes as
// adjacent pairs; "Other" is grey and sits between the last and the first slice.
export const AI_TOPICS = [
  {
    name: "Policy & regulation",
    color: "var(--viz-4)",
    rule: /\b(?:regulat(?:e|es|ed|ion|ions|ors?|ory)|laws?|lawsuits?|sues|sued|court|judge|copyright|ban(?:s|ned)?|bill|act|eu|european commission|congress|senate|white house|executive order|government|ministry|policy|policymakers?|antitrust|ftc|doj|safety institute|export controls?|sanctions?|guidelines?|governance|ethics|human rights|privacy|public servants?|society|doom|risks?|misinformation|deepfakes?|elections?)\b/i,
  },
  {
    name: "AI in finance",
    color: "var(--viz-3)",
    rule: /\b(?:banks?|banking|bankers?|finance|financial|fintech|trading|traders?|hedge funds?|asset managers?|wealth|insur(?:er|ers|ance)|payments?|lending|credit|fraud|jpmorgan|goldman|morgan stanley|blackrock|citi(?:group)?|visa|mastercard|stripe|central banks?|supervisors?)\b/i,
  },
  {
    name: "AI stocks & capex",
    color: "var(--viz-2)",
    rule: /\b(?:stocks?|shares|investors?|earnings|revenue|profits?|guidance|valuation|market cap|bubble|capex|capital (?:expenditure|spending)|spending|invest(?:s|ing|ment|ments)?|billion|trillion|funding|raises?|ipo|data cent(?:er|re)s?|chips?|chipmakers?|semiconductors?|gpus?|nvidia|amd|tsmc|broadcom|micron|intel|arm|supermicro|coreweave|oracle|hyperscalers?|power (?:demand|deals?)|electricity|nasdaq|s&p|amazon|apple)\b/i,
  },
  {
    name: "Models & labs",
    color: "var(--viz-1)",
    rule: /\b(?:openai|anthropic|deepmind|google|meta|microsoft|xai|mistral|chatgpt|gpt-?\S*|claude|gemini|llama|grok|copilot|models?|llms?|agents?|agentic|reasoning|benchmarks?|research(?:ers)?|launch(?:es|ed)?|releases?|introduc(?:es|ing)|chatbots?|assistant|codex|alignment|alpha\w+|genie|robots?|robotics|open-?source|ai search|frontier)\b/i,
  },
] as const;

export const AI_OTHER = { name: "Other", color: "var(--cat-other)" } as const;
