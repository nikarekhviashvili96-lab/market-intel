// The text of "How it works" (the owner's order of 2026-12-30, A3): short, for a reader who is no programmer. The agents and
// every number come from lib/research-how.json, which `python -m ingest.research.how` writes from the run's own settings;
// tests/test_research_how.py fails when that file differs from them, tests/research-how.test.tsx when an agent has no words
// here.
import { dayOf, PARTIAL, PRESS_ONLY } from "@/lib/research";
import facts from "@/lib/research-how.json";
import { STAGES, type Stage } from "@/lib/research-stages";
import { Usual } from "./HowItWorks";

const many = Object.fromEntries(facts.agents.map(({ key, count }) => [key, count]));
/** "1 to 5", "1 and 2", or nothing for one alone. */
const numbered = (key: string) => (many[key] > 2 ? ` 1 to ${many[key]}` : many[key] === 2 ? " 1 and 2" : "");

export const AGENTS: Record<string, { name: string; task: string; gives: string }> = {
  lead: {
    name: "Lead researcher",
    task: `Turns your topic into ${facts.questions.join(" to ")} questions, ${facts.main_questions.join(" to ")} of them main.`,
    gives: "the questions",
  },
  reading: { name: `Readers${numbered("reading")}`, task: `Each searches the web and reads for up to ${facts.questions_a_reader} questions.`, gives: "statements, each with a quotation" },
  "lead-second": { name: "Lead researcher again", task: "Looks for what is still missing.", gives: `up to ${facts.added_questions} new questions` },
  again: { name: `Second-round readers${numbered("again")}`, task: "Search for what is open, weak or new.", gives: "more statements" },
  third: { name: "Last reader", task: `Tries up to ${facts.last_questions} open main questions, if time and budget allow.`, gives: "more statements" },
  reviewer: { name: `Reviewers${numbered("reviewer")}`, task: "Compare each statement with its source.", gives: "their doubts" },
  editor: { name: "Editor", task: "Writes the text from statements that passed.", gives: "the text" },
};

const WHO: Record<Stage, string> = {
  planning: "Lead researcher",
  reading: `${many.reading} readers`,
  second: `Up to ${many.again + many.third} readers`,
  checking: `Program, then ${many.reviewer} reviewers`,
  writing: "Editor, then program",
  ready: "Your report",
};
const STEPS = [{ label: "Your question", who: "Country and topic" }, ...STAGES.map(({ key, label }) => ({ label, who: WHO[key] }))];

const HEADING = "text-sm font-semibold";

/** A column on a phone, a row on a computer; the arrow behind a step shows the way. */
function Picture() {
  return (
    <ol aria-label="The steps of a report" className="flex flex-col gap-5 lg:flex-row lg:gap-6">
      {STEPS.map((step, i) => (
        <li key={step.label} className="relative flex min-w-0 flex-1 flex-col justify-center rounded-ctl border bg-soft px-3 py-2 text-sm leading-snug">
          <strong className="font-semibold">{step.label}</strong>
          <span className="text-xs text-muted-foreground">{step.who}</span>
          {i < STEPS.length - 1 ? (
            <svg
              aria-hidden="true"
              viewBox="0 0 12 12"
              className="absolute top-full left-1/2 mt-1 size-3 -translate-x-1/2 text-muted-foreground lg:top-1/2 lg:left-full lg:mt-0 lg:ml-1.5 lg:translate-x-0 lg:-translate-y-1/2 lg:-rotate-90"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="m2 4 4 4 4-4" />
            </svg>
          ) : null}
        </li>
      ))}
    </ol>
  );
}

function Terms({ heading, lines }: { heading: string; lines: [string, React.ReactNode][] }) {
  return (
    <div className="flex min-w-0 flex-col gap-2">
      <h3 className={HEADING}>{heading}</h3>
      <dl className="flex flex-col gap-2 text-sm leading-snug">
        {lines.map(([term, text]) => (
          <div key={term}>
            <dt className="font-medium">{term}</dt>
            <dd className="text-ink-2">{text}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

const TH: Record<number, string> = { 1: "st", 2: "nd", 3: "rd" };
const moment = ({ day, hour }: { day: number; hour: number }) => `${hour}:00 on the ${day}${TH[day] ?? "th"}`;

/** `day`: today in Tbilisi, YYYY-MM-DD. */
export default function HowText({ day, usual }: { day: string; usual: number }) {
  const reports =
    day <= facts.last_day_of_more
      ? `Up to ${facts.more_reports_a_day} today, ${facts.reports_a_day} a day after ${dayOf(facts.last_day_of_more)}.`
      : `Up to ${facts.reports_a_day}.`;
  return (
    <div className="flex flex-col gap-6">
      <h2 className="type-card-title">How it works</h2>
      <Picture />
      <div className="flex flex-col gap-2">
        <h3 className={HEADING}>Agents</h3>
        <p className="text-sm text-ink-2">An agent is an AI model with one task. The arrow shows what it hands on.</p>
        <ol className="flex flex-col divide-y border-y text-sm leading-snug" data-testid="research-how-agents">
          {facts.agents.map(({ key }) => (
            <li key={key} className="grid gap-x-6 gap-y-0.5 py-2.5 lg:grid-cols-[210px_minmax(0,1fr)_290px]">
              <h4 className="font-medium">{AGENTS[key].name}</h4>
              <p className="text-ink-2">{AGENTS[key].task}</p>
              <p className="text-muted-foreground">
                <span aria-hidden="true">→ </span>
                <span className="sr-only">Hands on: </span>
                {AGENTS[key].gives}
              </p>
            </li>
          ))}
        </ol>
      </div>
      <div className="grid gap-x-10 gap-y-6 lg:grid-cols-2">
        <Terms
          heading="Checks"
          lines={[
            ["By our program", "Quotations, and numbers of two or more digits, must stand in the sources. The editor may use no others. What fails is left out."],
            ["By the reviewers", "No statement may say more than its source. What they doubt is left out."],
          ]}
        />
        <Terms
          heading="Result"
          lines={[
            ["Full report", "At least half of the main questions fully answered, at least half of the statements passed by our program, all those reviewed, the text written, the AI usage limit not reached."],
            [PARTIAL, "One of these is missing; the report says which."],
            ["No report", "No usable plan, no statement that passed, or a breakdown. The page says why."],
          ]}
        />
        <Terms
          heading="Words"
          lines={[
            [PRESS_ONLY, "Rests only on the press or another unofficial site."],
            ["Calculated", `By our program, in “${facts.calculated_in}”: ${facts.calculated.join(", ")}.`],
            ["Not covered", "Not answered, or only in part."],
          ]}
        />
        <Terms
          heading="Limits"
          lines={[
            [
              "Time",
              <>
                Usually about <Usual first={usual} /> minutes; stopped after about {facts.most_hours} hours.
              </>,
            ],
            ["Reports a day", `${reports} Failed attempts count. One at a time, starts ${facts.minutes_apart} minutes apart or more.`],
            ["Monthly pause", `No start from ${moment(facts.closed_from)} to ${moment(facts.closed_until)} (Tbilisi), for the newsletter.`],
          ]}
        />
      </div>
    </div>
  );
}
