// Series taken off the site on the owner's word: their rows stay in the database, and /series/<id> answers the site's
// normal "not found" for everyone. None now: the seven series of the Pension Fund of Georgia stood here on 2026-12-25
// (D-096) and were put back the same day, when the owner changed that decision.
const RETIRED: ReadonlySet<string> = new Set<string>();

export function isRetired(seriesId: string): boolean {
  return RETIRED.has(seriesId);
}
