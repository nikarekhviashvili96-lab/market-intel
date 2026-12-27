// A page that is not found, in the site's own look (D-714; the owner's order of 2026-12-26: "so that no old look is
// left"). Without this file the framework draws its own page, which sets a white background and black text whatever
// the theme. It says the framework's own sentence and nothing else: the same page answers an address that does not
// exist and one the reader may not open, so it must not tell the two apart or name what stands there.
import Link from "next/link";
import { PageTitle } from "@/app/components/PageTitle";

export default function NotFound() {
  return (
    <main className="flex flex-col gap-[var(--card-gap)]">
      <PageTitle title="Not found" />
      <div className="flex flex-col items-start gap-2 rounded-panel border bg-card p-[var(--card-pad)] sm:p-[var(--card-pad-wide)]">
        <p className="type-body text-ink-2">This page could not be found.</p>
        <Link href="/" className="type-body inline-flex min-h-11 items-center text-primary underline underline-offset-2">
          Back to Today
        </Link>
      </div>
    </main>
  );
}
