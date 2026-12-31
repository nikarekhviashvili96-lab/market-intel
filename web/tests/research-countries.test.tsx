// The countries of Research (the owner's order of 2026-12-30, part 1, points 7 and 8): the list and its flags, how a name is
// found, the field, and the name of an old report. Pages are measured in the browser: e2e/research-country.spec.ts.
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import CountryField from "@/app/components/research/CountryField";
import ReportView from "@/app/components/research/ReportView";
import ResearchForm from "@/app/components/research/ResearchForm";
import { parseReportBody, parseRequest, requestTitle } from "@/lib/research";
import { countryMeant, countryNamed, searchCountries } from "@/lib/research-countries";
import list from "@/lib/research-countries.json";
import { CHOOSE_COUNTRY, NO_COUNTRY, readRequest } from "@/lib/research-request";

vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({ refresh: () => {}, push: () => {} }) }));
afterEach(cleanup);

const FLAGS = path.resolve(__dirname, "../public/flags");
const rows = list as [string, number, string, string, ...string[]][];
const names = (typed: string) => searchCountries(typed).map((c) => c.name);
/** Each of these begins another country's name ("Austra" Australia, "Sain" St. Lucia), and that one is suggested. */
const LOST = ["Austra", "ავსტრა", "Sain", "ლიბა", "Mala", "მალა", "მალაი"];
const plain = (name: string) => name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

describe("the list", () => {
  it("every country once, no name with two owners, and the two unions are in it", () => {
    expect(rows).toHaveLength(211);
    expect(new Set(rows.map(([code]) => code)).size).toBe(211);
    const owner = new Map<string, string>();
    for (const [code, , ...all] of rows) for (const name of all) {
      expect(owner.get(plain(name)) ?? code, name).toBe(code);
      owner.set(plain(name), code);
    }
    expect(["Euro area", "European Union"].map((n) => countryNamed(n)?.flag.code)).toEqual(["ea", "eu"]);
  });

  it("a flag for each and no other file: a drawing, of the proportion the list says", () => {
    const NOT_A_DRAWING = /<\s*(?:script|foreignObject|image|iframe|a|animate|set)\b|\son\w+\s*=|(?:href|src)\s*=\s*["'](?!#)|@import|url\(\s*["']?(?!#)|<!(?:DOCTYPE|ENTITY)|javascript:/i;
    expect(readdirSync(FLAGS).sort()).toEqual(rows.map(([code]) => `${code}.svg`).sort());
    for (const [code, ratio] of rows) {
      const svg = readFileSync(path.join(FLAGS, `${code}.svg`), "utf-8");
      expect(NOT_A_DRAWING.exec(svg)?.[0], code).toBeUndefined();
      const box = /viewBox="([^"]+)"/.exec(svg)?.[1].split(/[\s,]+/).map(Number);
      if (box) expect(Math.abs(box[2] / box[3] - ratio), code).toBeLessThan(0.01);
    }
    // five coats of arms are heavy; nothing heavier comes in unseen
    expect(rows.map(([code]) => code).filter((code) => statSync(path.join(FLAGS, `${code}.svg`)).size > 60_000).sort()).toEqual(["bo", "es", "mx", "rs", "sv"]);
    expect(Math.max(...rows.map(([code]) => statSync(path.join(FLAGS, `${code}.svg`)).size))).toBeLessThan(185_000);
  });
});

describe("the search", () => {
  it("the owner's own examples", () => {
    expect(names("ყაზახეთი")).toEqual(["Kazakhstan"]);
    expect(names("UK")[0]).toBe("United Kingdom");
    expect(names("Turkey")).toEqual(["Türkiye"]);
    expect(names("Türkiye")).toEqual(["Türkiye"]);
    expect(names("turkiye"), "without the accent").toEqual(["Türkiye"]);
    expect(names("Kazakhtstan")).toEqual(["Kazakhstan"]);
    expect([names("Euro area")[0], names("European Union")[0], names("EU")[0]]).toEqual(["Euro area", "European Union", "European Union"]);
  });

  it("every country stands first for its own English name, its Georgian and each other name", () => {
    for (const [, , name, ...others] of rows) for (const typed of [name, name.toUpperCase(), ` ${name.toLowerCase()} `, ...others]) expect(names(typed)[0], typed).toBe(name);
  });

  it("the start of a name first, then of a later word, then inside; eight at most; nothing for nothing", () => {
    expect(names("geo")).toEqual(["Georgia"]);
    expect(names("united").slice(0, 3).sort()).toEqual(["United Arab Emirates", "United Kingdom", "United States"]);
    expect(names("ye")[0]).toBe("Yemen");
    expect(names("lanka")).toEqual(["Sri Lanka"]);
    expect(names("stan").length).toBeGreaterThan(4);
    for (const letter of "abcdefghijklmnopqrstuvwxyz") expect(names(letter).length, letter).toBeLessThanOrEqual(8);
    expect(names("s")).toHaveLength(8);
    for (const nothing of ["", "  ", "-", "the "]) expect(names(nothing), `"${nothing}"`).toEqual([]);
  });

  it("a name that several share shows all of them and is none's", () => {
    expect(names("Korea").sort()).toEqual(["North Korea", "South Korea"]);
    expect(names("კორეა").sort()).toEqual(["North Korea", "South Korea"]);
    expect(names("Congo").sort()).toEqual(["Congo - Brazzaville", "Congo - Kinshasa"]);
    expect(names("Guinea").slice(0, 3)).toEqual(["Guinea", "Guinea-Bissau", "Equatorial Guinea"]);
    expect([countryNamed("Korea"), countryMeant("Korea"), countryNamed("Congo"), countryNamed("Guinea")?.name]).toEqual([null, null, null, "Guinea"]);
  });

  it("one mistake is forgiven, two in a long name, and only when nothing holds what was typed", () => {
    for (const [typed, name] of [["Germny", "Germany"], ["Gerrmany", "Germany"], ["Gemrany", "Germany"], ["Gernany", "Germany"], ["Azerbajan", "Azerbaijan"], ["Uzbekstan", "Uzbekistan"], ["Lichtenstien", "Liechtenstein"], ["საქართელო", "Georgia"], ["Kazahst", "Kazakhstan"], ["Inia", "India"], ["Chia", "China"], ["Trinidad Tobago", "Trinidad & Tobago"]]) expect(names(typed)[0], typed).toBe(name);
    expect(names("Mali"), "a name that is there: no neighbour of its spelling").not.toContain("Malta");
    for (const none of ["Atlantis", "Zzzz", "xk", "constructor", "<script>"]) expect(names(none), none).toEqual([]);
  });

  it("names people write that the list does not: turned round, shortened, with Republic of, three common misspellings", () => {
    for (const [typed, name] of [
      ["S Korea", "South Korea"], ["S. Korea", "South Korea"], ["N Korea", "North Korea"], ["Korea, South", "South Korea"], ["Korea North", "North Korea"],
      ["Democratic Republic of Congo", "Congo - Kinshasa"], ["Lybia", "Libya"], ["Morroco", "Morocco"], ["Kirgistan", "Kyrgyzstan"],
      ["Republic of Georgia", "Georgia"], ["the Republic of Kazakhstan", "Kazakhstan"], ["Republic of the Gambia", "Gambia"],
      ["Republic of Korea", "South Korea"], ["Republic of Ireland", "Ireland"], ["Republic of the Congo", "Congo - Brazzaville"], ["Republic of China", "Taiwan"],
    ]) expect([countryNamed(typed)?.name, names(typed)[0]], typed).toEqual([name, name]);
    expect(names("Republic of Kaz")).toEqual(["Kazakhstan"]);
    expect([countryNamed("Republic of"), countryNamed("Republic of Atlantis"), names("Republic of Atlantis")]).toEqual([null, null, []]);
  });

  it("one letter left out of any name: its country is there; the few others began another name", () => {
    const lost: string[] = [];
    for (const [, , name, georgian] of rows) for (const whole of [name, georgian]) for (let i = 0; i < whole.length; i++) {
      const typed = whole.slice(0, i) + whole.slice(i + 1);
      if (typed.trim().length > 3 && !names(typed).includes(name)) lost.push(typed);
    }
    expect(lost).toEqual(LOST);
  }, 60_000); // some 3,500 searches
});

describe("only a country of the list is started", () => {
  const read = (country: string) => readRequest({ country, topic: "aml", focus: "" });
  it("the server stores the list's English name, whichever name was sent, and refuses anything else", () => {
    for (const [sent, name] of [["Kazakhstan", "Kazakhstan"], ["ყაზახეთი", "Kazakhstan"], ["UK", "United Kingdom"], ["Turkey", "Türkiye"], ["euro area", "Euro area"]]) expect(read(sent), sent).toMatchObject({ country: name });
    for (const sent of ["Kazakhtstan", "Kaz", "Korea"]) expect(read(sent), sent).toEqual({ error: CHOOSE_COUNTRY });
    for (const sent of ["Sampleland", "Atlantis", "constructor", "Georgia; Armenia"]) expect(read(sent), sent).toEqual({ error: NO_COUNTRY });
  });
});

describe("the name on an old report", () => {
  const request = (country: string) => parseRequest({ id: "00000000-0000-4000-8000-000000000601", created_at: "2026-12-30T10:00:00Z", country, topic: "aml", own_topic: null })!;
  it("is shown as the list writes it where one country is meant, else as it is stored", () => {
    for (const [stored, shown] of [["Kazakhtstan", "Kazakhstan"], ["the United Kingdom", "United Kingdom"], ["Turkey", "Türkiye"], ["Republic of Georgia", "Georgia"], ["Germny", "Germany"],
      // near two countries, or two letters away from one: nobody knows which was meant
      ["Irland", "Irland"], ["Slovania", "Slovania"], ["St. Martin", "St. Martin"], ["Moravia", "Moravia"], ["Korea", "Korea"], ["Meridia", "Meridia"], ["Kaz", "Kaz"]]) expect(requestTitle(request(stored)), stored).toBe(`${shown} — AML`);
  });

  const body = parseReportBody(JSON.parse(readFileSync(path.resolve(__dirname, "fixtures/research-report.json"), "utf-8")))!;
  const view = (country: string) => render(<ReportView report={{ id: 1, createdAt: null, request: request(country), body }} />);
  it("the report's title has the flag beside it; an unknown name no flag and no gap", () => {
    view("Kazakhtstan");
    const title = screen.getByRole("heading", { level: 1, name: "Kazakhstan — AML" });
    expect(title.parentElement!.querySelector("img")!.getAttribute("src")).toBe("/flags/kz.svg");
    cleanup();
    view("Meridia");
    expect(screen.getByRole("heading", { level: 1 }).parentElement!.children).toHaveLength(1);
  });
});

describe("the field", () => {
  function Field() {
    const [value, setValue] = useState("");
    return <CountryField value={value} onValue={setValue} className="" />;
  }
  const box = () => screen.getByRole("combobox", { name: "Country" }) as HTMLInputElement;
  const type = (value: string) => fireEvent.change(box(), { target: { value } });
  const options = () => screen.queryAllByRole("option").map((o) => o.textContent);

  it("closed until something is typed; each row a flag and the name, which is all a screen reader is told", () => {
    render(<Field />);
    fireEvent.focus(box());
    expect([options(), box().getAttribute("aria-expanded")]).toEqual([[], "false"]);
    type("უზბ");
    const row = screen.getByRole("option", { name: "Uzbekistan" });
    expect(row.querySelector("img")!.getAttribute("src")).toBe("/flags/uz.svg");
    expect(box().getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("listbox", { name: "Countries" }).id).toBe(box().getAttribute("aria-controls"));
    fireEvent.click(row);
    expect([box().value, options()]).toEqual(["Uzbekistan", []]);
    fireEvent.click(box());
    expect(options(), "a chosen country opens no list").toEqual([]);
  });

  it("Enter takes the only sensible row, never one of several, and never sends the form from an open list", () => {
    const sent = vi.fn((e: React.FormEvent) => e.preventDefault());
    render(<form onSubmit={sent}><Field /></form>);
    const enter = () => fireEvent.keyDown(box(), { key: "Enter" }); // false: the browser's own Enter, which sends, was stopped
    type("Kazakhtstan");
    expect([enter(), box().value]).toEqual([false, "Kazakhstan"]);
    type("UK");
    expect([enter(), box().value]).toEqual([false, "United Kingdom"]);
    type("Korea");
    expect([enter(), box().value, options().length]).toEqual([false, "Korea", 2]);
    fireEvent.keyDown(box(), { key: "ArrowDown" });
    const first = screen.getAllByRole("option")[0];
    expect([first.getAttribute("aria-selected"), box().getAttribute("aria-activedescendant")]).toEqual(["true", first.id]);
    fireEvent.keyDown(box(), { key: "ArrowUp" });
    expect(screen.getAllByRole("option")[1].getAttribute("aria-selected")).toBe("true");
    expect([enter(), box().value]).toEqual([false, "South Korea"]);
    type("Ger");
    fireEvent.keyDown(box(), { key: "Escape" });
    expect(options()).toEqual([]);
    expect(enter(), "closed: an ordinary field").toBe(true);
  });

  it("Enter takes a single row only for what begins its name or nearly is it; any row can still be tapped", () => {
    render(<Field />);
    const enter = (typed: string) => {
      type(typed);
      fireEvent.keyDown(box(), { key: "Enter" });
      return box().value;
    };
    for (const typed of ["Wales", "Asia", "chine", "Saba"]) {
      expect(enter(typed), typed).toBe(typed);
      expect(options(), `${typed}: one row, to be tapped`).toHaveLength(1);
      fireEvent.click(screen.getByRole("option"));
      expect(box().value).toBe(names(typed)[0]);
    }
    for (const [typed, name] of [["Kaz", "Kazakhstan"], ["ყაზ", "Kazakhstan"], ["Kazakhtstan", "Kazakhstan"], ["Azerbajan", "Azerbaijan"], ["Republic of Kaz", "Kazakhstan"], ["Holland", "Netherlands"]]) expect(enter(typed), typed).toBe(name);
  });

  it("no country: said once, in a region that is read out", () => {
    render(<Field />);
    expect(screen.getByRole("status").textContent).toBe("");
    type("Atlantis");
    expect(screen.getByRole("status").textContent).toBe(NO_COUNTRY);
    type("");
    expect(screen.getByRole("status").textContent).toBe("");
  });

  it("the form starts nothing with a name outside the list, and sends the list's name", async () => {
    const start = vi.fn((asked: { country: string }) => Promise.resolve(asked.country && null));
    render(<ResearchForm refusal={null} usual={45} busy={false} onStart={start} />);
    fireEvent.change(screen.getByRole("combobox", { name: "Topic" }), { target: { value: "AML" } });
    const form = screen.getByTestId("research-form");
    for (const [typed, says] of [["Atlantis", NO_COUNTRY], ["Kazakhtstan", CHOOSE_COUNTRY]]) {
      type(typed);
      fireEvent.submit(form);
      expect(within(form).getByRole("alert").textContent).toBe(says);
    }
    expect(start).not.toHaveBeenCalled();
    type("ყაზახეთი");
    fireEvent.submit(form);
    await vi.waitFor(() => expect(start).toHaveBeenCalledWith({ country: "Kazakhstan", topic: "AML", focus: "" }));
  });
});
