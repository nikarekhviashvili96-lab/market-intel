// The shared parts of the owner's order of 2026-12-26 (design/OWNER-ORDER-2026-12-26.md): the card, the page title and
// the figure. Each case names the sentence of the order it holds.
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { CARD_GRID, CardBlock } from "@/app/components/CardBlock";
import { Figure, changeTone } from "@/app/components/Figure";
import { PageTitle } from "@/app/components/PageTitle";

afterEach(cleanup);

const classes = (e: Element) => e.className.split(/\s+/);

describe("CardBlock", () => {
  // "Every block is a card: card fill, 1 px line on all four sides, radius 14, padding 20-22 px, no shadow."
  it("card fill, a 1 px line on all four sides, the panel radius, the card's padding, no shadow", () => {
    render(<CardBlock label="The lari">body</CardBlock>);
    const card = screen.getByRole("region", { name: "The lari" });
    const c = classes(card);
    for (const name of ["bg-card", "border", "rounded-panel", "p-[var(--card-pad)]", "sm:p-[var(--card-pad-wide)]", "shadow-none", "min-w-0"]) expect(c, name).toContain(name);
    // one line on all four sides: no class takes a side away or thickens one
    expect(c.filter((n) => /^(?:dark:|sm:|lg:)?border-(?:[trblxy]-)?(?:0|2|4|8|\[)/.test(n))).toEqual([]);
    expect(card.textContent).toBe("body");
  });

  // "card title 16/600"
  it("a title is an h2 in the card-title size, and names the card", () => {
    render(<CardBlock title="Exchange rates" action={<a href="#all">All</a>}>body</CardBlock>);
    const title = screen.getByRole("heading", { level: 2, name: "Exchange rates" });
    expect(classes(title)).toContain("type-card-title");
    const card = screen.getByRole("region", { name: "Exchange rates" });
    expect(card.contains(title)).toBe(true);
    expect(card.contains(screen.getByRole("link", { name: "All" }))).toBe(true);
  });

  it("without a title or a label it is a plain box, not an unnamed region", () => {
    const { container } = render(<CardBlock>body</CardBlock>);
    expect(container.querySelector("section")).toBeNull();
    expect(classes(container.firstElementChild!)).toContain("bg-card");
  });

  // "Rows inside a card are parted by a 1 px line."
  it("rows: the children are parted by a 1 px line, none above the first or below the last", () => {
    render(
      <CardBlock label="Rates" rows>
        <div>dollar</div>
        <div>euro</div>
        <div>pound</div>
      </CardBlock>,
    );
    const body = screen.getByTestId("card-rows");
    const c = classes(body);
    expect(c).toContain("divide-y");
    expect(c).toContain("divide-[var(--rule)]");
    expect(c.filter((n) => /^divide-y-/.test(n)), "the line is 1 px").toEqual([]);
    expect(body.children).toHaveLength(3);
  });

  it("without rows there is no divider", () => {
    render(<CardBlock label="Rates">x</CardBlock>);
    expect(screen.queryByTestId("card-rows")).toBeNull();
  });

  // "Gap between cards 16 px."
  it("the grid of cards has the card gap", () => {
    expect(CARD_GRID.split(/\s+/)).toContain("gap-[var(--card-gap)]");
  });

  it("a caller's classes are added, never in place of the card's own", () => {
    render(<CardBlock label="Wide" className="lg:col-span-2">x</CardBlock>);
    const c = classes(screen.getByRole("region", { name: "Wide" }));
    expect(c).toContain("lg:col-span-2");
    expect(c).toContain("rounded-panel");
  });
});

describe("PageTitle", () => {
  // "Page title 28/700"
  it("the title is the page's h1 in the page-title size", () => {
    render(<PageTitle title="Georgia" />);
    const h1 = screen.getByRole("heading", { level: 1, name: "Georgia" });
    expect(classes(h1)).toContain("type-page-title");
    expect(screen.queryByTestId("page-title-right")).toBeNull();
  });

  // "Economy's countries stand in one row to the right of the page title" / "the three cities' times on the right"
  it("the right-hand slot stands in the same row, after the title", () => {
    render(<PageTitle title="26 December 2026" right={<span>Tbilisi 10:00</span>} />);
    const h1 = screen.getByRole("heading", { level: 1 });
    const right = screen.getByTestId("page-title-right");
    expect(right.textContent).toBe("Tbilisi 10:00");
    expect(h1.compareDocumentPosition(right) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const header = h1.closest("header")!;
    expect(header.contains(right)).toBe(true);
    for (const name of ["flex", "flex-wrap", "items-center", "justify-between"]) expect(classes(header)).toContain(name);
  });

  it("a mark stands before the title", () => {
    render(<PageTitle title="Markets" mark={<svg data-testid="mark" />} />);
    const mark = screen.getByTestId("mark");
    expect(mark.compareDocumentPosition(screen.getByRole("heading", { level: 1 })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  // "No long description under a page title"
  it("has no description: the header holds the title and the right-hand slot only", () => {
    // @ts-expect-error a description is not a prop of the page title
    render(<PageTitle title="Georgia" description="A long text about the page" />);
    expect(screen.queryByText("A long text about the page")).toBeNull();
    expect(document.querySelector("header p")).toBeNull();
  });
});

describe("Figure", () => {
  // "big figure 30/600 ... meta 12"
  it("the name, the big figure and the change in one line of words", () => {
    render(<Figure label="Policy rate" value="8.00%" change={{ text: "unchanged since 10 December", sign: 0 }} tone="neutral" />);
    const figure = screen.getByTestId("figure");
    expect(screen.getByTestId("figure-label").textContent).toBe("Policy rate");
    const value = screen.getByTestId("figure-value");
    expect(value.textContent).toBe("8.00%");
    expect(classes(value)).toContain("type-figure");
    const change = screen.getByTestId("figure-change");
    expect(screen.getByTestId("figure-change-text").textContent).toBe("unchanged since 10 December");
    // review C3: no direction, no arrow and no hidden word
    expect(change.textContent).toBe("unchanged since 10 December");
    expect(classes(change)).toContain("type-meta");
    expect(figure.contains(change)).toBe(true);
  });

  // "small line beside the figure"
  it("the small line stands beside the figure, in its row", () => {
    render(<Figure label="Inflation" value="4.8%" line={<svg data-testid="spark" />} tone="neutral" />);
    const row = screen.getByTestId("figure-value").parentElement!;
    expect(row.contains(screen.getByTestId("spark"))).toBe(true);
    expect(classes(row)).toContain("flex");
  });

  // "Colour of a change: green and red only for prices of things one can own (stocks, funds, gold, portfolio)."
  it.each([
    [1, "text-up"],
    [-1, "text-down-text"],
    [0, "text-ink-2"],
  ] as const)("owned, sign %i: %s", (sign, colour) => {
    render(<Figure label="Gold" value="$2,650" change={{ text: "moved", sign }} tone="owned" />);
    const change = screen.getByTestId("figure-change");
    expect(classes(change)).toContain(colour);
    expect(change.getAttribute("data-tone")).toBe("owned");
  });

  // "Economy figures and exchange rates are neutral grey with their sign, because higher is not better there."
  it.each([1, -1, 0] as const)("neutral, sign %i: grey, never green or red, and its words (with their sign) are kept", (sign) => {
    render(<Figure label="USD/GEL" value="2.7000" change={{ text: sign < 0 ? "\u22120.4% this week" : "+0.4% this week", sign }} tone="neutral" />);
    const change = screen.getByTestId("figure-change");
    const c = classes(change);
    expect(c).toContain("text-ink-2");
    expect(c.filter((n) => /up|down/.test(n))).toEqual([]);
    expect(screen.getByTestId("figure-change-text").textContent).toBe(sign < 0 ? "\u22120.4% this week" : "+0.4% this week");
  });

  // review C3 of pull request 1: the direction rests neither on colour nor on the caller's words
  it.each([
    ["owned", 1, "\u25B2", "up"],
    ["owned", -1, "\u25BC", "down"],
    ["neutral", 1, "\u25B2", "up"],
    ["neutral", -1, "\u25BC", "down"],
  ] as const)("%s, sign %i: an arrow a screen reader does not read, and the hidden word", (tone, sign, arrow, word) => {
    render(<Figure label="Gold" value="1" change={{ text: "moved", sign }} tone={tone} />);
    const change = screen.getByTestId("figure-change");
    const mark = change.querySelector('[aria-hidden="true"]')!;
    expect(mark.textContent).toBe(arrow);
    const hidden = change.querySelector(".sr-only")!;
    expect(hidden.textContent!.trim()).toBe(word);
    expect(change.getAttribute("data-direction")).toBe(word);
  });

  // review C2 of pull request 1: an action without a title is drawn
  it("CardBlock: an action without a title is still drawn", () => {
    render(<CardBlock label="Rates" action={<a href="#all">All</a>}>body</CardBlock>);
    expect(screen.getByRole("region", { name: "Rates" }).contains(screen.getByRole("link", { name: "All" }))).toBe(true);
  });

  it("changeTone is the one place the rule lives", () => {
    expect(changeTone("owned", 1)).toBe("text-up");
    expect(changeTone("owned", -1)).toBe("text-down-text");
    expect(changeTone("owned", 0)).toBe("text-ink-2");
    for (const sign of [1, -1, 0] as const) expect(changeTone("neutral", sign)).toBe("text-ink-2");
  });

  it("no change, no empty line; a note (a date, a stale mark, a link) is kept under it", () => {
    render(
      <Figure label="Unemployment" value="13.9%" tone="neutral">
        <a href="#series">Q3 2026</a>
      </Figure>,
    );
    expect(screen.queryByTestId("figure-change")).toBeNull();
    expect(screen.getByTestId("figure").contains(screen.getByRole("link", { name: "Q3 2026" }))).toBe(true);
  });
});
