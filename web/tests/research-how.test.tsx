// "How it works" beside the title Research (the owner's order of 2026-12-30, A3): closed when the page opens, a press opens
// it and another closes it; short; its agents and numbers are those of lib/research-how.json, which tests/test_research_how.py
// holds equal to the settings of the run and to research.yml.
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import HowItWorks from "@/app/components/research/HowItWorks";
import HowText, { AGENTS } from "@/app/components/research/HowText";
import { PARTIAL, PRESS_ONLY } from "@/lib/research";
import facts from "@/lib/research-how.json";
import { BANKING } from "@/lib/research-request";
import { STAGES } from "@/lib/research-stages";

let usual: number | null; // null: the site does not answer
beforeEach(() => {
  usual = 45;
  vi.stubGlobal("fetch", vi.fn(async () => (usual === null ? Promise.reject(new Error("down")) : Response.json({ usual }))));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const show = (day = "2026-12-31") =>
  render(
    <HowItWorks title="Research">
      <HowText day={day} usual={45} />
    </HowItWorks>,
  );
const button = () => screen.getByRole("button", { name: "How it works" });
const press = () => act(async () => { fireEvent.click(button()); });
const said = () => screen.getByTestId("research-how").textContent!;

describe("the button", () => {
  it("is closed at first, opens the text under the title and closes it again, and asks nothing while closed", async () => {
    show();
    expect(screen.getByRole("heading", { level: 1 }).textContent, "the button is no part of the title").toBe("Research");
    expect(button().getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByTestId("research-how")).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
    await press();
    expect(button().getAttribute("aria-expanded")).toBe("true");
    expect(document.getElementById(button().getAttribute("aria-controls")!)).toBe(screen.getByRole("region", { name: "How it works" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    await press();
    expect(button().getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByTestId("research-how")).toBeNull();
  });
});

describe("the text", () => {
  it("has below 350 words and none of the builders' own", async () => {
    show();
    await press();
    const pieces: string[] = [];
    const walk = document.createTreeWalker(screen.getByTestId("research-how"), NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) if (!walk.currentNode.parentElement!.closest(".sr-only")) pieces.push(walk.currentNode.textContent!); // what a reader sees
    expect(pieces.join(" ").split(/\s+/).filter((word) => /[\p{L}\d]/u.test(word)).length).toBeLessThan(350);
    expect(said()).not.toMatch(/\b(sessions?|tokens?|schemas?|JSON|workflow|prompts?|undefined|NaN)\b/i);
  });

  it("names every agent of the run once, in its order, with its number, its task and what it hands on", async () => {
    show();
    await press();
    expect(Object.keys(AGENTS), "an agent without words, or words without an agent").toEqual(facts.agents.map(({ key }) => key));
    const rows = within(screen.getByTestId("research-how-agents")).getAllByRole("listitem");
    expect(rows.map((row) => row.querySelector("h4")!.textContent)).toEqual(
      ["Lead researcher", "Readers 1 to 5", "Lead researcher again", "Second-round readers 1 and 2", "Last reader", "Reviewers 1 to 3", "Editor"]);
    for (const row of rows) expect(row.textContent).toMatch(/Hands on: ./);
  });

  it("the picture has the steps of the live card, from the question to the report", async () => {
    show();
    await press();
    const steps = within(screen.getByRole("list", { name: "The steps of a report" })).getAllByRole("listitem");
    expect(steps.map((step) => step.querySelector("strong")!.textContent)).toEqual(["Your question", ...STAGES.map((s) => s.label)]);
  });

  it("the words it explains are those a report shows", async () => {
    show();
    await press();
    const terms = screen.getAllByRole("term").map((term) => term.textContent);
    for (const word of [PARTIAL, PRESS_ONLY, "Not covered", "Calculated"]) expect(terms).toContain(word);
  });

  it("what is calculated, and in which report: taken from the code that calculates, never that there is none", async () => {
    show();
    await press();
    expect(facts.calculated.length).toBeGreaterThan(0);
    expect(said()).toContain(`By our program, in “${BANKING}”: ${facts.calculated.join(", ")}.`);
    expect(said()).not.toMatch(/has none/);
  });

  it("how many reports a day: today's number, and the later one only while it is another", async () => {
    show(facts.last_day_of_more);
    await press();
    expect(said()).toContain(`Up to ${facts.more_reports_a_day} today, ${facts.reports_a_day} a day after January 2, 2027.`);
    cleanup();
    show("2027-01-03");
    await press();
    expect(said()).toContain(`Up to ${facts.reports_a_day}. Failed`);
    expect(said()).not.toContain("2027");
  });

  it("the usual time is the one the card shows, read when the text opens; without an answer the first one stays", async () => {
    usual = 70;
    show();
    await press();
    expect(said()).toContain("Usually about 70 minutes");
    cleanup();
    usual = null;
    show();
    await press();
    expect(said()).toContain("Usually about 45 minutes");
  });
});
