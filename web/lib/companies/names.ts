// A company's everyday name from the legal one a source gives (the owner's order of 2026-12-31, D-764): "AMAZON COM INC" is "Amazon",
// "BOEING CO" is "Boeing". One rule for every company; the short lists below are only for spellings no rule can know. They were written after
// reading what the rule makes of the SEC's whole list (7,932 companies, 2026-12-31). The legal name stays with the row, is shown in
// "More detail", and the search finds both.

/** Words that only say what kind of legal person it is; taken from the end, as often as one stands there. */
const LEGAL = /^(inc|incorporated|corp|corporation|co|company|companies|cos|ltd|limited|plc|llc|lp|llp|sa|ag|nv|se|ab|asa|spa|oyj|kgaa|a\/s|aktiengesellschaft)$/i;
/** Those of several words, at the end. */
const LEGAL_WORDS = /[\s,]+(?:s\.?a\.?b\.? de c\.?v\.?|public (?:ltd|limited)(?: co| company)?|n v|s a|a s|s p a)$/i;
/** After these the last word belongs to the name or was joined to a legal one: "Procter & Gamble Co" loses "Co" alone, "Deere & Co" both. */
const JOINS = /^(&|and)$/i;
/** What the SEC hangs on a name to tell two companies apart: a state, a country, "new" or "ADR" behind a slash; or the slash alone. */
const MARK = /\s*[/\\](?:\s*[a-z]{2,4}\s*[/\\]?)?\s*$/i;

const SMALL = new Set("of and the for in on de at do da di dei des et y e".split(" "));
/** Words of two or three letters that are words, not abbreviations; any other so short in a name of capitals keeps them ("RTX", "CSX"). */
const WORDS = new Set(
  ("ACE AIR ALL AON ARC ARM ART ASH BAR BAY BED BEE BIG BIO BOW BOX BUY CAL CAN CAP CAR CAT CO COW CUP DAY DEL DEX DOG DOT DOW DR DRY EAR EAT ECO EGG ELI END ENI ERA EYE FAR FIT FIX FLY FOR FOX FUN" +
    " GAP GAS GEM GO GUN HOT ICE INC INK INN JET JOE JOY KEY LAB LAM LAS LAW LEE LEO LOS LOW LTD MAN MAX MAY MET MID MY NAM NET NEW NON NOW NU NUT OAK OIL OLD ON ONE ORE OUR OWL PAN PAR PAY PEN PET POP PRO RAY RE RED RIO ROW RUN" +
    " SAN SAO SEA SKY SON ST SUN TAI TAP TAX TEA TEN TIN TOP TOY TWO UP VAN WAR WAY WEB YUM ZOO").split(" "),
);

/** Words of a name in capitals that are written in their own way. */
const SPELLED = new Map(
  ("JPMorgan PayPal eBay FedEx BlackRock ConocoPhillips ExxonMobil UnitedHealth PepsiCo MetLife NextEra AstraZeneca MercadoLibre AutoZone CenterPoint FirstEnergy GlobalFoundries NiSource" +
    " McMoRan ONEOK HEICO REIT ICICI MSCI CBRE IQVIA VICI RELX IDEXX PACCAR ASML AMETEK STERIS ResMed DexCom DaVita HubSpot LegalZoom InterDigital PriceSmart SkyWest JetBlue AeroVironment BorgWarner CoStar CarMax GameStop" +
    " GoDaddy LendingTree NewMarket OceanFirst PennyMac ProAssurance SolarEdge TechTarget TripAdvisor WesBanco WisdomTree AMERCO EPAM SPDR BioMarin GlaxoSmithKline ArcelorMittal" +
    " Moody’s McDonald’s Lowe’s Kohl’s Macy’s Wendy’s Domino’s Casey’s Dick’s Dillard’s Reddy’s Ollie’s Carter’s Children’s Pilgrim’s")
    .split(" ")
    .map((word) => [word.toUpperCase().replace(/’/g, ""), word]),
);

/** Names the rule gets wrong, by what stands there without its legal words, in small letters. */
export const EXCEPTIONS: Record<string, string> = {
  "amazon com": "Amazon",
  "amazon.com": "Amazon",
  "coca cola": "Coca-Cola",
  "coca cola consolidated": "Coca-Cola Consolidated",
  "o reilly automotive": "O’Reilly Automotive",
  "international business machines": "IBM",
  "exxon mobil": "ExxonMobil",
  "wal mart stores": "Walmart",
  "t mobile us": "T-Mobile US",
  "schwab charles": "Charles Schwab",
  "estee lauder": "Estée Lauder",
  "price t rowe group": "T. Rowe Price Group",
  "kimberly clark": "Kimberly-Clark",
  "colgate palmolive": "Colgate-Palmolive",
  "sherwin williams": "Sherwin-Williams",
  "take two interactive software": "Take-Two Interactive Software",
  "mettler toledo international": "Mettler-Toledo International",
  "franco nevada": "Franco-Nevada",
  "toronto dominion bank": "Toronto-Dominion Bank",
  "wd 40": "WD-40",
  "cal maine foods": "Cal-Maine Foods",
  "mid america apartment communities": "Mid-America Apartment Communities",
  "ericsson lm telephone": "Ericsson",
  "1 800 flowers com": "1-800-Flowers.com",
  "petrobras - petroleo brasileiro": "Petrobras",
  "on semiconductor": "ON Semiconductor",
  l3harris: "L3Harris",
  "l3harris technologies": "L3Harris Technologies",
  nvidia: "Nvidia",
  news: "News Corp",
  southern: "Southern Company",
  rocket: "Rocket Companies",
};
/** Another company has the same name but for the legal word, so this one keeps it. */
const KEPT_WHOLE: Record<string, string> = { "merck kgaa": "Merck KGaA" };

/** One word of a name written in capitals. */
function cased(word: string, first: boolean): string {
  const comma = word.endsWith(",") ? "," : "";
  const own = SPELLED.get(word.replace(/['’,]/g, ""));
  if (own) return own + comma;
  const letters = word.replace(/[^A-Z]/g, "");
  if (!letters || /\d/.test(word) || word.includes("&") || /^(?:[A-Z]\.)+$/.test(word)) return word;
  if (!first && SMALL.has(word.toLowerCase())) return word.toLowerCase();
  const parts = word.split(/(?<=[-/])/);
  if (parts.length > 1) return parts.map((part) => (/[-/]$/.test(part) ? cased(part.slice(0, -1), true) + part.slice(-1) : cased(part, true))).join("");
  if (letters.length <= 3 && !WORDS.has(letters)) return word;
  if (!/[AEIOUY]/.test(letters) || /^[IVX]+$/.test(letters)) return word;
  const small = word[0] + word.slice(1).toLowerCase();
  return small.replace(/^(Mc|O['’])([a-z])(?=[a-z]{2})/, (_, before: string, letter: string) => before + letter.toUpperCase());
}

/** The name without the legal words and marks at its end; whole when nothing else stands there. */
function withoutLegalWords(whole: string): string {
  let rest = whole;
  for (;;) {
    const words = (/\sa\/s$/i.test(rest) ? rest : rest.replace(MARK, "")).replace(LEGAL_WORDS, "").split(" ");
    const last = (words.at(-1) ?? "").replace(/[.,]/g, "");
    // "Interpublic Group of Companies": behind "of" it belongs to the name
    if (words.length > 1 && !/^of$/i.test(words.at(-2)!) && (last === "" || LEGAL.test(last) || JOINS.test(last))) words.pop();
    const shorter = words.join(" ").trim();
    if (!shorter || shorter === rest) return rest;
    rest = shorter;
  }
}

/** The everyday name; the legal one as it is when nothing would be left of it. */
export function readableName(legal: string): string {
  const whole = legal.replace(/\s+/g, " ").trim();
  const special = KEPT_WHOLE[whole.replace(MARK, "").toLowerCase()];
  if (special) return special;
  const kept = withoutLegalWords(whole).replace(/^the (?=.)/i, "").replace(/,+$/, "").replace(/(?<=[a-z]{2})\.$/i, "");
  if (!kept || LEGAL.test(kept) || /^the$/i.test(kept)) return whole; // "The Company": nothing but legal words
  const known = EXCEPTIONS[kept.toLowerCase()];
  if (known) return known;
  // a word in capitals is changed only when the name itself has no small letters: "eBay" and "MongoDB" stay
  if (/[a-z]/.test(kept)) return kept;
  // the SEC writes a founder's initials behind his name: "HORTON D R INC", "HUNT J B TRANSPORT"
  const turned = kept.replace(/^([A-Z]{4,}) ([A-Z]) ([A-Z])(?= |$)/, "$2.$3. $1").replace(/(?<=[A-Z]) COM$/, ".COM");
  return turned
    .split(" ")
    .map((word, i) => (word.endsWith(".COM") ? `${cased(word.slice(0, -4), i === 0)}.com` : cased(word, i === 0)))
    .join(" ");
}

/** A row of the source with the everyday name in the place of the legal one, which it keeps as `legal`. */
export const withReadableName = <T extends { name: string }>(row: T): T & { legal: string } => ({ ...row, name: readableName(row.name), legal: row.name });

/** On the Markets pages, whose names come from Yahoo: a company's everyday name; a fund, an index or a rate keeps the name it has. */
export const everydayName = (name: string, type: string | null | undefined): string => (type === "EQUITY" ? readableName(name) : name);
