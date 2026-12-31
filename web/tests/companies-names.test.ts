// The everyday name of a company, by one rule for all (D-764 point 5), on the SEC's own spellings; and that the search finds both.
import { describe, expect, it } from "vitest";
import { everydayName, readableName, withReadableName } from "@/lib/companies/names";
import { cleanQuery } from "@/lib/companies/search";

describe("readableName", () => {
  it.each([
    ["AMAZON COM INC", "Amazon"], ["BOEING CO", "Boeing"], ["Alphabet Inc.", "Alphabet"], ["Apple Inc.", "Apple"], ["PROCTER & GAMBLE Co", "Procter & Gamble"],
    ["MICROSOFT CORP", "Microsoft"], ["Walmart Inc.", "Walmart"], ["NVIDIA CORP", "Nvidia"], ["Meta Platforms, Inc.", "Meta Platforms"], ["Tesla, Inc.", "Tesla"],
    ["JPMORGAN CHASE & CO", "JPMorgan Chase"], ["VISA INC.", "Visa"], ["COCA COLA CO", "Coca-Cola"], ["HOME DEPOT, INC.", "Home Depot"], ["BANK OF AMERICA CORP /DE/", "Bank of America"],
    ["WELLS FARGO & COMPANY/MN", "Wells Fargo"], ["MCDONALDS CORP", "McDonald’s"], ["Merck & Co., Inc.", "Merck"], ["AT&T INC.", "AT&T"], ["3M CO", "3M"], ["RTX Corp", "RTX"], ["CSX CORP", "CSX"],
    ["GAP INC", "Gap"], ["DEERE & CO", "Deere"], ["ELI LILLY & Co", "Eli Lilly"], ["INTERNATIONAL BUSINESS MACHINES CORP", "IBM"], ["eBay Inc", "eBay"], ["MongoDB, Inc.", "MongoDB"],
    ["Bath & Body Works, Inc.", "Bath & Body Works"], ["COSTCO WHOLESALE CORP /NEW", "Costco Wholesale"], ["TAIWAN SEMICONDUCTOR MANUFACTURING CO LTD", "Taiwan Semiconductor Manufacturing"],
    ["Amazon.com, Inc.", "Amazon"], ["The Boeing Company", "Boeing"], ["NVIDIA Corporation", "Nvidia"], ["Lion Finance Group PLC", "Lion Finance Group"], ["ASML HOLDING NV", "ASML Holding"],
  ])("%s: %s", (legal, name) => expect(readableName(legal)).toBe(name));
  it("a name that is all legal words, or one word, is kept", () => {
    expect([readableName("CO"), readableName("The Company"), readableName("  ")]).toEqual(["CO", "The Company", ""]);
  });
  it("the legal name stays with the row", () => {
    expect(withReadableName({ id: "1", name: "BOEING CO" })).toEqual({ id: "1", name: "Boeing", legal: "BOEING CO" });
  });
  it("a fund, an index or a rate keeps its name", () => {
    expect([everydayName("Vanguard Group Inc.", "ETF"), everydayName("Microsoft Corporation", "EQUITY"), everydayName("S&P 500", "INDEX")]).toEqual(["Vanguard Group Inc.", "Microsoft", "S&P 500"]);
  });
});

describe("the search finds both", () => {
  // as companies.search_listings compares: the start of a word of the name, letters and digits only
  const finds = (typed: string, legal: string) => ` ${legal.toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim()}`.includes(` ${cleanQuery(typed)}`);
  it.each([["Boeing", "BOEING CO"], ["boeing co", "BOEING CO"], ["Procter & Gamble", "PROCTER & GAMBLE Co"], ["McDonald’s", "MCDONALDS CORP"], ["McDonald's", "MCDONALDS CORP"], ["Coca-Cola", "COCA COLA CO"], ["Amazon", "AMAZON COM INC"]])("%s in %s", (typed, legal) => expect(finds(typed, legal)).toBe(true));
});
