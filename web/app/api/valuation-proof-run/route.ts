// PLAN-0018 T0 (a): the button of /companies/valuation-proof. The owner's press makes the site's server call the Python
// calculation 25 times and answers with the report. Anyone else, and any place but a preview deployment: not found.
import { createClient } from "@/lib/supabase/server";
import { baseValue, BASE_NAME, otherCookies, runProof } from "@/lib/valuation-proof";
import { mayRunProof } from "@/lib/valuation-proof-access";

const HEADERS = { "Cache-Control": "no-store" };
const plain = (status: number, text: string) => new Response(text, { status, headers: { ...HEADERS, "Content-Type": "text/plain; charset=utf-8" } });

export async function POST(request: Request): Promise<Response> {
  if (!(await mayRunProof(await createClient()))) return plain(404, "Not found");
  const base = baseValue();
  if (!base) return plain(503, `The value ${BASE_NAME} is missing in the hosting account for Preview, or it is shorter than 43 characters. After adding it, the preview must be deployed again.`);
  // the requests go only to this deployment's own two addresses, never to one a caller names
  const { origin, host } = new URL(request.url);
  if (![process.env.VERCEL_URL, process.env.VERCEL_BRANCH_URL].includes(host)) return plain(400, "Open this page from the preview's own address (the Visit button in the hosting account), then press again.");
  return Response.json(await runProof({ origin, cookie: otherCookies(request.headers.get("cookie") ?? ""), base }), { headers: HEADERS });
}
