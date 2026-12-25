// SPEC-0020 REQ-2011, AC-2015 — PLAN-0011 T1: three more companies' own posts on News → AI. NVIDIA's feed is its whole
// blog, so its items pass the shared AI keyword rule before they are shown; no other source's own post is judged so.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { onAiTab } from "@/lib/ai-news";
import { categorizeItem } from "@/lib/news-category";
import { regionOf } from "@/lib/news-regions";
import { publisherDomain } from "@/lib/radar-institutions";

describe("News → AI's own sources", () => {
  it("holds the three new companies, named in the description's credit line", () => {
    const ai = regionOf("ai");
    expect(ai.sources).toEqual(["openai", "deepmind", "googleai", "mistral", "nvidia", "mittr", "arstechnica", "theverge"]);
    for (const name of ["Google", "Mistral", "NVIDIA"]) expect(ai.credit).toContain(name);
    expect(["Google", "Mistral", "NVIDIA"].map(publisherDomain)).toEqual(["blog.google", "mistral.ai", "nvidia.com"]);
  });

  it("leaves out an NVIDIA post whose title fails the AI rule, and only NVIDIA's", () => {
    expect(onAiTab({ source_id: "nvidia", title: "Ten new games to stream this week" })).toBe(false);
    expect(onAiTab({ source_id: "nvidia", title: "Building agents with open AI models" })).toBe(true);
    for (const source_id of ["googleai", "mistral", "openai", "theverge"]) {
      expect(onAiTab({ source_id, title: "Ten new games to stream this week" }), source_id).toBe(true);
    }
  });

  it("the page uses that rule for its own sources' items", () => {
    expect(readFileSync("app/news/[region]/page.tsx", "utf8")).toContain("own.items.filter(onAiTab)");
  });

  it("files a company's own post that names no topic under Models & labs", () => {
    for (const source_id of ["googleai", "mistral", "nvidia"]) {
      expect(categorizeItem({ title: "Hello from the team", source_id }, "ai"), source_id).toBe("Models & labs");
    }
  });
});
