// A company's everyday name from the legal one a source gives (the owner's order of 2026-12-31, D-764): "AMAZON COM INC" is "Amazon",
// "BOEING CO" is "Boeing". One rule for every company; the short list below is only for names the rule cannot know. The legal name stays with
// the row, is shown in "More detail", and the search finds both.

/** Words that only say what kind of legal person it is; taken from the end, as often as one stands there. */
const LEGAL = /^(inc|incorporated|corp|corporation|co|company|companies|cos|ltd|limited|plc|llc|lp|llp|sa|ag|nv|n v|se|ab|asa|spa|oyj|kgaa)$/i;
/** After these the last word belongs to the name: "Bath & Body Works" keeps its "&", "Procter & Gamble Co" loses "Co" alone. */
const JOINS = /^(&|and)$/i;
/** What the SEC hangs on a name to tell two companies apart: a state or "new", between slashes. */
const MARK = /\s*[/\\](?:[a-z]{2,4}|new|adv|fi)[/\\]?\s*$/i;

const SMALL = new Set(["of", "and", "the", "for", "in", "on", "de", "at"]);
/** Words of two or three letters that are words, not abbreviations; any other so short in a name of capitals keeps them ("RTX", "CSX"). */
const WORDS = new Set("ACE AIR ALL ARM ART BAY BED BIG BIO BOX CAR DAY DOW EAT ELI FOX GAP GAS HOT ICE INN KEY LAB LAM LAW LOW MAN MAX NET NEW OAK OIL OLD ONE OWL PAN PAY PET RED ROW RUN SEA SKY SUN TAP TEN TOP TOY TWO WAY WEB YUM ZOO GO UP ON MY".split(" "));

/** Names the rule gets wrong, by what the rule makes of them, in small letters. */
const EXCEPTIONS: Record<string, string> = {
  "coca cola": "Coca-Cola",
  mcdonalds: "McDonald’s",
  lowes: "Lowe’s",
  kohls: "Kohl’s",
  macys: "Macy’s",
  wendys: "Wendy’s",
  "dominos pizza": "Domino’s Pizza",
  "caseys general stores": "Casey’s General Stores",
  "dicks sporting goods": "Dick’s Sporting Goods",
  "o reilly automotive": "O’Reilly Automotive",
  "jpmorgan chase": "JPMorgan Chase",
  paypal: "PayPal",
  "paypal holdings": "PayPal Holdings",
  ebay: "eBay",
  nvidia: "Nvidia",
  "international business machines": "IBM",
  "exxon mobil": "ExxonMobil",
  "fedex": "FedEx",
  "wal mart stores": "Walmart",
  "t mobile us": "T-Mobile US",
  "at&t": "AT&T",
  blackrock: "BlackRock",
  conocophillips: "ConocoPhillips",
  "mckesson": "McKesson",
  "mccormick": "McCormick",
  "asml holding": "ASML Holding",
};

/** One word of a name written in capitals. */
function cased(word: string, first: boolean): string {
  const letters = word.replace(/[^A-Z]/g, "");
  if (!letters || /\d/.test(word) || word.includes("&")) return word;
  if (!first && SMALL.has(word.toLowerCase())) return word.toLowerCase();
  if (letters.length <= 3 && !WORDS.has(letters)) return word;
  if (!/[AEIOUY]/.test(letters)) return word;
  return word.toLowerCase().replace(/(^|[-.’'])([a-z])/g, (_, before: string, letter: string) => (before === "’" || before === "'" ? before + letter : before + letter.toUpperCase()));
}

/** The everyday name; the legal one as it is when nothing would be left of it. */
export function readableName(legal: string): string {
  const whole = legal.replace(/\s+/g, " ").trim();
  let words = whole.replace(MARK, "").split(" ");
  const bare = (word: string): string => word.replace(/[.,]/g, "");
  while (words.length > 1 && (LEGAL.test(bare(words.at(-1)!)) || JOINS.test(words.at(-1)!) || bare(words.at(-1)!) === "")) words = words.slice(0, -1);
  if (words.length > 1 && /^the$/i.test(words[0])) words = words.slice(1);
  if (/^the$/i.test(words[0])) return whole; // "The Company": nothing but legal words
  if (words.length > 1 && /^com$/i.test(bare(words.at(-1)!))) words = words.slice(0, -1);
  const last = words.length - 1;
  words[last] = words[last].replace(/[.,]+$/, "").replace(/(?<=[a-z]{3})\.com$/i, "");
  const kept = words.join(" ");
  const known = EXCEPTIONS[kept.toLowerCase()];
  if (known) return known;
  if (!kept) return whole;
  // a word in capitals is changed only when no word of the source's spelling has small letters: "NVIDIA" stands so, "eBay" and "MongoDB" stay
  return /[a-z]/.test(whole.replace(/\b(?:Co|Inc|Corp|Ltd|Plc|Cos)\b/g, "")) ? kept : words.map((word, i) => cased(word, i === 0)).join(" ");
}

/** A row of the source with the everyday name in the place of the legal one, which it keeps as `legal`. */
export const withReadableName = <T extends { name: string }>(row: T): T & { legal: string } => ({ ...row, name: readableName(row.name), legal: row.name });

/** On the Markets pages, whose names come from Yahoo: a company's everyday name; a fund, an index or a rate keeps the name it has. */
export const everydayName = (name: string, type: string | null | undefined): string => (type === "EQUITY" ? readableName(name) : name);
