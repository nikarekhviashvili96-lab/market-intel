// PLAN-0018 T0 (a): the report of the trial in words a person can copy to us. Used by the server and by the page, so it
// holds no key and imports nothing.
export type Line = { name: string; pass: boolean; said: string };
export type Report = { first: Line; warm: Line[]; refusals: Line[] };

export const WARM_CALLS = 20;
/** ADR-0120 point 5: a warm answer that takes longer stops this way of building. */
export const WARM_LIMIT_MS = 1000;

const line = (l: Line) => `${l.pass ? "PASS" : "FAIL"} - ${l.name}: ${l.said}`;

export function reportText({ first, warm, refusals }: Report): string {
  const all = [first, ...warm, ...refusals];
  const passed = all.filter((l) => l.pass).length;
  return [
    passed === all.length ? "RESULT: everything passed" : `RESULT: NOT everything passed (${passed} of ${all.length})`,
    "",
    "The first call",
    line(first),
    "",
    `${WARM_CALLS} more calls, one after another (each must take at most one second)`,
    ...warm.map(line),
    "",
    "Four requests that must be refused",
    ...refusals.map(line),
  ].join("\n");
}
