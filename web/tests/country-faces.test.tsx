// D-742: the photos and the flags of the country pages (web/public/country, web/public/flags) against their list of
// licences, docs/domain/country-photos-and-flags.md, and the same facts for the pages, lib/country-faces.json; what is
// drawn of them. The pages themselves are measured in the browser: e2e/country-faces.spec.ts.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SectionTabList } from "@/app/components/AppNav";
import FlagMark from "@/app/components/FlagMark";
import { PageTitle } from "@/app/components/PageTitle";
import { BandCredit } from "@/app/components/PhotoCredits";
import { bandCreditOf, bandOf, flagOf, flagsOf } from "@/lib/country-faces";
import faces from "@/lib/country-faces.json";
import { COUNTRIES, COUNTRY_TABS } from "@/lib/economy/countries";
import { config } from "@/proxy";

vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({}) }));
afterEach(cleanup);

const PUBLIC = path.resolve(__dirname, "../public");
const slugs = COUNTRIES.map((c) => c.slug);
const list = faces as Record<string, (typeof faces)["georgia"]>;
const codes = slugs.map((s) => list[s].code);
const bytes = (...at: string[]) => readFileSync(path.join(PUBLIC, ...at));
const sha = (...at: string[]) => createHash("sha256").update(bytes(...at)).digest("hex");

/** What makes an SVG more than a drawing: code, a handler, a link out, a foreign page, a picture or a style that loads. */
const NOT_A_DRAWING = /<\s*(?:script|foreignObject|image|iframe|a|animate|set)\b|\son\w+\s*=|(?:href|src)\s*=\s*["'](?!#)|@import|url\(\s*["']?(?!#)|<!(?:DOCTYPE|ENTITY)|javascript:/i;

describe("the files and their list", () => {
  const doc = readFileSync(path.resolve(__dirname, "../../docs/domain/country-photos-and-flags.md"), "utf-8").split("\n").filter((l) => /^\| `/.test(l));

  // the flags of all other countries belong to Research: tests/research-countries.test.tsx
  it("every country has a photo in two sizes and a flag, and there is no other photo", () => {
    expect(Object.keys(list).sort()).toEqual([...slugs].sort());
    expect(readdirSync(path.join(PUBLIC, "country")).sort()).toEqual(codes.flatMap((c) => [`${c}-narrow.webp`, `${c}-wide.webp`]).sort());
    expect(readdirSync(path.join(PUBLIC, "flags"))).toEqual(expect.arrayContaining(codes.map((c) => `${c}.svg`)));
  });

  it("each file is the one the list names, with its page, author and licence in docs/domain", () => {
    expect(doc).toHaveLength(2 * slugs.length);
    for (const s of slugs) {
      const { code, photo, flag } = list[s];
      expect([sha("country", `${code}-wide.webp`), sha("country", `${code}-narrow.webp`), sha("flags", `${code}.svg`)], s).toEqual([photo.sha256.wide, photo.sha256.narrow, flag.sha256]);
      const [ofPhoto, ofFlag] = doc.filter((l) => l.startsWith(`| \`${code}\` |`));
      for (const part of [s, photo.shows, photo.page, photo.author, photo.licence, photo.date, photo.changes]) expect(ofPhoto, s).toContain(part);
      for (const part of [flag.page, flag.licence]) expect(ofFlag, s).toContain(part);
    }
  });

  it("only licences that allow this use, and a credit for each that asks for one", () => {
    for (const s of slugs) {
      const { photo, flag } = list[s];
      expect(photo.licence, s).toMatch(/^(?:CC0 1\.0|Public domain|CC BY [234]\.0)$/);
      expect(flag.licence, s).toBe("Public domain");
      expect(photo.credit_needed, s).toBe(photo.licence.startsWith("CC BY"));
      const { container } = render(<BandCredit slug={s} />);
      expect(container.textContent, s).toBe(photo.credit_needed ? `Photo at the top of the page, cropped: ${photo.licence} by ${photo.author}.` : "");
      expect([...container.querySelectorAll("a")].map((a) => a.getAttribute("href")), s).toEqual(photo.credit_needed ? [photo.licence_url, photo.page] : []);
      cleanup();
    }
    expect(bandCreditOf("atlantis")).toBeUndefined();
  });

  it("none is heavy: a phone's photo 40 KB, a wide one 110 KB, a flag 16 KB at most", () => {
    for (const c of codes) {
      expect(bytes("country", `${c}-narrow.webp`).length, c).toBeLessThanOrEqual(40_000);
      expect(bytes("country", `${c}-wide.webp`).length, c).toBeLessThanOrEqual(110_000);
      expect(bytes("flags", `${c}.svg`).length, c).toBeLessThanOrEqual(16_000);
    }
  });

  it("a flag is a drawing and nothing else", () => {
    for (const c of codes) expect(NOT_A_DRAWING.exec(bytes("flags", `${c}.svg`).toString("utf-8"))?.[0], c).toBeUndefined();
    // the check itself
    const bad = ["<script>x</script>", '<svg onload="x()">', '<use xlink:href="https://x.test/a.svg#b"/>', '<use href="//x.test"/>', "<foreignObject/>", '<image href="#a"/>', "<style>@import 'a'</style>", "<style>a{fill:url(https://x.test)}</style>", '<!DOCTYPE svg [<!ENTITY a "b">]>'];
    for (const b of bad) expect(NOT_A_DRAWING.test(b), b).toBe(true);
    expect(NOT_A_DRAWING.test('<path clip-path="url(#t)"/><use xlink:href="#s"/>')).toBe(false);
  });

  it("the files are answered without the sign-in check, like the site's other pictures; the pages are not", () => {
    const matcher = new RegExp(`^${config.matcher[0]}$`);
    for (const c of codes) for (const f of [`/country/${c}-wide.webp`, `/country/${c}-narrow.webp`, `/flags/${c}.svg`]) expect(matcher.test(f), f).toBe(false);
    for (const s of slugs) expect(matcher.test(`/economy/${s}`), s).toBe(true);
  });
});

describe("what is drawn", () => {
  it("a flag: an image file with its size, silent, never inline", () => {
    render(<FlagMark flag={flagOf("kazakhstan")!} height={14} />);
    const img = screen.getByTestId("flag");
    expect(img.tagName).toBe("IMG");
    expect(["src", "alt", "aria-hidden", "width", "height"].map((a) => img.getAttribute(a))).toEqual(["/flags/kz.svg", "", "true", "28", "14"]);
  });

  it("a row of tabs: a flag before each country, none on the group's tab, the names unchanged", () => {
    const tabs = [...COUNTRY_TABS, ["/economy/emerging-markets", "Emerging Markets"], ["/news/georgia", "Georgia news"]] as const;
    render(<SectionTabList path={null} label="Economy" tabs={tabs} flags={flagsOf(tabs)} />);
    expect(screen.getAllByRole("link").map((a) => [a.textContent, a.querySelector("img")?.getAttribute("src") ?? null])).toEqual([
      ["Georgia", "/flags/ge.svg"], ["United States", "/flags/us.svg"], ["Euro area", "/flags/ea.svg"], ["United Kingdom", "/flags/gb.svg"], ["Japan", "/flags/jp.svg"], ["Emerging Markets", null], ["Georgia news", null],
    ]);
    for (const [, name] of tabs) expect(screen.getByRole("link", { name })).toBeTruthy();
  });

  it("the title with a band: the photo behind the title alone; a phone's file by itself, the wide one from 640 px", () => {
    render(<PageTitle title="Japan" band={bandOf("japan")} right={<nav aria-label="Economy">tabs</nav>} />);
    const band = screen.getByTestId("country-band");
    expect(band.textContent).toBe("Japan");
    expect(band.querySelector("source")!.getAttribute("srcset")).toBe("/country/jp-wide.webp");
    expect(band.querySelector("source")!.getAttribute("media")).toBe("(min-width: 640px)");
    expect(band.querySelector("img")!.getAttribute("src")).toBe("/country/jp-narrow.webp");
    expect(band.querySelector("img")!.getAttribute("alt")).toBe("");
    expect(screen.getByRole("navigation", { name: "Economy" })).toBeTruthy();
    expect(screen.queryAllByRole("img"), "nothing for a screen reader").toEqual([]);
    cleanup();
    render(<PageTitle title="News" />);
    expect(screen.queryByTestId("country-band"), "no other page has one").toBeNull();
  });
});
