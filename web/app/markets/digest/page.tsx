// The digest archive, /markets/digest (SPEC-0008 REQ-805): the good digests by date, newest first. Owner only, read per
// request through row-level security; a reader without access sees the empty note.
import { Suspense } from "react";
import DigestCard from "@/app/components/DigestCard";
import { NoData, PageHeader } from "@/app/components/Page";
import { formatDate } from "@/lib/format";
import { loadDigests } from "@/lib/load-digest";
import { createClient } from "@/lib/supabase/server";

export default function DigestArchive() {
  return (
    <Suspense fallback={<p className="text-sm text-muted-foreground">Loading…</p>}>
      <ArchivePage />
    </Suspense>
  );
}

async function ArchivePage() {
  const supabase = await createClient();
  const digests = await loadDigests(supabase, 60);
  return (
    <main className="flex flex-col gap-6">
      <PageHeader
        title="Digest"
        description="The daily AI digest, newest first. Claude writes the words; every number comes from the stored data and is checked before it is shown."
      />
      {digests.length ? (
        <ol className="flex flex-col gap-4" aria-label="Digests by date">
          {digests.map((d) => (
            <li key={d.id}>
              <DigestCard digest={d} title={formatDate(d.date)} archiveLink={false} />
            </li>
          ))}
        </ol>
      ) : (
        <NoData>No digest has been written yet.</NoData>
      )}
    </main>
  );
}
