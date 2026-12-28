// D-739 (the owner's order of 2026-12-28, point 4): the topic a market headline's own words show — eight topics by plain
// keyword rules, no model — or none. "Other" says nothing, so a title that shows no topic has no badge and no chip.
// Which tab a headline stands in is not decided here (lib/news-investing.ts placeOf). The rules are tried in the order
// below and the first match wins; phrases that only look like a topic ("price war", "gold medal", "food bank") are taken
// out first. A word that is unsure alone ("strike", "court", "power") is in no list: no topic is better than a wrong one.
import { isAiHeadline } from "./ai-news";
import words from "./investing-news.json";

export const NEWS_TOPICS = [
  "Markets & investing",
  "Economy & policy",
  "Companies",
  "Technology & AI",
  "Energy & commodities",
  "Banking & finance",
  "World & politics",
  "Conflict & security",
] as const;
export type NewsTopic = (typeof NEWS_TOPICS)[number];

const list = (of: readonly string[], flags = "i") => new RegExp(`\\b(?:${of.join("|")})\\b`, flags);

/** Phrases taken out of the title before any rule is tried. */
const NOT_A_TOPIC = list(
  [
    "(?:price|bidding|culture|talent|turf|streaming|chip|console|browser|format|cola|pizza|word|ratings) wars?", "star wars", "cold[- ]war(?:[- ]era)?", "world war (?:i{1,2}|one|two|1|2)", "wars? of words",
    "war (?:chests?|rooms?|on (?:drugs|inflation|talent|waste|cancer|poverty))",
    "gold (?:medal(?:s|l?ists?)?|coast|standard|rush)", "silver[- ](?:medal(?:s|l?ists?)?|lining|screen)", "oil paintings?", "olive oil", "solar (?:eclipse|system)", "energy drinks?",
    "(?:potato|chocolate|tortilla|poker) chips?", "fed up", "budget(?= (?:airlines?|carriers?|hotels?|phones?|smartphones?))", "economy class",
    "(?:food|blood|milk|power|river|left|right|snow|sand|piggy) banks?", "bank holidays?", "outer banks", "dollar (?:stores?|tree|general)", "euro (?:20\\d\\d|cup|championships?)",
    "[a-z]+-dollar",
    "(?:christmas|farmers['’]?|flea|street|fish|night|super) markets?", "james bond", "harrison ford", "summit of (?:mount )?everest", "everest summit",
    "cyber (?:monday|week(?:end)?)", "old navy", "salvation army",
  ],
  "gi",
);
const NOT_BANK = list([...words.not_bank, "west bank"], "gi");

/** A title that opens with the thing that moved is about that, whatever moved it: "Oil jumps as missiles hit a port". */
const OPENS = "^(?:sample: )?(?:(?:u\\.?s\\.?|uk|global|world|asian|european|chinese|japanese|spot) )?";
const OPENS_ENERGY = new RegExp(`${OPENS}(?:oil|crude|brent|gold|silver|copper|natural gas|gas prices|lng|wheat|coffee|cocoa)\\b(?! (?:companies|giants?|majors?))`, "i");
const OPENS_MARKETS = new RegExp(`${OPENS}(?:stocks?|shares|stock futures|futures|equities|wall street|dow|nasdaq|s&p(?: 500)?|nikkei|ftse|dax|bonds|treasur(?:y yields|ies)|yields|bitcoin|crypto)\\b`, "i");

const CONFLICT = list([
  "wars?", "(?:air|drone|missile|military|naval|rocket|nuclear)[- ]?strikes?", "airstrikes?", "strikes (?:kill|hit)", "(?:us|israel|russia|ukraine|iran) strikes(?! (?:\\S+ ){0,3}(?:deal|agreement|pact|accord|balance|tone))", "missiles?", "drones? (?:attacks?|hits?|kills?)", "ceasefires?", "truce", "troops", "invasion", "invade[sd]?",
  "militar(?:y|ies)", "warships?", "warplanes?", "fighter jets?", "navy", "naval", "army", "hostages?", "militants?", "insurgents?", "terror(?:ism|ists?)", "terror attacks?", "shelling", "pentagon",
  "gaza", "hamas", "hezbollah", "houthis?", "nuclear (?:weapons?|warheads?|tests?)", "defen[cs]e (?:ministry|minister|secretary|spending|budget|pact)", "martial law",
]);
const TRADE_WAR = /\b(?:trade|tariff|currency)[- ]wars?\b/gi; // economy, not conflict
const ENERGY = list([
  "oil", "crude", "brent", "wti", "opec\\+?", "natural gas", "gas (?:prices?|supply|supplies|fields?|exports?|deliveries|pipelines?)", "lng", "gasoline", "petrol", "diesel", "pipelines?", "refiner(?:y|ies)", "coal", "uranium",
  "nuclear (?:power|plants?|reactors?|energy)", "solar", "wind (?:farms?|power|turbines?)", "renewables?", "energy", "power (?:grids?|plants?|prices?|outages?|stations?|cuts?)", "electricity",
  "gold", "silver", "copper", "lithium", "nickel", "iron ore", "alumin(?:i)?um", "rare earths?", "commodit(?:y|ies)", "wheat", "soybeans?", "cocoa (?:prices?|futures|beans?)", "coffee (?:prices?|futures|beans?)", "miners?", "mining",
]);
const BANK = list([
  "banks?", "bankers?", "banking", "lenders?", "lending", "loans?", "mortgages?", "credit cards?", "jpmorgan", "goldman sachs", "morgan stanley", "citi(?:group|bank)", "wells fargo", "barclays", "hsbc", "ubs", "deutsche bank",
  "private equity", "private credit", "hedge funds?", "asset managers?", "insurers?", "insurance", "fintechs?", "pension funds?", "payments (?:firm|company|system)",
]);
const TECH = list([
  "tech", "technolog(?:y|ies)", "software", "smartphones?", "iphones?", "cyber\\w*", "hackers?", "hacked", "data breach(?:es)?", "quantum comput\\w+", "robots?", "robotics", "satellites?", "spacex", "social media", "tiktok",
  "app stores?", "cloud (?:computing|services?|provider)", "5g", "self-driving", "driverless", "internet",
]);
const ECONOMY = list([
  "fed", "fomc", "powell", "central banks?", "ecb", "boj", "bank of (?:england|japan|canada|korea|israel|mexico|russia|italy|france|spain|thailand|indonesia)", "people['’]s bank of china", "(?:swiss national|reserve) bank",
  "rate (?:cut|hike|decision)s?", "interest[- ]rates?", "inflation", "deflation", "consumer prices?", "cpi", "pce", "ppi", "jobs (?:report|data|growth|market)", "payrolls?", "unemployment", "jobless", "wages?", "gdp", "recession", "econom(?:y|ies|ic|ists?)",
  "tariffs?", "trade (?:wars?|deals?|talks|deficit|surplus|pact)", "imports?", "exports?", "tax(?:es|ation)?", "treasury secretary", "finance ministers?", "deficits?", "debt ceiling", "budget", "government shutdown", "stimulus", "subsid(?:y|ies)",
  "retail sales", "home sales", "housing (?:starts|market)", "factory (?:orders|output|activity)", "industrial (?:output|production)", "consumer (?:confidence|spending|sentiment)", "imf", "world bank", "wto", "oecd",
]);
const MARKETS = list([
  "stocks?", "shares", "equities", "s&p", "nasdaq", "dow jones", "russell 2000", "(?:financial|bond|stock|equity|currency|emerging|credit) markets?", "yields?", "treasuries", "bonds", "bond (?:sale|yields|investors)",
  "dollar", "yen", "euro", "currenc(?:y|ies)", "forex", "bitcoin", "crypto\\w*", "wall street", "investors?", "etfs?", "ipos?", "sell-?offs?", "volatility",
]);
const COMPANIES = list([
  "earnings", "revenues?", "profits?", "quarterly (?:results|loss|sales)", "ceos?", "chief executives?", "mergers?", "acquisitions?", "acquires?", "buyouts?", "takeovers?", "layoffs?", "bankruptc(?:y|ies)", "bankrupt",
  "apple", "microsoft", "amazon", "alphabet", "google", "meta platforms", "tesla", "netflix", "boeing", "airbus", "walmart", "toyota", "volkswagen", "startups?", "compan(?:y|ies)", "inc\\.?", "corp\\.?",
  "car ?makers?", "auto ?makers?", "airlines?", "airways", "retailers?", "drug ?makers?", "plane ?makers?", "shipbuilders?", "steelmakers?", "supermarkets?", "store closures?", "factor(?:y|ies)",
]);
const WORLD = list([
  "president(?:s|ial)?", "prime ministers?", "elections?", "voters?", "referendum", "parliament(?:ary)?", "senat(?:e|ors?)", "congress", "lawmakers?", "white house", "kremlin", "downing street", "(?:supreme|constitutional|appeals|high|top) court",
  "federal judges?", "osce", "nato", "g7", "g20", "brics", "united nations", "european (?:union|commission|parliament|council)", "council of europe", "summits?", "world leaders", "diplomats?", "diplomatic", "diplomacy", "foreign (?:ministers?|ministry|secretary|policy)",
  "embass(?:y|ies)", "ambassadors?", "treat(?:y|ies)", "peace (?:talks|deal|plan|treaty)", "sanctions?", "governments?", "ministers?", "ministry", "politic(?:s|al|ians?)", "republicans?", "democrats?", "immigra(?:tion|nts?)", "migrants?", "refugees?",
  "trump", "putin", "zelensk\\w+", "netanyahu", "xi jinping", "climate (?:talks|summit)", "west bank",
]);
/** Short names that are words of another language when written small. */
const WORLD_NAMES = /\b(?:UN|EU)\b/;

/** The topic a headline's words show, or null. */
export function newsTopic(title: string): NewsTopic | null {
  const t = title.replace(NOT_A_TOPIC, " ");
  if (OPENS_ENERGY.test(t)) return "Energy & commodities";
  if (OPENS_MARKETS.test(t)) return "Markets & investing";
  if (CONFLICT.test(t.replace(TRADE_WAR, " "))) return "Conflict & security";
  if (ENERGY.test(t)) return "Energy & commodities";
  if (BANK.test(t.replace(NOT_BANK, " "))) return "Banking & finance";
  if (TECH.test(t) || isAiHeadline(t)) return "Technology & AI";
  if (ECONOMY.test(t)) return "Economy & policy";
  if (MARKETS.test(t)) return "Markets & investing";
  if (COMPANIES.test(t)) return "Companies";
  return WORLD.test(t) || WORLD_NAMES.test(t) ? "World & politics" : null;
}
