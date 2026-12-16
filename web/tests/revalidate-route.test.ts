// ADR-0104 Decision 4 / SPEC-0016 AC-1605 — POST /api/revalidate: switched off while its secret is not set; never
// accepts a request without the right bearer value; only the fixed tag names; marks exactly the tags asked for.
import { beforeEach, describe, expect, it, vi } from "vitest";

const marked: [string, unknown][] = [];
vi.mock("next/cache", () => ({
  revalidateTag: (tag: string, profile: unknown) => void marked.push([tag, profile]),
  unstable_cache: (fn: () => unknown) => fn,
}));

import { POST } from "@/app/api/revalidate/route";

const GOOD = "the-value-set-for-this-test";
const call = (auth: string | null, body: unknown = { tags: ["digest"] }) =>
  POST(
    new Request("http://site.test/api/revalidate", {
      method: "POST",
      headers: { "content-type": "application/json", ...(auth === null ? {} : { authorization: auth }) },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );

beforeEach(() => {
  marked.length = 0;
  vi.unstubAllEnvs();
});

describe("POST /api/revalidate", () => {
  it("is switched off while the secret is not set — also for a request that carries a bearer value", async () => {
    for (const unset of [undefined, ""]) {
      vi.stubEnv("REVALIDATE_TOKEN", unset as never);
      for (const auth of [null, "Bearer ", "Bearer anything", `Bearer ${GOOD}`, "Bearer undefined"]) {
        const answer = await call(auth);
        expect(answer.status).toBe(503);
        expect(await answer.text()).toBe("switched off");
      }
    }
    expect(marked).toEqual([]);
  });

  it("answers 401 and changes nothing without the bearer value or with a wrong one", async () => {
    vi.stubEnv("REVALIDATE_TOKEN", GOOD);
    for (const auth of [null, "", "Bearer ", "Bearer wrong", `Bearer ${GOOD}x`, `Bearer ${GOOD.slice(0, -1)}`, GOOD, `Basic ${GOOD}`, `bearer ${GOOD}`]) {
      expect((await call(auth)).status).toBe(401);
    }
    expect(marked).toEqual([]);
  });

  it("with the right value marks exactly the tags asked for, each once, with expire 0", async () => {
    vi.stubEnv("REVALIDATE_TOKEN", GOOD);
    const answer = await call(`Bearer ${GOOD}`, { tags: ["series", "runs", "series"] });
    expect(answer.status).toBe(200);
    expect(await answer.json()).toEqual({ revalidated: ["series", "runs"] });
    expect(marked).toEqual([["series", { expire: 0 }], ["runs", { expire: 0 }]]);
  });

  it("refuses a tag that is not in the fixed list, an empty list and a body that is not JSON — nothing is marked", async () => {
    vi.stubEnv("REVALIDATE_TOKEN", GOOD);
    for (const body of [{ tags: ["series", "anything-else"] }, { tags: [] }, { tags: "series" }, {}, null, "not json", { tags: Array(50).fill("series") }]) {
      expect((await call(`Bearer ${GOOD}`, body)).status).toBe(400);
    }
    expect(marked).toEqual([]);
  });
});
