// The six steps of a Research run as the owner reads them (his order of 2026-12-29, point 3; PLAN-0016, deviations), read
// from the names of the run's own steps in .github/workflows/research.yml. tests/research-live.test.ts reads that file: a
// step renamed or added there without a place here turns the test red. Nothing of a request stands in a step's name.

export const STAGES = [
  { key: "planning", label: "Planning", says: "Working out which questions the report must answer." },
  { key: "reading", label: "Reading", says: "Reading laws, official pages and reports on the web." },
  { key: "second", label: "Second round", says: "Looking again for what is still missing." },
  { key: "checking", label: "Checking", says: "Comparing each statement with its source." },
  { key: "writing", label: "Writing", says: "Putting what stands into one text." },
  { key: "ready", label: "Ready", says: "The report is ready." },
] as const;
export type Stage = (typeof STAGES)[number]["key"];

const NAMES: [Stage, RegExp][] = [
  ["planning", /^(The research plan — |The plan, checked by code )/],
  ["reading", /^(Reading \d of \d — |The check by code, then what the lead researcher sees )/],
  ["second", /^(What is missing — |The second round — |Second round \d of \d — |The third round — |Third round — )/],
  ["checking", /^(The check by code, then the drafts for the reviewers |Review \d of \d — |What was doubted, |Corrections — |The corrections, checked by code, |Second look — )/],
  ["writing", /^(What stands, for the editor |The text — |Join, check once more |Overview — open the result, )/],
];

/** The step a name belongs to; null for the run's own housekeeping and for a name nobody knows. */
export const stageOfStep = (name: string): Stage | null => NAMES.find(([, names]) => names.test(name))?.[0] ?? null;

type Step = { name: string; status: string; conclusion?: string | null };

/** How far a run is: the furthest step that has begun. A step that was skipped has not begun, and an unknown one changes
 *  nothing, so the last known stage stays. */
export function stageOf(steps: readonly Step[]): Stage {
  const begun = steps.filter((s) => (s.status === "in_progress" || s.status === "completed") && s.conclusion !== "skipped").map((s) => stageOfStep(s.name));
  return STAGES.findLast((s) => begun.includes(s.key))?.key ?? "planning";
}
