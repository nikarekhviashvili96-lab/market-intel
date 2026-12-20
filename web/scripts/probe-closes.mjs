// ADR-0106, Verification — the probe against the REAL project, run by the owner in their own terminal after the
// migration 20261221000100 is applied. It needs the owner's session, which no script and no agent holds: it asks for
// the email and the password at the prompt (the password is not shown), signs in through the data API like the site,
// and signs out at the end. Nothing is written anywhere: it only reads. No password, token or key is printed.
//
// What it does, for the series the Analytics page reads (the tickers of every lot, the benchmark ETFs and the
// risk-free rate; the currency-rate series are left out) over 10 years:
//   1. the paged read of markets.observations_latest, as the site reads today;
//   2. markets.closes(ids, since), at most 40 ids per call, as the site will read with CLOSES_RPC on;
//   3. compares the two point by point (a missing, an extra or a different point is a problem);
//   4. prints the size of each answer as received (bytes after decompression) and the time of each call;
//   5. optionally signs in as a VIEWER and checks that the same call returns only series a viewer may read
//      (a shareable source and not an owner-only ticker), and that it equals the viewer's own paged read.
//
// Run, from the folder `web`:   node --env-file=.env.local scripts/probe-closes.mjs
// (the two settings it needs are the site's own: NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY).
// Exit code: 0 clean · 1 a problem · 2 it could not run.
import { createInterface } from "node:readline";
import { createClient } from "@supabase/supabase-js";

const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL;
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const BENCHMARKS = ["SPY", "AGG", "HYG", "IEUR", "EWU", "EFA", "EWJ", "IEMG", "EMB", "GLD", "BIL"]; // lib/wm/classes.ts
const RISK_FREE = "DGS3MO";
const MAX_IDS = 40; // CLOSES_MAX_IDS in lib/load-many.ts
const PAGE = 1000;
const YEARS = 10;
// the orchestrator's choice, not the ADR's: a call slower than half of the 8-second limit Supabase documents for a
// logged-in account's statement is reported as a problem to look at
const SLOW_MS = 4000;

function stop(code, message) {
  console.error(message);
  process.exit(code);
}

function ask(question, hidden = false) {
  return new Promise((resolve) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) rl._writeToOutput = (text) => void (text.includes(question) && process.stdout.write(question));
    rl.question(question, (answer) => {
      rl.close();
      if (hidden) process.stdout.write("\n");
      resolve(answer.trim());
    });
  });
}

/** A client whose every data-API call is counted, timed and measured (the body as received, decompressed). */
function meteredClient() {
  const calls = [];
  const metered = async (input, init) => {
    const started = performance.now();
    const response = await fetch(input, init);
    const address = String(typeof input === "string" ? input : (input.url ?? input));
    if (!address.includes("/rest/v1/")) return response;
    const bytes = (await response.clone().arrayBuffer()).byteLength;
    calls.push({ rpc: address.includes("/rpc/closes"), status: response.status, bytes, ms: Math.round(performance.now() - started) });
    return response;
  };
  const client = createClient(URL_, ANON, { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: metered } });
  return { client, calls };
}

async function signIn(client, who) {
  const email = await ask(`${who} — email: `);
  if (!email) return false;
  const password = await ask(`${who} — password (not shown): `, true);
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) stop(2, `could not sign in as ${who}: ${error.message}`);
  return true;
}

async function rows(query, what) {
  const { data, error } = await query;
  if (error) stop(2, `could not read ${what}: ${error.message}`);
  return data;
}

/** Every row of markets.observations_latest for these ids since `since`, page after page. */
async function pagedRead(client, ids, since) {
  const out = new Map(ids.map((id) => [id, []]));
  for (let from = 0; ; from += PAGE) {
    const page = await rows(
      client
        .schema("markets")
        .from("observations_latest")
        .select("series_id, observation_date, value")
        .in("series_id", ids)
        .gte("observation_date", since)
        .order("series_id", { ascending: true })
        .order("observation_date", { ascending: true })
        .range(from, from + PAGE - 1),
      "the observations",
    );
    for (const r of page) out.get(r.series_id)?.push([r.observation_date, Number(r.value)]);
    if (page.length < PAGE) return out;
  }
}

/** The same through markets.closes, at most MAX_IDS ids per call, the calls one after another so each is timed alone. */
async function rpcRead(client, ids, since) {
  const out = new Map(ids.map((id) => [id, []]));
  for (let i = 0; i < ids.length; i += MAX_IDS) {
    const group = ids.slice(i, i + MAX_IDS);
    const { data, error } = await client.schema("markets").rpc("closes", { p_ids: group, p_since: since });
    if (error) return { error: error.message, out };
    for (const id of group) out.set(id, (data?.[id] ?? []).map(([date, value]) => [date, Number(value)]));
  }
  return { error: null, out };
}

function compare(paged, rpc) {
  const result = { points: 0, missing: 0, extra: 0, different: 0, series: [] };
  for (const [id, wanted] of paged) {
    const got = new Map(rpc.get(id) ?? []);
    let bad = 0;
    for (const [date, value] of wanted) {
      result.points += 1;
      if (!got.has(date)) result.missing += 1;
      else if (got.get(date) !== value) result.different += 1;
      if (!got.has(date) || got.get(date) !== value) bad += 1;
      got.delete(date);
    }
    result.extra += got.size;
    if (bad || got.size) result.series.push(id);
  }
  return result;
}

const sum = (list, pick) => list.reduce((total, item) => total + pick(item), 0);
const kb = (bytes) => `${(bytes / 1024).toFixed(1)} KB`;

function report(label, calls) {
  const paged = calls.filter((c) => !c.rpc);
  const rpc = calls.filter((c) => c.rpc);
  console.log(`  ${label} — paged read: ${paged.length} calls, ${kb(sum(paged, (c) => c.bytes))} in all, ${sum(paged, (c) => c.ms)} ms in all (one after another)`);
  console.log(`  ${label} — markets.closes: ${rpc.length} call(s), ${kb(sum(rpc, (c) => c.bytes))} in all`);
  rpc.forEach((c, i) => console.log(`      call ${i + 1}: HTTP ${c.status}, ${kb(c.bytes)}, ${c.ms} ms`));
  return rpc;
}

// ------------------------------------------------------------------------------------------------------------ run
if (!URL_ || !ANON) {
  stop(2, "NEXT_PUBLIC_SUPABASE_URL or NEXT_PUBLIC_SUPABASE_ANON_KEY is not set — run from the folder web:\n  node --env-file=.env.local scripts/probe-closes.mjs");
}
const since = new Date(Date.now() - YEARS * 365.25 * 86_400_000).toISOString().slice(0, 10);
const problems = [];

console.log("ADR-0106 probe — reads only, against the real project.\n");
const owner = meteredClient();
if (!(await signIn(owner.client, "OWNER"))) stop(2, "no owner email given — nothing was run");

const lots = await rows(owner.client.schema("portfolio").from("lots").select("symbol"), "the holdings");
const ids = [...new Set([...lots.map((l) => String(l.symbol)), ...BENCHMARKS, RISK_FREE])].sort();
const registry = await rows(owner.client.schema("core").from("series").select("id, source_id, owner_only").in("id", ids), "the registry");
const sources = await rows(owner.client.schema("core").from("sources").select("id, shareable"), "the sources");
const shareable = new Map(sources.map((s) => [s.id, Boolean(s.shareable)]));
const viewerMay = new Set(registry.filter((s) => !s.owner_only && shareable.get(s.source_id)).map((s) => s.id));
owner.calls.length = 0; // the three small reads above are not part of the measurement

console.log(`\nOWNER: ${ids.length} series since ${since} (${ids.length - BENCHMARKS.length - 1} tickers from the lots, ${BENCHMARKS.length} benchmark ETFs, the risk-free rate)`);
const ownerPaged = await pagedRead(owner.client, ids, since);
const ownerRpc = await rpcRead(owner.client, ids, since);
const ownerCalls = report("owner", owner.calls);
if (ownerRpc.error) {
  problems.push(`markets.closes answered an error to the owner: ${ownerRpc.error}`);
} else {
  const c = compare(ownerPaged, ownerRpc.out);
  console.log(`  owner — points in the paged read: ${c.points}; missing in the one answer: ${c.missing}; extra: ${c.extra}; different value: ${c.different}`);
  if (c.missing || c.extra || c.different) problems.push(`the one answer differs from the paged read for: ${c.series.join(", ")}`);
  if (c.points === 0) problems.push("the paged read returned no point at all — nothing was compared");
}
for (const c of ownerCalls) {
  if (c.status !== 200) problems.push(`a markets.closes call answered HTTP ${c.status}`);
  if (c.ms > SLOW_MS) problems.push(`a markets.closes call took ${c.ms} ms (more than ${SLOW_MS} ms)`);
}
await owner.client.auth.signOut();

console.log("\nVIEWER check — sign in with a viewer account (press Enter at the email to skip it).");
const viewer = meteredClient();
let viewerRan = false;
if (await signIn(viewer.client, "VIEWER")) {
  viewerRan = true;
  const role = await viewer.client.schema("core").rpc("app_role");
  if (role.error || role.data !== "viewer") {
    problems.push(`the second account's role is "${role.error ? role.error.message : role.data}", not "viewer" — the viewer check did not run`);
    viewerRan = false;
  } else {
    viewer.calls.length = 0;
    const viewerPaged = await pagedRead(viewer.client, ids, since);
    const viewerRpc = await rpcRead(viewer.client, ids, since);
    report("viewer", viewer.calls);
    if (viewerRpc.error) {
      problems.push(`markets.closes answered an error to the viewer: ${viewerRpc.error}`);
    } else {
      const returned = [...viewerRpc.out].filter(([, points]) => points.length).map(([id]) => id);
      const forbidden = returned.filter((id) => !viewerMay.has(id));
      const c = compare(viewerPaged, viewerRpc.out);
      console.log(`  viewer — series with points in the one answer: ${returned.length} of ${ids.length} asked; a viewer may read ${viewerMay.size} of them`);
      console.log(`  viewer — series returned that a viewer may NOT read: ${forbidden.length}${forbidden.length ? ` (${forbidden.join(", ")})` : ""}`);
      console.log(`  viewer — against the viewer's own paged read: missing ${c.missing}, extra ${c.extra}, different ${c.different}`);
      if (forbidden.length) problems.push(`the viewer received series a viewer may not read: ${forbidden.join(", ")}`);
      if (c.missing || c.extra || c.different) problems.push("the viewer's one answer differs from the viewer's paged read");
    }
  }
  await viewer.client.auth.signOut();
}

console.log("");
if (problems.length) {
  console.log("PROBE: PROBLEM");
  for (const p of problems) console.log(`  - ${p}`);
  process.exit(1);
}
console.log(viewerRan ? "PROBE: CLEAN (owner and viewer)" : "PROBE: CLEAN for the owner — the VIEWER check was skipped and is still owed");
process.exit(0);
