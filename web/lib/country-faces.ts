// The face of each country page of Economy (D-742): its photo and its flag, files of the site (web/public/country,
// web/public/flags). Where each came from and under which licence: docs/domain/country-photos-and-flags.md; the same
// facts for the pages: lib/country-faces.json, by the last part of a country's address. Read on the server: a page hands
// the browser only the flags of the tabs its reader sees (components/Menu.tsx).
import faces from "./country-faces.json";
import type { PhotoCredit } from "./topic-photo";

export type Flag = { code: string; ratio: number };
type Face = { code: string; photo: PhotoCredit & { credit_needed: boolean }; flag: { ratio: number } };

const FACES: Record<string, Face | undefined> = faces;

export const flagOf = (slug: string): Flag | undefined => {
  const face = FACES[slug];
  return face && { code: face.code, ratio: face.flag.ratio };
};

const OTHER_NAMES: Record<string, string | undefined> = { usa: "united-states", us: "united-states", "united-states-of-america": "united-states", uk: "united-kingdom", "great-britain": "united-kingdom", "kyrgyz-republic": "kyrgyzstan", eurozone: "euro-area" };
/** The flag of a country whose name somebody typed; most countries have none here. */
export function flagOfName(name: string): Flag | undefined {
  const slug = name.trim().toLowerCase().replace(/^the\s+/, "").replace(/\./g, "").replace(/\s+/g, "-");
  const known = Object.hasOwn(OTHER_NAMES, slug) ? OTHER_NAMES[slug] : slug;
  return known && Object.hasOwn(FACES, known) ? flagOf(known) : undefined;
}

/** The flags of a row of tabs, by address: a country's page has one, any other address none. */
export const flagsOf = (tabs: readonly (readonly [href: string, ...unknown[]])[]): Record<string, Flag> =>
  Object.fromEntries(
    tabs.flatMap(([href]) => {
      const flag = href.startsWith("/economy/") ? flagOf(href.slice("/economy/".length)) : undefined;
      return flag ? [[href, flag]] : [];
    }),
  );

/** The two files of the photo: from 640 px of screen width up, and a phone's. */
export const bandOf = (slug: string): { wide: string; narrow: string } | undefined => {
  const face = FACES[slug];
  return face && { wide: `/country/${face.code}-wide.webp`, narrow: `/country/${face.code}-narrow.webp` };
};

/** What the photo's licence asks the page to name; nothing when it asks for nothing. */
export const bandCreditOf = (slug: string): PhotoCredit | undefined => {
  const photo = FACES[slug]?.photo;
  return photo?.credit_needed ? photo : undefined;
};
