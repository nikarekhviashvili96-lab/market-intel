// SPEC-0013 REQ-1314: the pager — 10 a page, the numbers shown, and a page number from the address kept in range.
import { describe, expect, it } from "vitest";
import { PAGE_SIZE, pageCount, pageList, pageOf, pageSlice } from "@/lib/pager";

describe("pager", () => {
  it("cuts the list into pages of ten", () => {
    const items = Array.from({ length: 23 }, (_, i) => i + 1);
    expect(PAGE_SIZE).toBe(10);
    expect(pageCount(items.length)).toBe(3);
    expect(pageSlice(items, 1)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(pageSlice(items, 3)).toEqual([21, 22, 23]);
    expect(pageCount(0)).toBe(1);
  });

  it("shows every page when there are seven or fewer", () => {
    expect(pageList(1, 1)).toEqual([1]);
    expect(pageList(3, 7)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it("shows the first, the last and the neighbours, with … for a longer gap", () => {
    expect(pageList(1, 12)).toEqual([1, 2, 3, 4, 5, "…", 12]);
    expect(pageList(5, 12)).toEqual([1, "…", 4, 5, 6, "…", 12]);
    expect(pageList(6, 12)).toEqual([1, "…", 5, 6, 7, "…", 12]);
    expect(pageList(12, 12)).toEqual([1, "…", 8, 9, 10, 11, 12]);
    expect(pageList(4, 12)).toEqual([1, 2, 3, 4, 5, "…", 12]);
  });

  it("never shows … for a single missing page", () => {
    expect(pageList(3, 8)).toEqual([1, 2, 3, 4, 5, "…", 8]);
    expect(pageList(5, 9)).toEqual([1, "…", 4, 5, 6, "…", 9]);
    for (let pages = 1; pages <= 30; pages++) {
      for (let page = 1; page <= pages; page++) {
        const list = pageList(page, pages);
        expect(list).toContain(page);
        list.forEach((x, i) => {
          if (x === "…") expect((list[i + 1] as number) - (list[i - 1] as number)).toBeGreaterThan(2);
        });
      }
    }
  });

  it("reads the page from the address and keeps it in range", () => {
    expect(pageOf(undefined, 5)).toBe(1);
    expect(pageOf("3", 5)).toBe(3);
    expect(pageOf("9", 5)).toBe(5);
    expect(pageOf("0", 5)).toBe(1);
    expect(pageOf("x", 5)).toBe(1);
    expect(pageOf(["2", "4"], 5)).toBe(2);
    expect(pageOf("2", 0)).toBe(1);
  });
});
