// The countries to choose from for a company (SPEC-0028 REQ-2806): those of the site's own list, by their two letters. Read on the server alone: the
// browser gets the finished choices.
import list from "@/lib/research-countries.json";
import { countryTitle } from "./traits";

export const COUNTRY_CHOICES: [string, string][] = (list as [string, ...unknown[]][])
  .map(([code]) => code.toUpperCase())
  .filter((code) => /^[A-Z]{2}$/.test(code) && countryTitle(code) !== code)
  .map((code): [string, string] => [code, countryTitle(code)])
  .sort((a, b) => a[1].localeCompare(b[1], "en"));
