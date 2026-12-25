// SPEC-0023 AC-2304 — "open" or "closed" beside the city times: only from the kept calendar (docs/domain/market-hours.md),
// no word for a market or a date it does not cover. Every holiday and early close of the domain file is written out here
// a second time, so a slip in either list fails.
import { describe, expect, it } from "vitest";
import { calendarDue, CALENDARS, marketWord } from "@/lib/market-hours";

const NY_HOLIDAYS = [
  "2026-01-01", "2026-01-19", "2026-02-16", "2026-04-03", "2026-05-25", "2026-06-19", "2026-07-03", "2026-09-07", "2026-11-26", "2026-12-25",
  "2027-01-01", "2027-01-18", "2027-02-15", "2027-03-26", "2027-05-31", "2027-06-18", "2027-07-05", "2027-09-06", "2027-11-25", "2027-12-24",
  "2028-01-17", "2028-02-21", "2028-04-14", "2028-05-29", "2028-06-19", "2028-07-04", "2028-09-04", "2028-11-23", "2028-12-25",
];
const NY_EARLY = ["2026-11-27", "2026-12-24", "2027-11-26", "2028-07-03", "2028-11-24"];
const LONDON_HOLIDAYS = [
  "2026-12-25", "2026-12-28",
  "2027-01-01", "2027-03-26", "2027-03-29", "2027-05-03", "2027-05-31", "2027-08-30", "2027-12-27", "2027-12-28",
  "2028-01-03", "2028-04-14", "2028-04-17", "2028-05-01", "2028-05-29", "2028-08-28", "2028-12-25", "2028-12-26",
];
const LONDON_EARLY = ["2026-12-24", "2026-12-31", "2027-12-24", "2027-12-31", "2028-12-22", "2028-12-29"];
const at = (iso: string) => new Date(iso);

describe("New York", () => {
  it.each(NY_HOLIDAYS)("is closed all day on the holiday %s", (d) => {
    for (const t of ["15:00", "17:00", "19:30"]) expect(marketWord("New York", at(`${d}T${t}:00Z`))).toBe("closed");
  });
  it.each(NY_EARLY)("closes at 13:00 on %s", (d) => {
    const utc = d === "2028-07-03" ? 17 : 18; // 13:00 in New York: summer time on 3 July only
    expect(marketWord("New York", at(`${d}T${utc - 1}:59:00Z`))).toBe("open");
    expect(marketWord("New York", at(`${d}T${utc}:00:00Z`))).toBe("closed");
  });
  it("opens at 9:30 and closes at 16:00 on an ordinary day, winter and summer", () => {
    const winter = (t: string) => marketWord("New York", at(`2027-01-12T${t}:00Z`));
    expect([winter("14:29"), winter("14:30"), winter("20:59"), winter("21:00")]).toEqual(["closed", "open", "open", "closed"]);
    const summer = (t: string) => marketWord("New York", at(`2027-07-13T${t}:00Z`));
    expect([summer("13:29"), summer("13:30"), summer("19:59"), summer("20:00")]).toEqual(["closed", "open", "open", "closed"]);
  });
  it("is closed on a weekend", () => expect(marketWord("New York", at("2027-01-16T16:00:00Z"))).toBe("closed"));
});

describe("London", () => {
  it.each(LONDON_HOLIDAYS)("is closed all day on %s", (d) => {
    for (const t of ["09:00", "11:00", "14:00"]) expect(marketWord("London", at(`${d}T${t}:00Z`))).toBe("closed");
  });
  it.each(LONDON_EARLY)("closes at 12:30 on %s", (d) => {
    expect(marketWord("London", at(`${d}T12:29:00Z`))).toBe("open");
    expect(marketWord("London", at(`${d}T12:30:00Z`))).toBe("closed");
  });
  it("opens at 8:00 and closes at 16:30", () => {
    const t = (x: string) => marketWord("London", at(`2027-01-12T${x}:00Z`));
    expect([t("07:59"), t("08:00"), t("16:29"), t("16:30")]).toEqual(["closed", "open", "open", "closed"]);
  });
});

describe("no word", () => {
  it("past the table's end and before its start", () => {
    expect(marketWord("New York", at("2029-01-03T16:00:00Z"))).toBeNull();
    expect(marketWord("London", at("2029-01-03T12:00:00Z"))).toBeNull();
    expect(marketWord("London", at("2026-12-23T12:00:00Z"))).toBeNull(); // the page read lists no earlier day
    expect(marketWord("New York", at("2025-12-30T16:00:00Z"))).toBeNull();
  });
  it("for a market without a table", () => expect(marketWord("Tbilisi", at("2027-01-12T09:00:00Z"))).toBeNull());
});

describe("the tables", () => {
  it("hold exactly the days of the domain file", () => {
    expect([...CALENDARS["New York"]!.closed]).toEqual(NY_HOLIDAYS);
    expect(Object.keys(CALENDARS["New York"]!.early)).toEqual(NY_EARLY);
    expect([...CALENDARS.London!.closed]).toEqual(LONDON_HOLIDAYS);
    expect(Object.keys(CALENDARS.London!.early)).toEqual(LONDON_EARLY);
  });
  it("the reminder: due from 1 October of the last year entered", () => {
    expect(calendarDue("2028-12-31", "2028-09-30")).toBe(false);
    expect(calendarDue("2028-12-31", "2028-10-01")).toBe(true);
  });
  it("is not due today — if this fails, enter the next year (docs/domain/market-hours.md says how)", () => {
    const today = new Date().toISOString().slice(0, 10);
    for (const [market, c] of Object.entries(CALENDARS)) expect(calendarDue(c!.to, today), market).toBe(false);
  });
});
