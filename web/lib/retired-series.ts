// Series taken off the site on the owner's word: their rows stay in the database, and /series/<id> answers the site's
// normal "not found" for everyone. 2026-12-25 (D-096): the seven series of the Pension Fund of Georgia.
const RETIRED = new Set(["PFGNAV", "PFGUNITCONS", "PFGUNITBAL", "PFGUNITDYN", "PFGPARTICIPANTS", "PFGBENEFICIARIES", "PFGPAIDOUT"]);

export function isRetired(seriesId: string): boolean {
  return RETIRED.has(seriesId);
}
