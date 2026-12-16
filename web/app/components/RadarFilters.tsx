// The Radar's two filter rows (SPEC-0013 REQ-1302–REQ-1304): institutions as card-style buttons in their groups, then
// the themes as one row of tabs. Both multi-select: a button adds or removes its value, "All" clears the row. Each is a
// link (server-rendered, the filters live in the address), so the page works without script. A selected button shows
// a tick and the accent border — never colour alone. Institutions with no feed a script can read are shown, greyed,
// with the reason, so the list says what is missing.
import Link from "next/link";
import { SourceLogo } from "./Logo";
import PillRow from "./PillRow";
import ThemeIcon from "./ThemeIcon";
import { keepCase } from "@/lib/keep-case";
import { GROUPS, INSTITUTIONS, MORE_INSTITUTIONS, type Institution } from "@/lib/radar-institutions";
import { themeStyle, type ThemeName } from "@/lib/radar-theme";
import { cn } from "@/lib/utils";

const CARD =
  "relative flex min-h-16 flex-col items-center justify-center gap-1 rounded-panel border bg-card px-1.5 py-2 text-center transition-colors";

function Tick() {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" className="absolute top-1 right-1 size-3.5 text-primary" fill="none" stroke="currentColor" strokeWidth={2.2}>
      <path d="M3.5 8.5l3 3 6-7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function InstitutionCard({ inst, count, selected, href }: { inst: Institution; count: number; selected: boolean; href: string }) {
  if (!inst.live) {
    return (
      <li>
        <span className={cn(CARD, "cursor-not-allowed border-dashed bg-muted/60")} title={`${inst.name}: no feed a script can read`} data-no-feed={inst.id}>
          <span className="grayscale">
            <SourceLogo name={inst.short} domain={inst.domain} size={24} />
          </span>
          <span className="text-xs font-medium leading-tight text-muted-foreground">{inst.short}</span>
          <span className="text-[11px] text-muted-foreground">no feed</span>
        </span>
      </li>
    );
  }
  return (
    <li>
      <Link
        href={href}
        scroll={false}
        aria-current={selected ? "true" : undefined}
        title={inst.name}
        className={cn(
          CARD,
          "hover:border-foreground/30",
          selected && "border-[var(--tint-border)] bg-[var(--tint)]",
        )}
      >
        {selected ? <Tick /> : null}
        <SourceLogo name={inst.short} domain={inst.domain} size={24} />
        <span className="text-xs font-medium leading-tight text-foreground">{inst.short}</span>
        <span className="text-[11px] text-muted-foreground tabular-nums">
          {count}
          <span className="sr-only"> items{selected ? ", selected" : ""}</span>
        </span>
      </Link>
    </li>
  );
}

export function InstitutionGrid({
  selected,
  counts,
  total,
  hrefFor,
  allHref,
}: {
  selected: string[];
  counts: Map<string, number>;
  total: number;
  hrefFor: (id: string) => string;
  allHref: string;
}) {
  const grid = "grid grid-cols-3 gap-2 sm:grid-cols-4 lg:flex lg:flex-wrap lg:[&>li]:w-28";
  const group = (list: readonly Institution[]) => (
    <ul className={grid}>
      {list.map((inst) => (
        <InstitutionCard
          key={inst.id}
          inst={inst}
          count={counts.get(inst.id) ?? 0}
          selected={selected.includes(inst.id)}
          href={hrefFor(inst.id)}
        />
      ))}
    </ul>
  );
  // institutions with no feed are not in their group: they come last, under "More" (REQ-1644)
  const more = MORE_INSTITUTIONS;
  const moreLabel = `More: ${more.map((i) => i.short).join(", ")}`;
  return (
    <nav aria-label="Institutions" className="flex flex-col gap-3">
      <ul className={grid}>
        <li>
          <Link
            href={allHref}
            scroll={false}
            aria-current={selected.length === 0 ? "true" : undefined}
            className={cn(CARD, "hover:border-foreground/30", selected.length === 0 && "border-[var(--tint-border)] bg-[var(--tint)]")}
          >
            {selected.length === 0 ? <Tick /> : null}
            <span className="text-sm font-semibold text-foreground">All</span>
            <span className="text-[11px] text-muted-foreground tabular-nums">
              {total}
              <span className="sr-only"> items</span>
            </span>
          </Link>
        </li>
      </ul>
      <div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:gap-x-8 lg:gap-y-3">
        {GROUPS.filter((g) => g !== "Other").map((g) => {
          const members = INSTITUTIONS.filter((i) => i.live && i.group === g);
          if (!members.length) return null;
          return (
            <section key={g} className="flex flex-col gap-1.5">
              <h2 className={cn("text-xs font-medium tracking-wide text-muted-foreground uppercase", keepCase(g))}>{g}</h2>
              {group(members)}
            </section>
          );
        })}
      </div>
      <details className="group flex flex-col gap-1.5" data-more="" open={more.some((i) => selected.includes(i.id)) || undefined}>
        <summary className={cn("flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-xs font-medium tracking-wide text-muted-foreground uppercase hover:text-foreground sm:min-h-8", keepCase(moreLabel))}>
          <span aria-hidden="true" className="transition-transform group-open:rotate-90">
            ›
          </span>
          {moreLabel}
        </summary>
        <div className="pt-1.5">{group(more)}</div>
      </details>
    </nav>
  );
}

export function ThemeTabs({
  themes,
  selected,
  counts,
  total,
  hrefFor,
  allHref,
}: {
  themes: ThemeName[];
  selected: ThemeName[];
  counts: Map<ThemeName, number>;
  total: number;
  hrefFor: (t: ThemeName) => string;
  allHref: string;
}) {
  const tab =
    "inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border bg-card px-3 text-[13px] whitespace-nowrap text-muted-foreground hover:text-foreground sm:min-h-8";
  const ON = "aria-[current=true]:border-[var(--tint-border)] aria-[current=true]:bg-[var(--tint)] aria-[current=true]:font-medium aria-[current=true]:text-foreground";
  return (
    <nav aria-label="Themes">
      <PillRow listClassName="gap-2">
        <li className="shrink-0">
          <Link
            href={allHref}
            scroll={false}
            aria-current={selected.length === 0 ? "true" : undefined}
            className={cn(tab, ON)}
          >
            All themes <span className="tabular-nums">{total}</span>
          </Link>
        </li>
        {themes.map((t) => {
          const style = themeStyle(t);
          const on = selected.includes(t);
          return (
            <li key={t} className="shrink-0">
              <Link
                href={hrefFor(t)}
                scroll={false}
                aria-current={on ? "true" : undefined}
                title={t}
                className={cn(tab, ON)}
              >
                <ThemeIcon icon={style.icon} />
                {style.short === t ? t : (
                  <>
                    <span aria-hidden="true">{style.short}</span>
                    <span className="sr-only">{t}</span>
                  </>
                )}
                <span className="tabular-nums">{counts.get(t) ?? 0}</span>
              </Link>
            </li>
          );
        })}
      </PillRow>
    </nav>
  );
}

/** A card's theme tag: the theme's neutral icon beside its name, both in the text colour. */
export function ThemeTag({ theme }: { theme: ThemeName }) {
  const style = themeStyle(theme);
  return (
    <span className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs text-foreground/85" data-theme-tag={theme}>
      <ThemeIcon icon={style.icon} size={13} />
      {theme}
    </span>
  );
}
