// The everyday name of a company, by one rule for all (D-764 point 5), on the SEC's own spellings; and that the search finds both.
import { describe, expect, it } from "vitest";
import { EXCEPTIONS, everydayName, readableName, withReadableName } from "@/lib/companies/names";
import { queriesOf } from "@/lib/companies/search";

describe("readableName", () => {
  it.each([
    ["AMAZON COM INC", "Amazon"], ["BOEING CO", "Boeing"], ["Alphabet Inc.", "Alphabet"], ["Apple Inc.", "Apple"], ["PROCTER & GAMBLE Co", "Procter & Gamble"],
    ["MICROSOFT CORP", "Microsoft"], ["Walmart Inc.", "Walmart"], ["NVIDIA CORP", "Nvidia"], ["Meta Platforms, Inc.", "Meta Platforms"], ["Tesla, Inc.", "Tesla"],
    ["JPMORGAN CHASE & CO", "JPMorgan Chase"], ["VISA INC.", "Visa"], ["COCA COLA CO", "Coca-Cola"], ["HOME DEPOT, INC.", "Home Depot"], ["BANK OF AMERICA CORP /DE/", "Bank of America"],
    ["WELLS FARGO & COMPANY/MN", "Wells Fargo"], ["MCDONALDS CORP", "McDonald’s"], ["Merck & Co., Inc.", "Merck"], ["AT&T INC.", "AT&T"], ["3M CO", "3M"], ["RTX Corp", "RTX"], ["CSX CORP", "CSX"],
    ["GAP INC", "Gap"], ["DEERE & CO", "Deere"], ["ELI LILLY & Co", "Eli Lilly"], ["INTERNATIONAL BUSINESS MACHINES CORP", "IBM"], ["eBay Inc", "eBay"], ["MongoDB, Inc.", "MongoDB"],
    ["Bath & Body Works, Inc.", "Bath & Body Works"], ["COSTCO WHOLESALE CORP /NEW", "Costco Wholesale"], ["TAIWAN SEMICONDUCTOR MANUFACTURING CO LTD", "Taiwan Semiconductor Manufacturing"],
    ["Amazon.com, Inc.", "Amazon"], ["The Boeing Company", "Boeing"], ["NVIDIA Corporation", "Nvidia"], ["Lion Finance Group PLC", "Lion Finance Group"], ["ASML HOLDING NV", "ASML Holding"],
    ["BEST BUY CO INC", "Best Buy"], ["LAS VEGAS SANDS CORP", "Las Vegas Sands"], ["RIO TINTO PLC", "Rio Tinto"], ["ENI SPA", "Eni"], ["UNITEDHEALTH GROUP INC", "UnitedHealth Group"], ["PEPSICO INC", "PepsiCo"],
    ["CBRE GROUP, INC.", "CBRE Group"], ["MARSH & MCLENNAN COMPANIES, INC.", "Marsh & McLennan"], ["MOODYS CORP /DE/", "Moody’s"], ["DILLARD'S, INC.", "Dillard’s"], ["ICICI BANK LTD", "ICICI Bank"],
    ["NEWS CORP", "News Corp"], ["SOUTHERN CO", "Southern Company"], ["INTERPUBLIC GROUP OF COMPANIES, INC.", "Interpublic Group of Companies"], ["MERCK KGAA", "Merck KGaA"],
    ["TOYOTA MOTOR CORP/", "Toyota Motor"], ["VERTEX PHARMACEUTICALS INC / MA", "Vertex Pharmaceuticals"], ["Rivian Automotive, Inc. / DE", "Rivian Automotive"], ["US BANCORP \\DE\\", "US Bancorp"], ["Siemens Energy AG/ADR", "Siemens Energy"],
    ["AMERICA MOVIL SAB DE CV/", "America Movil"], ["CRH PUBLIC LTD CO", "CRH"], ["GENMAB A/S", "Genmab"], ["NOVO NORDISK A S", "Novo Nordisk"], ["DEUTSCHE BANK AKTIENGESELLSCHAFT", "Deutsche Bank"],
    ["COCA-COLA EUROPACIFIC PARTNERS plc", "Coca-Cola Europacific Partners"], ["SCHWAB CHARLES CORP", "Charles Schwab"], ["HORTON D R INC /DE/", "D.R. Horton"], ["HUNT J B TRANSPORT SERVICES INC", "J.B. Hunt Transport Services"],
    ["Cars.com Inc.", "Cars.com"], ["monday.com Ltd.", "monday.com"], ["JD.com, Inc.", "JD.com"], ["CREDITRISKMONITOR COM INC", "Creditriskmonitor.com"], ["CULLEN/FROST BANKERS, INC.", "Cullen/Frost Bankers"], ["PACKAGING CORP OF AMERICA", "Packaging Corp of America"],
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
  const finds = (typed: string, legal: string) => queriesOf(typed).some((query) => ` ${legal.toUpperCase().replace(/[^A-Z0-9]+/g, " ").trim()}`.includes(` ${query}`));
  it.each([["Boeing", "BOEING CO"], ["boeing co", "BOEING CO"], ["Procter & Gamble", "PROCTER & GAMBLE Co"], ["McDonald’s", "MCDONALDS CORP"], ["McDonald's", "MCDONALDS CORP"], ["Coca-Cola", "COCA COLA CO"], ["Amazon", "AMAZON COM INC"],
    ["O’Reilly", "O REILLY AUTOMOTIVE INC"], ["O'Reilly", "O REILLY AUTOMOTIVE INC"], ["Dillard's", "DILLARD'S, INC."], ["Dillards", "DILLARDS INC"], ["ExxonMobil", "EXXON MOBIL CORP"], ["Exxon", "EXXON MOBIL CORP"], ["Charles Schwab", "SCHWAB CHARLES CORP"], ["charles s", "SCHWAB CHARLES CORP"], ["Estée Lauder", "ESTEE LAUDER COMPANIES INC"],
    ["D.R. Horton", "HORTON D R INC /DE/"], ["DR Horton", "HORTON D R INC /DE/"], ["J.B. Hunt", "HUNT J B TRANSPORT SERVICES INC"], ["J.B. Hunt Transport", "HUNT J B TRANSPORT SERVICES INC"]])("%s in %s", (typed, legal) => expect(finds(typed, legal)).toBe(true));
  it("every name of the list of exceptions finds the spelling it came from", () => {
    expect(Object.entries(EXCEPTIONS).filter(([listed, shown]) => !finds(shown, listed)).map(([, shown]) => shown)).toEqual([]);
  });
  it("one form is one question; nothing typed, or no text, asks nothing", () => {
    expect([queriesOf("boeing"), queriesOf("O'Re"), queriesOf(" '’ "), queriesOf(null)]).toEqual([["BOEING"], ["ORE", "O RE"], [], []]);
  });
});
