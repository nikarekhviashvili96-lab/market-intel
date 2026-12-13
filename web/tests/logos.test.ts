// Which logo a ticker gets (owner, 2026-12-11): the company's website's, else its fund issuer's, else FMP's for a US
// ticker only, else none (the initials badge) — never a picture that cannot be tied to the company.
import { describe, expect, it } from "vitest";
import { domainOf, initialsOf, sourceInitials, isAllowedImage, isLogoShape, issuerDomain, logoProfileOf, logoSources } from "@/lib/logos";

describe("logoSources", () => {
  it("a company with a website: its domain's logo first, FMP after it for a US ticker", () => {
    expect(logoSources("MSFT", { website: "https://www.microsoft.com" })).toEqual([
      { src: "https://logos.hunter.io/microsoft.com", source: "website" },
      { src: "https://financialmodelingprep.com/image-stock/MSFT.png", source: "fmp" },
    ]);
  });

  it("BGEO.L: its website's logo only — never FMP's picture for a non-US ticker", () => {
    expect(logoSources("BGEO.L", { website: "https://lionfinancegroup.uk" })).toEqual([
      { src: "https://logos.hunter.io/lionfinancegroup.uk", source: "website" },
    ]);
  });

  it("a fund: its issuer's logo (VWRA.L → Vanguard)", () => {
    expect(logoSources("VWRA.L", { fundFamily: "Vanguard Group (Ireland) Limited" })).toEqual([
      { src: "https://logos.hunter.io/vanguard.com", source: "issuer" },
    ]);
    expect(logoSources("SPY", { fundFamily: "State Street Investment Management" }).map((s) => s.source)).toEqual(["issuer", "fmp"]);
  });

  it("nothing that ties it: FMP for a US ticker, none (the initials) for any other", () => {
    expect(logoSources("AAPL")).toEqual([{ src: "https://financialmodelingprep.com/image-stock/AAPL.png", source: "fmp" }]);
    expect(logoSources("BRK-B").map((s) => s.source)).toEqual(["fmp"]);
    expect(logoSources("BGEO.L")).toEqual([]);
    expect(logoSources("7203.T", { website: null, fundFamily: "Some Unknown Asset Manager" })).toEqual([]);
    expect(logoSources("^FTSE")).toEqual([]);
  });

  it("every source is a host the image route allows", () => {
    for (const s of [...logoSources("MSFT", { website: "microsoft.com", fundFamily: "iShares" })]) expect(isAllowedImage(s.src)).toBe(true);
  });
});

describe("domainOf and issuerDomain", () => {
  it.each([
    ["https://www.microsoft.com", "microsoft.com"],
    ["http://WWW.TBCBankGroup.com/en/", "tbcbankgroup.com"],
    ["lionfinancegroup.uk", "lionfinancegroup.uk"],
    ["https://investors.example.co.uk/path?x=1", "investors.example.co.uk"],
  ])("%s → %s", (site, domain) => expect(domainOf(site)).toBe(domain));

  it.each([null, "", "localhost", "javascript:alert(1)", "ftp://files.example.com", "https://exa mple.com"])("refuses %j", (site) =>
    expect(domainOf(site as string | null)).toBeNull(),
  );

  it("maps known fund families to their issuer, others to none", () => {
    expect(issuerDomain("iShares")).toBe("ishares.com");
    expect(issuerDomain("BlackRock Asset Management Ireland - ETF")).toBe("ishares.com");
    expect(issuerDomain("Invesco")).toBe("invesco.com");
    expect(issuerDomain("Acme Capital")).toBeNull();
    expect(issuerDomain(null)).toBeNull();
  });
});

describe("initialsOf", () => {
  it.each([
    ["BGEO.L", "Lion Finance Group PLC", "LF"],
    ["MSFT", "Microsoft Corporation", "MI"],
    ["VWRA.L", "Vanguard FTSE All-World UCITS ETF USD Accumulation", "VF"],
    ["BGEO.L", "", "BG"],
    ["^FTSE", null, "FT"],
    ["V", "V", "V"],
  ])("%s / %j → %s", (ticker, name, out) => expect(initialsOf(ticker, name)).toBe(out));
});

describe("logoProfileOf — one profile for every page (Watchlist, Portfolios, Overview, the company page)", () => {
  it("the registry row's profile first, the newest quote's when the row has none, else empty", () => {
    expect(logoProfileOf({ website: null, fund_family: "Vanguard Group (Ireland) Limited" }, { website: "https://x.example", fundFamily: null }))
      .toEqual({ website: null, fundFamily: "Vanguard Group (Ireland) Limited" });
    expect(logoProfileOf({ website: null, fund_family: null }, { website: "https://lionfinancegroup.uk", fundFamily: null }))
      .toEqual({ website: "https://lionfinancegroup.uk", fundFamily: null });
    expect(logoProfileOf(undefined, null)).toEqual({ website: null, fundFamily: null });
  });

  it("the same ticker gets the same pictures wherever its row is read", () => {
    const row = { website: "https://www.asml.com", fund_family: null };
    expect(logoSources("ASML.AS", logoProfileOf(row))).toEqual(logoSources("ASML.AS", logoProfileOf(row, { website: null })));
    expect(logoSources("ASML.AS", logoProfileOf(row))).toEqual([{ src: "https://logos.hunter.io/asml.com", source: "website" }]);
  });
});

describe("isLogoShape — a mark, not a photo or a banner (sizes measured 2026-12-12)", () => {
  it("square or nearly: a logo", () => {
    for (const [w, h] of [[32, 32], [128, 128], [300, 300], [512, 460], [250, 250]]) expect(isLogoShape(w, h)).toBe(true);
  });
  it("Hunter's 16x16 blank placeholder (GOOG's abc.xyz, D-066): not a logo, the next source is tried", () => {
    for (const [w, h] of [[16, 16], [1, 1], [24, 20]]) expect(isLogoShape(w, h)).toBe(false);
  });
  it("Hunter's photos and wordmarks, FMP's banner: skipped (ASML.AS, JNJ, SPDR, BGEO.L)", () => {
    for (const [w, h] of [[1024, 767], [1024, 576], [1024, 557], [128, 67], [128, 35]]) expect(isLogoShape(w, h)).toBe(false);
  });
});

describe("sourceInitials (SPEC-0016 REQ-1643)", () => {
  it.each([
    ["SRB", "SR"],
    ["FDIC", "FD"],
    ["World Bank", "WB"],
    ["Fed", "FE"],
    ["MIT Technology Review", "MT"],
  ])("%s → %s", (name, letters) => {
    expect(sourceInitials(name)).toBe(letters);
  });
});
