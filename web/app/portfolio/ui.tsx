// Small shared pieces of the Portfolio section (SPEC-0005): the form controls in the site's theme, the line that
// answers an action, and what the section shows to someone who is not the owner.
import { NoAccess, NoAccessBody } from "@/app/components/Page";
import { cn } from "@/lib/utils";
import type { Gate } from "@/lib/load-portfolio";

export const inputClass =
  "h-11 w-full min-w-0 rounded-md border bg-card px-3 text-sm shadow-xs outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/30 aria-invalid:border-[var(--down)]";

const BUTTON = {
  primary: "bg-primary text-primary-foreground hover:bg-primary/90",
  outline: "border bg-card hover:bg-hover",
  ghost: "text-muted-foreground hover:bg-hover hover:text-foreground",
  danger: "bg-[var(--down)] text-white hover:opacity-90",
} as const;

export function buttonClass(variant: keyof typeof BUTTON = "primary", className?: string): string {
  return cn(
    "inline-flex h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-md px-4 text-sm font-medium whitespace-nowrap transition-colors disabled:pointer-events-none disabled:opacity-50",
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
    <div className="flex max-w-2xl flex-col gap-2 rounded-xl border bg-card p-4 text-sm">
      <p className="font-medium">One setup step is still open.</p>
      <p className="text-muted-foreground">
        The database&apos;s <code>portfolio</code> schema is not yet switched on for the site. In Supabase: Project Settings →
        Data API → Exposed schemas → add <code>portfolio</code> → Save. Then reload this page.
      </p>
    </div>
  );
}
