// REQ-1642: uppercase styling never changes a mixed-case abbreviation. The dark theme sets every heading in capitals
// (globals.css --heading-case), which would turn "IFIs" into "IFIS" and "BoE" into "BOE". A label that mixes cases
// inside one word (IFIs, BoE, iShares) is shown as written: the element takes the .keep-case class.
const MIXED = /\b[A-Z]{2,}[a-z]+\b|\b[A-Za-z]*[a-z][A-Z]+[A-Za-z]*\b/;

/** True for a label with a mixed-case abbreviation in it ("IFIs", "BoE"); false for plain words and all-capitals. */
export function hasMixedCaseAbbreviation(label: string): boolean {
  return MIXED.test(label);
}

/** The class an element needs so that its capitals style cannot change the label: "keep-case" or "". */
export function keepCase(label: string): string {
  return hasMixedCaseAbbreviation(label) ? "keep-case" : "";
}
