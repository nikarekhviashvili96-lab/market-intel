// POST /api/revalidate (ADR-0104 Decision 4): the ingest, digest and regenerate workflows call it as their last step,
// after the rows are stored, so the cross-request cache (lib/cached.ts) reads the new rows on the next request.
// It does nothing but mark tags stale:
//   - the bearer secret REVALIDATE_TOKEN is compared in constant time; without it, or with a wrong one: 401, no change;
//   - while the secret is not set on the server the endpoint is switched off: 503, whatever was sent;
//   - only tag names from the fixed list in lib/cached.ts are accepted — anything else: 400, no change.
// It is a public path (lib/auth-confirm.ts): a workflow has no session. Nothing is read, stored or logged.
import { createHash, timingSafeEqual } from "node:crypto";
import { revalidateTag } from "next/cache";
import { isTag, TAGS } from "@/lib/cached";

const plain = (status: number, text: string) => new Response(text, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });

/** Equal or not, in the same time whatever the two values are (both are hashed to one length first). */
function same(a: string, b: string): boolean {
  const digest = (s: string) => createHash("sha256").update(s, "utf8").digest();
  return timingSafeEqual(digest(a), digest(b));
}

export async function POST(request: Request): Promise<Response> {
  const expected = process.env.REVALIDATE_TOKEN;
  if (!expected) return plain(503, "switched off");
  const header = request.headers.get("authorization") ?? "";
  const given = header.startsWith("Bearer ") ? header.slice("Bearer ".length) : "";
  if (!given || !same(given, expected)) return plain(401, "unauthorized");

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return plain(400, "bad request");
  }
  const tags = (body as { tags?: unknown } | null)?.tags;
  if (!Array.isArray(tags) || tags.length === 0 || tags.length > TAGS.length || !tags.every(isTag)) return plain(400, "bad request");
  const unique = [...new Set(tags)];
  // expire 0: the next request reads the new rows itself — stale rows are never served after a run (revalidateTag.md)
  for (const tag of unique) revalidateTag(tag, { expire: 0 });
  return Response.json({ revalidated: unique }, { headers: { "Cache-Control": "no-store" } });
}
