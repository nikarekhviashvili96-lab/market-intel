// Small shared pieces of the Portfolio section (SPEC-0005): the form controls in the site's theme, the line that
// answers an action, and what the section shows to someone who is not the owner.
import { NoAccess, NoAccessBody } from "@/app/components/Page";
import { cn } from "@/lib/utils";
import type { Gate } from "@/lib/load-portfolio";

export const inputClass =
  "h-[var(--ctl-h)] w-full min-w-0 rounded-ctl border border-ctl-border bg-ctl px-3 text-sm outline-none placeholder:text-ink-3 focus-visible:border-accent focus-visible:shadow-[0_0_0_3px_var(--halo)] focus-visible:outline-none disabled:cursor-not-allowed disabled:border-[var(--ctl-border-disabled)] disabled:bg-[var(--ctl-disabled)] disabled:text-[var(--ink-disabled)] aria-invalid:border-[var(--down)]";

const BUTTON = {
  primary: "bg-accent text-accent-on shadow-[var(--btn-shadow)] hover:bg-accent-hover active:bg-accent-press",
  outline: "border border-ctl-border bg-ctl shadow-[var(--btn-shadow)] hover:border-[var(--ctl-border-hover)] hover:bg-ctl-hover active:bg-ctl-press",
  ghost: "text-ink-2 hover:bg-hover hover:text-ink",
  danger: "text-down-text hover:bg-[color-mix(in_srgb,var(--down)_12%,transparent)]",
} as const;

export function buttonClass(variant: keyof typeof BUTTON = "primary", className?: string): string {
  return cn(
    "inline-flex h-[var(--ctl-h)] min-h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-ctl px-4 text-sm font-semibold whitespace-nowrap transition-colors disabled:pointer-events-none disabled:opacity-50 dark:uppercase dark:tracking-[0.04em]",
    BUTTON[variant],
    className,
  );
}

export function Field({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <label className={cn("flex min-w-0 flex-col gap-1 text-xs font-medium text-muted-foreground", className)}>
      {label}
      {children}
    </label>
  );
}

export function ActionMessage({ state }: { state: { ok: boolean; message: string } | null }) {
  if (!state) return null;
  return (
    <p role="status" className={cn("text-sm", state.ok ? "text-muted-foreground" : "text-[var(--down-text)]")}>
      {state.message}
    </p>
  );
}

/** `framed`: the page's own `<main>` and title are already on screen (SPEC-0016 REQ-1606), so only the message is drawn. */
export function GateMessage({ gate, framed = false }: { gate: Gate; framed?: boolean }) {
  if (gate.kind === "no-role") return framed ? <NoAccessBody /> : <NoAccess />;
  if (gate.kind === "not-owner") {
    return <p className="text-sm text-muted-foreground">The Portfolio section holds the owner&apos;s personal records and is shown only to the owner.</p>;
  }
  return (
    <div className="flex max-w-2xl flex-col gap-2 rounded-panel border bg-card p-4 text-sm">
      <p className="font-medium">One setup step is still open.</p>
      <p className="text-muted-foreground">
        The database&apos;s <code>portfolio</code> schema is not yet switched on for the site. In Supabase: Project Settings →
        Data API → Exposed schemas → add <code>portfolio</code> → Save. Then reload this page.
      </p>
    </div>
  );
}
