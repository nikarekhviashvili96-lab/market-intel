// PLAN-0018 T0 (a): the report of the trial in words a person can copy to us. Used by the server and by the page, so it
// holds no key and imports nothing.
export type Line = { name: string; pass: boolean; said: string };
export type Report = { first: Line; warm: Line[]; refusals: Line[]; engine: { check: Line; lines: string[] } };

export const WARM_CALLS = 20;
/** ADR-0120 point 5: a warm answer that takes longer stops this way of building. */
export const WARM_LIMIT_MS = 1000;

const line = (l: Line) => `${l.pass ? "PASS" : "FAIL"} - ${l.name}: ${l.said}`;

export function reportText({ first, warm, refusals, engine }: Report): string {
  const all = [first, ...warm, ...refusals, engine.check];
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
    "",
    "The real calculation, on an invented company",
    line(engine.check),
    ...engine.lines,
  ].join("\n");
}

/** Why the trial did not run, to be copied: the words of our own plain answers only. A page of the hosting platform (an error, its sign-in
 *  wall) can hold ids or a link that nobody should pass on, so of any other answer only the code is said. */
export const refusalText = (status: number, type: string | null, body: string): string =>
  [400, 404, 503].includes(status) && (type ?? "").startsWith("text/plain") && body.length <= 300 && !/[<>]|https?:/i.test(body)
    ? `RESULT: the trial did not run. ${body}`
    : `RESULT: the trial did not run. The answer had the code ${status}.`;
