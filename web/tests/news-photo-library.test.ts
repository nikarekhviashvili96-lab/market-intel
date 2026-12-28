// D-739, point 2: our photo library (web/public/news) against its list of licences, docs/domain/news-photos.md, and the
// same facts for the pages' credit line, lib/news-photos.json.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import photos from "@/lib/news-photos.json";
import { creditsOf, PER_TOPIC, PHOTO_TOPICS, type PhotoTopic } from "@/lib/topic-photo";

describe("the library", () => {
  const PUBLIC = path.resolve(__dirname, "../public/news");
  const list = photos as Record<string, { author: string; page: string; licence: string; licence_url: string; changes: string; credit_needed: boolean; sha256: { small: string; large: string } }>;
  const names = PHOTO_TOPICS.flatMap((t: PhotoTopic) => Array.from({ length: PER_TOPIC }, (_, i) => `${t}-${i + 1}`)).sort();
  const doc = () => readFileSync(path.resolve(__dirname, "../../docs/domain/news-photos.md"), "utf-8").split("\n").filter((l) => /^\| `/.test(l));

  it("six photos for each topic, in both sizes, and no other file", () => {
    for (const size of ["small", "large"]) expect(readdirSync(path.join(PUBLIC, size)).sort(), size).toEqual(names.map((n) => `${n}.webp`));
    expect(Object.keys(list).sort()).toEqual(names);
  });
  it("each file is the one the list names, in the page's list and in docs/domain", () => {
    const rows = doc();
    expect(rows.length).toBe(names.length);
    for (const n of names) {
      const row = rows.find((r) => r.startsWith(`| \`${n}\` |`)) ?? "";
      for (const part of [list[n].author, list[n].page, list[n].licence]) expect(row, n).toContain(part);
      for (const size of ["small", "large"] as const) expect(createHash("sha256").update(readFileSync(path.join(PUBLIC, size, `${n}.webp`))).digest("hex"), `${size}/${n}`).toBe(list[n].sha256[size]);
    }
  });
  it("only licences that allow this use, and a credit for each that asks for one", () => {
    for (const n of names) {
      const { licence, credit_needed } = list[n];
      expect(licence, n).toMatch(/^(?:CC0(?: 1\.0)?|Public domain.*|CC BY [234]\.\d(?: \w+)?)$/i);
      expect(credit_needed, n).toBe(/^CC BY/i.test(licence));
      expect(creditsOf([n]).length, n).toBe(credit_needed ? 1 : 0);
      expect(list[n].changes, n).toMatch(/^cropped(?: and retouched)?$/);
    }
  });
  it("no two photos are one file, and none is heavy", () => {
    expect(new Set(names.map((n) => list[n].sha256.small)).size).toBe(names.length);
    for (const n of names) {
      expect(readFileSync(path.join(PUBLIC, "small", `${n}.webp`)).length, n).toBeLessThanOrEqual(30_000);
      expect(readFileSync(path.join(PUBLIC, "large", `${n}.webp`)).length, n).toBeLessThanOrEqual(150_000);
    }
  });
});
