// Turns the JSON of e2e/speed.spec.ts into markdown tables (SPEC-0016 AC-1601).
//   node scripts/speed-table.mjs <run.json>                 one run
//   node scripts/speed-table.mjs <before.json> <after.json> before → after, with the budget's misses listed
// Budget (REQ-1602): TTFB < 400 ms, LCP < 2.0 s on the phone profile, INP < 200 ms. Page JavaScript has its own check
// (e2e/js-budget.spec.ts).
import { readFileSync } from "node:fs";

const [a, b] = process.argv.slice(2).map((f) => JSON.parse(readFileSync(f, "utf-8")));
if (!a) {
  console.error("usage: node scripts/speed-table.mjs <run.json> [<after.json>]");
  process.exit(2);
}
const n = (v) => (v === null || v === undefined ? "—" : String(v));
const outside = (c) => (c ? c.yahoo + c.nbg + c.french : null);
const key = (r) => `${r.profile}|${r.page}`;

function single(run) {
  const lines = [];
  for (const profile of [...new Set(run.rows.map((r) => r.profile))]) {
    lines.push(`### ${profile}`, "");
    lines.push("| Page | TTFB first / warm, ms | LCP first / warm, ms | Data on screen, warm, ms | INP, ms (tap) | JS loaded, KB gzip | Supabase data calls / request | Auth calls / request | Outside calls / request (first open) |");
    lines.push("|---|---|---|---|---|---|---|---|---|");
    for (const r of run.rows.filter((x) => x.profile === profile)) {
      lines.push(
        `| ${r.page} | ${n(r.first.ttfbMs)} / ${n(r.warm.ttfbMs)} | ${n(r.first.lcpMs)} / ${n(r.warm.lcpMs)} | ${n(r.warm.readyMs)} | ${n(r.inpMs)} (${n(r.tap)}) | ${n(r.jsKb)} | ${n(r.request?.rest)} | ${n(r.request?.auth)} | ${n(outside(r.request))}${r.firstOpenOutside === null ? "" : ` (${r.firstOpenOutside})`} |`,
      );
    }
    lines.push("");
  }
  lines.push("### Server-action buttons", "", "| Profile | Button | INP, ms | Tap → result on screen, ms |", "|---|---|---|---|");
  for (const x of run.actions) lines.push(`| ${x.profile} | ${x.what} | ${n(x.inpMs)} | ${n(x.resultMs)} |`);
  return lines.join("\n");
}

function compare(before, after) {
  const was = new Map(before.rows.map((r) => [key(r), r]));
  const lines = [];
  const misses = [];
  for (const profile of [...new Set(after.rows.map((r) => r.profile))]) {
    const phone = profile.startsWith("phone");
    lines.push(`### ${profile} (warm visit; before → after)`, "");
    lines.push("| Page | TTFB, ms | LCP, ms | Data on screen, ms | INP, ms | JS loaded, KB gzip | Supabase data calls / request | Outside calls / request (first open) |");
    lines.push("|---|---|---|---|---|---|---|---|");
    for (const r of after.rows.filter((x) => x.profile === profile)) {
      const o = was.get(key(r));
      const pair = (f) => `${n(o ? f(o) : null)} → ${n(f(r))}`;
      lines.push(
        `| ${r.page} | ${pair((x) => x.warm.ttfbMs)} | ${pair((x) => x.warm.lcpMs)} | ${pair((x) => x.warm.readyMs)} | ${pair((x) => x.inpMs)} | ${pair((x) => x.jsKb)} | ${pair((x) => x.request?.rest)} | ${pair((x) => outside(x.request))} (${pair((x) => x.firstOpenOutside)}) |`,
      );
      if (r.warm.ttfbMs >= 400) misses.push(`${r.page}, ${profile}: TTFB ${r.warm.ttfbMs} ms (budget < 400)`);
      if (phone && r.warm.lcpMs >= 2000) misses.push(`${r.page}, ${profile}: LCP ${r.warm.lcpMs} ms (budget < 2000)`);
      if (r.inpMs !== null && r.inpMs >= 200) misses.push(`${r.page}, ${profile}: INP ${r.inpMs} ms (budget < 200)`);
      if (r.inpMs === null) misses.push(`${r.page}, ${profile}: INP not measured (the tap target was not found)`);
    }
    lines.push("");
  }
  lines.push("### Server-action buttons (before → after)", "", "| Profile | Button | INP, ms | Tap → result on screen, ms |", "|---|---|---|---|");
  const wasAction = new Map(before.actions.map((x) => [`${x.profile}|${x.what}`, x]));
  for (const x of after.actions) {
    const o = wasAction.get(`${x.profile}|${x.what}`);
    lines.push(`| ${x.profile} | ${x.what} | ${n(o?.inpMs)} → ${n(x.inpMs)} | ${n(o?.resultMs)} → ${n(x.resultMs)} |`);
    if (x.inpMs !== null && x.inpMs >= 200) misses.push(`${x.what}, ${x.profile}: INP ${x.inpMs} ms (budget < 200)`);
  }
  lines.push("", "### Misses against the budget (lab, warm visit)", "");
  lines.push(...(misses.length ? misses.map((m) => `- ${m}`) : ["- none in this run"]));
  return lines.join("\n");
}

console.log(b ? compare(a, b) : single(a));
