---
id: country-photos-and-flags
type: domain
title: The photo and the flag of each country page — each file's page, author, licence and date
status: living
updated: 2026-12-30
related:
  - "[[news-photos]]"
  - "[[logos]]"
---

# The photo and the flag of each country page

Each of the ten country pages of Economy has a photo band behind its title and a small flag beside its name (the owner's
order of 2026-12-28, task D-742). The files are the site's own: `web/public/country/<code>-wide.webp` (2000 × 400, from
640 px of screen width up), `<code>-narrow.webp` (828 × 264, a phone) and `web/public/flags/<code>.svg`.

- **Source.** Every file was downloaded once, on 2026-12-28 (Azerbaijan's photo on 2026-12-29), from the Wikimedia Commons
  page in its row; licence, author and date are as that page gave them on that day. "(Unsplash)" in an address, or `unsplash` in it: the photo was
  published on Unsplash under CC0 before that site changed its licence in June 2017, as its Commons page records.
- **Licences.** Public domain and CC0 1.0 ask for nothing. CC BY allows this use without a fee when the author, the
  licence with its link and the change are named: the page that shows such a photo names them in its line of sources
  (`BandCredit` in `web/app/components/PhotoCredits.tsx`). Seven of the ten photos ask for it. A flag's drawing is in the
  public domain; the use of a flag may have rules of its own in its country, which its Commons page mentions.
- **Checksums** (SHA-256) of every file, and the same facts for the pages: `web/lib/country-faces.json`.
  `web/tests/country-faces.test.tsx` compares the files, that list and this one, and reads each SVG for anything that is
  not a drawing. A flag's line ends are LF, as the repository keeps text (three came with CRLF); nothing else of it changed
  beyond its row.
- **To replace a photo:** put the two new files in the same place under the same names, and change its row here and its
  entry in `web/lib/country-faces.json`; `web/e2e/country-faces.spec.ts` measures the title's contrast on it again.

## Photos

| File | Page of the site | What it shows | Its page | Author | Licence | Taken | Changes |
|---|---|---|---|---|---|---|---|
| `ge` | georgia | Tbilisi with the Sameba cathedral | <https://commons.wikimedia.org/wiki/File:2014-07-22_Cityscape_of_Tbilisi.jpg> | Nicolas de Camaret | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0) | 2014-07-22 | cropped, made smaller |
| `us` | united-states | The Tidal Basin in Washington with the Washington Monument and the Jefferson Memorial | <https://commons.wikimedia.org/wiki/File:Tidal_Basin_in_Spring.jpg> | Eric C. Gutierrez | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0) | 2015-04-17 | cropped, made smaller |
| `ea` | euro-area | Frankfurt: the skyline over the river Main | <https://commons.wikimedia.org/wiki/File:20230103_Skylines_of_Frankfurt_am_Main_02.jpg> | Flocci Nivis | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0) | 2023-01-03 | cropped, made smaller |
| `gb` | united-kingdom | London: Westminster Bridge and the clock tower at dusk | <https://commons.wikimedia.org/wiki/File:Westminster_Bridge_seen_from_the_south_2016-unsplash.jpg> | Thomas Kelley | CC0 1.0 | 2016-09-15 | cropped, made smaller |
| `jp` | japan | Tokyo with Tokyo Tower at dusk | <https://commons.wikimedia.org/wiki/File:Shiba-koen,_aerial_view_on_Tokyo_Tower_at_dusk_(Unsplash).jpg> | Kazuend | CC0 1.0 | 2015-07-14 | cropped, made smaller |
| `kz` | kazakhstan | Astana: the city centre over the river Ishim | <https://commons.wikimedia.org/wiki/File:Central_Downtown_Astana_pamorama.jpg> | Ken and Nyetta | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0) | 2011-10-09 | cropped, made smaller |
| `uz` | uzbekistan | Samarkand: the Registan square in the evening | <https://commons.wikimedia.org/wiki/File:Samarkand_Madrasas.jpg> | miketnorton | [CC BY 2.0](https://creativecommons.org/licenses/by/2.0) | 2016-08-08 | cropped, made smaller |
| `kg` | kyrgyzstan | Bishkek with the snowy mountains of the Ala-Too range | <https://commons.wikimedia.org/wiki/File:Bishkek.jpg> | Almutamid | Public domain | 2008-04 | cropped, made smaller |
| `am` | armenia | Yerevan with Mount Ararat | <https://commons.wikimedia.org/wiki/File:Mount_Ararat_and_the_Yerevan_skyline_in_spring_(50mm).jpg> | Սէրուժ Ուրիշեան (Serouj Ourishian) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0) | 2016-04-18 | cropped, made smaller |
| `az` | azerbaijan | Baku: the Flame Towers above the city and the bay, seen from the hill | <https://commons.wikimedia.org/wiki/File:Baku_Botanical_Garden_19.jpg> | Press Service of the President of the Republic of Azerbaijan | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0) | 2024-11-28 | cropped, made smaller |

## Flags

| File | What it shows | Its page | Author | Licence | Version of | Changes |
|---|---|---|---|---|---|---|
| `ge` | Flag of Georgia | <https://commons.wikimedia.org/wiki/File:Flag_of_Georgia.svg> | Last update by MapGrid SKopp | Public domain | 2023-12-28 | none |
| `us` | Flag of the United States | <https://commons.wikimedia.org/wiki/File:Flag_of_the_United_States.svg> | Uploaded by Dbenbenn ; edited by users such as Zscout370 , Jacobolus , Indolences , and Technion . | Public domain | 2024-05-24 | none |
| `ea` | Flag of the European Union | <https://commons.wikimedia.org/wiki/File:Flag_of_Europe.svg> | User:Verdy p , User:-xfi- , User:Paddu , User:Nightstallion , User:Funakoshi , User:Jeltz , User:Dbenbenn , User:Zscout370 | Public domain | 2026-02-20 | none |
| `gb` | Flag of the United Kingdom | <https://commons.wikimedia.org/wiki/File:Flag_of_the_United_Kingdom_(3-5).svg> | Original: Acts of Union 1800 Vector: Yaddah | Public domain | 2025-07-26 | none |
| `jp` | Flag of Japan | <https://commons.wikimedia.org/wiki/File:Flag_of_Japan.svg> | Various | Public domain | 2009-09-16 | none |
| `kz` | Flag of Kazakhstan | <https://commons.wikimedia.org/wiki/File:Flag_of_Kazakhstan.svg> | Shaken Niyazbekop | Public domain | 2023-04-24 | removed an unused XML namespace (vecta.io) |
| `uz` | Flag of Uzbekistan | <https://commons.wikimedia.org/wiki/File:Flag_of_Uzbekistan.svg> | Farhod Yoʻldoshev | Public domain | 2026-12-27 | none |
| `kg` | Flag of Kyrgyzstan | <https://commons.wikimedia.org/wiki/File:Flag_of_Kyrgyzstan.svg> | Shakiev N.T., Primov U.B. | Public domain | 2026-03-31 | none |
| `am` | Flag of Armenia | <https://commons.wikimedia.org/wiki/File:Flag_of_Armenia.svg> | Original: Stepan Malkhasyants Vector: SKopp | Public domain | 2025-12-02 | none |
| `az` | Flag of Azerbaijan | <https://commons.wikimedia.org/wiki/File:Flag_of_Azerbaijan.svg> | SKopp and others | Public domain | 2021-07-09 | none |

## The flags of all other countries

Research (the owner's order of 2026-12-30, part 1, point 8) shows a flag for each of the 211 entries of its list of
countries, `web/lib/research-countries.json`. The ten above stay as they are. The other **201** files of `web/public/flags`
are the 4x3 drawings of the package **flag-icons, version 7.10.0**, unchanged, taken on 2026-12-30 as a plain archive from
the npm registry and not installed: <https://registry.npmjs.org/flag-icons/-/flag-icons-7.10.0.tgz>, SHA-256
`c2d5c433157b9acc4b712559ad4333405f781d77be14925e787a8e5885d1872b`.

- `ea` (Euro area) and `eu` (European Union) show the same flag in two drawings, 3:2 and 4:3.
- Afghanistan has the three-colour flag of the former republic, Syria the green, white and black one with three stars.
- Five are heavy because of their coats of arms: `rs` 182 KB, `bo` 102, `mx` 85, `es` 81, `sv` 77. In a list they load only
  when they come near the screen.
- `web/tests/research-countries.test.tsx` holds the files and the list together and reads each SVG for anything that is not
  a drawing.
- The names in English and Georgian are those of Unicode CLDR 48; most of the other names, the Georgian ones among them,
  were written by hand and have not been checked by a Georgian reader.

The licence of flag-icons, word for word; it asks that this text go with the files:

```
The MIT License (MIT)

Copyright (c) 2013 Panayiotis Lipiridis

Permission is hereby granted, free of charge, to any person obtaining a copy of
this software and associated documentation files (the "Software"), to deal in
the Software without restriction, including without limitation the rights to
use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies
of the Software, and to permit persons to whom the Software is furnished to do
so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
