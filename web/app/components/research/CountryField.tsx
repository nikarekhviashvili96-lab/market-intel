"use client";

// The country of a Research report (the owner's order of 2026-12-30, part 1, point 7): after the first letters a short list
// with the flag and the name, chosen by a click, a tap or Enter. How a name is found, and that nothing outside the list can
// be started: lib/research-countries.ts. A name typed whole ("UK") counts as chosen; its flag in the field says so.
import FlagMark from "@/app/components/FlagMark";
import { countryNamed, searchCountries } from "@/lib/research-countries";
import { COUNTRY_MAX, NO_COUNTRY } from "@/lib/research-request";
import Combobox from "./Combobox";

export default function CountryField(field: { value: string; onValue: (value: string) => void; className: string }) {
  const found = searchCountries(field.value);
  const chosen = countryNamed(field.value);
  return (
    <Combobox
      label="Country"
      listLabel="Countries"
      placeholder="Type a country"
      maxLength={COUNTRY_MAX}
      names={found.map((country) => country.name)}
      mark={(name) => (
        // the flags differ in width; the names stand in one column
        <span className="flex w-8 shrink-0 justify-center">
          <FlagMark flag={found.find((country) => country.name === name)!.flag} height={16} lazy />
        </span>
      )}
      end={chosen ? <FlagMark flag={chosen.flag} height={16} /> : null}
      none={NO_COUNTRY}
      opensOnEntry={!chosen}
      sensible={chosen?.name ?? (found.length === 1 ? found[0].name : null)}
      {...field}
    />
  );
}
