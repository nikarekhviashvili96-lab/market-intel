// One stored issue (SPEC-0019 REQ-1911, AC-1907; the look: PLAN-0006 T20, the owner's nine points of 2026-12-23): the
// head — the name as the title, the period under it, one quiet line (Draft, how it was started, the number of stories,
// minutes to read); "In short" in a flat panel; one pill per topic, each a jump to its part; the topics in their fixed
// order and "Also worth knowing", every story in two columns (one on a phone); what could not be read or may not be
// summarised in one closed disclosure; the count line. It takes a kind, so the weekly letter (SPEC-0020) is shown by
// the same component. Only how a stored issue is shown lives here — design/DESIGN.md's tokens, nothing stored changes.
//
// Everything here came from storage and is shown as a text node — React writes it out letter by letter, so stored
// markup stays text. The only addresses are the ones lib/issues.ts let through (whole https: URLs); a title whose
// link did not pass is shown without a link. Every link to a source opens in a new tab (lib/issue-look.ts SOURCE_LINK).
// A Research report (components/research/ReportView.tsx) is drawn with this frame's own parts and prints by its rules.
import Link from "next/link";
import SavePdfButton from "@/app/components/issues/SavePdfButton";
import { SourceLogo } from "@/app/components/Logo";
import { choiceLines, issueFacts, issueHead, issueLogo, SOURCE_LINK, topicAnchor, topicPills, unreadCount } from "@/lib/issue-look";
import { ISSUE_PLACES, itemDate, periodText, type IssueItem, type IssueRow, type MountedKind, type UnreadItem } from "@/lib/issues";

// On paper (REQ-1912, AC-1908; PLAN-0006 T19) — part of this frame, whatever the kind: A4; the site's header, the tabs,
// the topics' pills and every button are left out; a story is never cut by the edge of a sheet and a heading is never
// left alone at the foot of one; a link's address stands after its words; what could not be read stands open.
// The rules are in app/globals.css, for a page that holds `data-issue` — this component writes no style element, so that
// nothing but text nodes and the frame's own elements ever comes out of it (tests/issues.test.tsx "stored markup").

const OUTSIDE = "text-primary underline underline-offset-2";
/** A part's title: the card title of the owner's order of 2026-12-26 (16/600), the same in both themes. */
export const PANEL_TITLE = "type-card-title";
/** A flat panel: a 1 px border, the card's surface and radius, no shadow (the order's card). */
export const PANEL = "rounded-panel border bg-card";
/** The card's own padding (20, 22 from Tailwind's `sm`). */
export const PAD = "p-[var(--card-pad)] sm:p-[var(--card-pad-wide)]";

export function Title({ title, href }: { title: string; href: string | null }) {
  return href ? (
    <a href={href} {...SOURCE_LINK} className={OUTSIDE}>
      {title}
    </a>
  ) : (
    <span>{title}</span>
  );
}

/** The logo tile of DESIGN.md (30 px), or nothing when no institution is stored. */
function Tile({ institution }: { institution: string | null }) {
  const logo = issueLogo(institution);
  return logo ? <SourceLogo name={logo.name} domain={logo.domain} size={30} /> : null;
}

/** A story (point 5): on the left the institution's logo, its name, the date and "Top story" for a starred one; on the
 *  right the headline, the summary and "Why it matters" on the accent tint. One column below Tailwind's `sm`. */
function Story({ item }: { item: IssueItem }) {
  return (
    <article className="grid gap-x-8 gap-y-3 sm:grid-cols-[200px_minmax(0,1fr)]" data-testid="issue-item">
      <div className="flex min-w-0 items-center gap-2.5 sm:flex-col sm:items-start sm:gap-2" data-testid="issue-item-source">
        <Tile institution={item.institution} />
        <div className="flex min-w-0 flex-col gap-0.5 text-xs text-muted-foreground">
          {item.institution ? <p className="text-sm font-semibold break-words text-foreground">{item.institution}</p> : null}
          {item.date ? <p data-testid="issue-item-date">{itemDate(item.date)}</p> : null}
          {item.mark ? <p data-testid="issue-mark">{item.mark}</p> : null}
          {item.star ? (
            <p data-testid="issue-star" className="font-semibold text-accent">
              Top story
            </p>
          ) : null}
        </div>
      </div>
      <div className="flex min-w-0 flex-col gap-2">
        <h3 className="text-base leading-snug font-semibold break-words">
          <Title title={item.title} href={item.href} />
        </h3>
        {item.summary ? <p className="text-sm leading-relaxed break-words">{item.summary}</p> : null}
        {item.why ? (
          <p className="rounded-tile bg-[var(--tint)] px-3 py-2 text-sm leading-relaxed break-words" data-testid="issue-why">
            <span className="font-semibold">Why it matters: </span>
            {item.why}
          </p>
        ) : null}
      </div>
    </article>
  );
}

function Unread({ item }: { item: UnreadItem }) {
  const parts = [item.institution, item.date ? itemDate(item.date) : null].filter((p): p is string => p !== null);
  return (
    <li className="flex flex-col gap-1 py-3" data-testid="issue-unread">
      {parts.length ? <p className="text-xs text-muted-foreground">{parts.join(" · ")}</p> : null}
      <p className="text-sm font-medium break-words">
        <Title title={item.title} href={item.href} />
      </p>
      {item.words ? <p className="text-sm text-muted-foreground">{item.words}</p> : null}
    </li>
  );
}

/** A part with its stories, a thin rule between two of them. `id`: where a topic's pill jumps to. */
function Part({ title, testId, id, items }: { title: string; testId: string; id?: string; items: IssueItem[] }) {
  return (
    <section id={id} className={`${PANEL} ${PAD} flex scroll-mt-24 flex-col gap-4`} data-testid={testId}>
      <h2 className={PANEL_TITLE}>{title}</h2>
      <div className="flex flex-col divide-y">
        {items.map((item, i) => (
          <div key={i} className="py-5 first:pt-0 last:pb-0">
            <Story item={item} />
          </div>
        ))}
      </div>
    </section>
  );
}

/** "Sources read: 12 · not read: 2", and the sources that may not be summarised when there are any. */
function countLine(c: NonNullable<IssueRow["body"]["counts"]>): string {
  return `Sources read: ${c.read} · not read: ${c.notRead}${c.withheld ? ` · not summarised: ${c.withheld}` : ""}`;
}

export default function IssueView({ kind, issue }: { kind: MountedKind; issue: IssueRow }) {
  const place = ISSUE_PLACES[kind];
  const { body } = issue;
  const head = issueHead(issue.title, periodText(issue.periodStart, issue.periodEnd));
  const chosen = choiceLines(issue);
  const pills = topicPills(body);
  const hasLogo = [...body.topics.flatMap((t) => t.items), ...body.also].some((item) => item.institution);
  return (
    <article className="flex max-w-[960px] flex-col gap-[var(--card-gap)]" data-issue data-testid="issue">
      <header className="flex flex-col gap-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
          <Link href={place.path} className="inline-flex min-h-11 w-fit items-center text-sm text-primary underline underline-offset-2 sm:min-h-0">
            All issues
          </Link>
          <SavePdfButton />
        </div>
        <h1 className="type-page-title break-words">{head.title}</h1>
        {head.subtitle ? (
          <p className="text-base break-words text-ink-2" data-testid="issue-period">
            {head.subtitle}
          </p>
        ) : null}
        <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-muted-foreground" data-testid="issue-facts">
          <span data-testid="issue-draft">Draft</span>
          {issueFacts(issue, place.scheduled).map((fact) => (
            <span key={fact}>· {fact}</span>
          ))}
        </p>
        {chosen.length ? (
          <div className="flex flex-col gap-0.5 text-xs text-muted-foreground" data-testid="issue-chosen-from">
            {chosen.map((line) => (
              <p key={line}>{line}</p>
            ))}
          </div>
        ) : null}
        {body.focus.length ? (
          <p className="text-xs break-words text-muted-foreground" data-testid="issue-focus">
            Focus: {body.focus.join(", ")}
          </p>
        ) : null}
      </header>
      {body.inShort.length ? (
        <section className={`${PANEL} ${PAD} flex flex-col gap-1`} data-testid="issue-in-short">
          <h2 className={PANEL_TITLE}>In short</h2>
          <ul className="flex flex-col divide-y text-sm leading-relaxed">
            {body.inShort.map((line, i) => (
              <li key={i} className="py-2.5 break-words last:pb-0">
                {line}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {pills.length ? (
        <nav aria-label="Topics" data-testid="issue-topics">
          <ul className="flex flex-wrap gap-2">
            {pills.map((p) => (
              <li key={p.topic} className="flex min-w-0">
                {/* a filter-sized pill (DESIGN.md, Navigation → Filters): 32 px high, 44 on a phone; a jump inside the page */}
                <a href={`#${p.anchor}`} className="inline-flex min-h-11 min-w-0 items-center gap-2 rounded-full border border-ctl-border bg-ctl px-3.5 text-[13px] font-medium text-foreground hover:bg-ctl-hover sm:min-h-8">
                  <span className="break-words">{p.name}</span>
                  <span className="text-muted-foreground" data-testid="issue-topic-count">
                    {p.count}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}
      {body.topics.map((t) => (
        <Part key={t.topic} id={topicAnchor(t.topic)} title={t.name} testId={`issue-topic-${t.topic}`} items={t.items} />
      ))}
      {body.also.length ? <Part title="Also worth knowing" testId="issue-also" items={body.also} /> : null}
      {body.unread.length ? (
        <details className={PANEL} data-testid="issue-unread-list">
          <summary className="cursor-pointer px-[var(--card-pad)] py-3 text-sm font-semibold sm:px-[var(--card-pad-wide)]">Could not be read or not summarised ({unreadCount(body)})</summary>
          <ul className="flex flex-col divide-y border-t px-[var(--card-pad)] sm:px-[var(--card-pad-wide)]">
            {body.unread.map((item, i) => (
              <Unread key={i} item={item} />
            ))}
          </ul>
        </details>
      ) : null}
      {body.counts ? (
        <p className="text-xs text-muted-foreground" data-testid="issue-counts">
          {countLine(body.counts)}
        </p>
      ) : null}
      {hasLogo ? (
        <p className="text-xs text-muted-foreground" data-testid="issue-logo-credit">
          Logos: each institution&apos;s own, saved with the site or by its website through Hunter (logos.hunter.io).
        </p>
      ) : null}
    </article>
  );
}
