---
id: news-photos
type: domain
title: The site's own topic photos for news — each file's page, author, licence and date
status: living
updated: 2026-12-29
related:
  - "[[news-and-radar-sources]]"
  - "[[logos]]"
---

# The site's own topic photos for news

A news item without a picture of its own shows one of these 78 photos (the owner's order of 2026-12-28, task D-739): six
for each of eight topics, six general ones, and a Georgian set of 24 for News → Georgia and Georgia's country page. The
small file (336 × 224) is in `web/public/news/small/`, the large one (960 × 540, Today's main story) in
`web/public/news/large/`, both under the name in the first column.

- **Source.** Every photo was downloaded once, on 2026-12-28 (`banking-3`, `general-5` and `technology-6` on 2026-12-29), from the Wikimedia Commons
  page in its row; licence, author and date are as that page gave them on that day. None is from a news site. "(Unsplash)" in an address: the photo was
  published on Unsplash under CC0 before that site changed its licence in June 2017, as its Commons page records.
- **Licences.** Public domain and CC0 1.0 ask for nothing. CC BY
  ([2.0](https://creativecommons.org/licenses/by/2.0), [3.0](https://creativecommons.org/licenses/by/3.0),
  [4.0](https://creativecommons.org/licenses/by/4.0)) allows this use without a fee when the author, the licence with its
  link and the change are named: the page that shows such a photo names them in its line of sources, Today under the
  picture (`web/app/components/PhotoCredits.tsx`, `web/app/page.tsx`).
- **Changes.** Every photo was cropped and made smaller; on some, small signs or marks were blurred or the colour was
  softened. The licence of a file of ours is that of its original.
- **Checksums** (SHA-256) of both files of each photo: `web/lib/news-photos.json`, the same facts for the pages.
  `web/tests/news-photo-library.test.ts` compares the files, that list and this one, both ways.
- **To change a photo:** replace both files, its entry in `web/lib/news-photos.json` and its row here.

| File | What it shows | Author | Page | Licence | Date of the photo |
|---|---|---|---|---|---|
| `markets-1` | A dark screen with line charts of prices | Unknown author | <https://commons.wikimedia.org/wiki/File:Stock_market_charts_illustration.jpg> | CC0 1.0 | 2017-03-17 |
| `markets-2` | The high-rises of Frankfurt at dusk, seen over the river | Mathias Konrath konni | <https://commons.wikimedia.org/wiki/File:Frankfurt_Skyline_at_night_(Unsplash).jpg> | CC0 1.0 | 2017-04-23 |
| `markets-3` | High-rises of a city centre from above, snow on the roofs | Pablo Vargas shelterxcult | <https://commons.wikimedia.org/wiki/File:High-rises_from_above_(Unsplash).jpg> | CC0 1.0 | 2015-05-11 |
| `markets-4` | The skyline of Shanghai at dusk | Adi Constantin | <https://commons.wikimedia.org/wiki/File:Shanghai_skyline_unsplash.jpg> | CC0 1.0 | 2016-02-14 |
| `markets-5` | The towers of the City of London under a cloudy sky | Rob Bye robertbye | <https://commons.wikimedia.org/wiki/File:Cloudy_London_skyline_(Unsplash).jpg> | CC0 1.0 | 2016-11-29 |
| `markets-6` | High-rises half hidden in fog | Nick Hawkins nhawkns | <https://commons.wikimedia.org/wiki/File:Skyscrapers_in_fog_(Unsplash).jpg> | CC0 1.0 | 2015-06-26 |
| `economy-1` | A container ship at sea under clouds | Martin Dörsch | <https://commons.wikimedia.org/wiki/File:Container_ship_in_Koper_2013.jpg> | CC0 1.0 | 2013-05-25 |
| `economy-2` | A container terminal with cranes from above | chuttersnap | <https://commons.wikimedia.org/wiki/File:Large_cargo_port_(Unsplash).jpg> | CC0 1.0 | 2017-05-10 |
| `economy-3` | A motorway junction from the air | Irina Blok irinablok | <https://commons.wikimedia.org/wiki/File:Drone_view_of_highway_(Unsplash).jpg> | CC0 1.0 | 2015-04-20 |
| `economy-4` | Rows of trains in a rail yard | Maxim Melnikov bbsody | <https://commons.wikimedia.org/wiki/File:Train_station_and_tracks_(Unsplash).jpg> | CC0 1.0 | 2016-02-29 |
| `economy-5` | A motorway at night with light trails | Lee Aik Soon aiksooon | <https://commons.wikimedia.org/wiki/File:Highway_Architecture_(Unsplash).jpg> | CC0 1.0 | 2015-10-20 |
| `economy-6` | City roads beside green water from above | chuttersnap | <https://commons.wikimedia.org/wiki/File:Singapore_freeway_(Unsplash).jpg> | CC0 1.0 | 2016-12-05 |
| `companies-1` | An empty meeting room with a white table | Breather breather | <https://commons.wikimedia.org/wiki/File:Neat_conference_room_(Unsplash).jpg> | CC0 1.0 | 2016-11-15 |
| `companies-2` | The corner of an office building with narrow windows | Echo Grid echogrid | <https://commons.wikimedia.org/wiki/File:Gray_office_building_facade_(Unsplash).jpg> | CC0 1.0 | 2017-03-14 |
| `companies-3` | A curved glass facade seen from below | Etienne Boulanger etiennezou | <https://commons.wikimedia.org/wiki/File:Curved_architecture_of_a_reflective_building_with_multiple_glass_windows_in_Paris.jpg> | CC0 1.0 | 2016-12-29 |
| `companies-4` | A blue glass tower seen from below | Jonathan Simcoe jdsimcoe | <https://commons.wikimedia.org/wiki/File:Glass_building_corner_(Unsplash).jpg> | CC0 1.0 | 2016-08-17 |
| `companies-5` | An empty, bright workshop hall | Samuel Zeller samuelzeller | <https://commons.wikimedia.org/wiki/File:Assembly_Line_(Unsplash).jpg> | CC0 1.0 | 2015-04-09 |
| `companies-6` | A facade of blue glass and pale stone | Nicolas Tissot nft | <https://commons.wikimedia.org/wiki/File:Reality_and_virtuality_face-to-face_(Unsplash).jpg> | CC0 1.0 | 2017-03-05 |
| `technology-1` | Server racks with blue lights in a computing centre | ENERGY.GOV | <https://commons.wikimedia.org/wiki/File:Cable_racks_at_grid_computing_center,_Fermilab_with_blue_lights.jpg> | Public domain | 2007-09-26 |
| `technology-2` | A green circuit board close up | 總統府 | <https://commons.wikimedia.org/wiki/File:07.28_%E7%B8%BD%E7%B5%B1%E5%8F%83%E8%A8%AA%E3%80%8C%E9%A0%86%E5%BE%B7%E5%B7%A5%E6%A5%AD%E5%85%AC%E5%8F%B8%E3%80%8D_(50161358343).jpg> | CC BY 2.0 | 2020-07-28 |
| `technology-3` | Lines of program code on a screen, out of focus | Markus Spiske markusspiske | <https://commons.wikimedia.org/wiki/File:Code_on_computer_monitor_(Unsplash).jpg> | CC0 1.0 | 2017-02-14 |
| `technology-4` | Orange network cables in a switch | Campus Party Europa 2010 | <https://commons.wikimedia.org/wiki/File:D%C3%ADa_1._Campus_Party_Europa_2010_(4521478114).jpg> | CC BY 2.0 | 2010-04-14 |
| `technology-5` | Server racks | SolarKennedy (assumed by Commons) | <https://commons.wikimedia.org/wiki/File:Floridaserversfront1.jpg> | Public domain | 2005-09-27 |
| `technology-6` | A silicon wafer of chips on a light table | Rob Bulmahn | <https://commons.wikimedia.org/wiki/File:IMaGe_31072R_%E2%80%93_Silicon_Wafer_20120926.jpg> | CC BY 2.0 | 2012-09-26 |
| `energy-1` | Wind turbines on snowy hills | Jason Blackeye jeisblack | <https://commons.wikimedia.org/wiki/File:Produce_free_power_(Unsplash).jpg> | CC0 1.0 | 2017-02-23 |
| `energy-2` | Power lines over a field | Rodion Kutsaev frostroomhead | <https://commons.wikimedia.org/wiki/File:Powerlines_In_The_Pasture_(Unsplash).jpg> | CC0 1.0 | 2015-08-06 |
| `energy-3` | Ripe wheat with a harvester far behind | meriç tuna tuna59 | <https://commons.wikimedia.org/wiki/File:Harvesting_the_Wheat_Crop_(Unsplash).jpg> | CC0 1.0 | 2017-01-08 |
| `energy-4` | A power station at dusk | Viktor Kiryanov vki | <https://commons.wikimedia.org/wiki/File:Sunset_above_power_plant_(Unsplash).jpg> | CC0 1.0 | 2016-07-17 |
| `energy-5` | A field of solar panels from above | Wikideas1 | <https://commons.wikimedia.org/wiki/File:Blue_Prairie_Solar_Black_River_Falls,_Wisconsin.jpg> | CC0 1.0 | 2023-12-29 |
| `energy-6` | An intake tower at a dam and its lake | Ana Filipa Neves afilipa | <https://commons.wikimedia.org/wiki/File:Dam_Reservoir_(Unsplash).jpg> | CC0 1.0 | 2014-11-11 |
| `banking-1` | Stacks of coins, each higher than the last | kschneider2991 | <https://commons.wikimedia.org/wiki/File:Money-2180330_1920.jpg> | CC0 1.0 | 2017-03-27 |
| `banking-2` | An open round vault door | Ohio Redevelopment Projects - ODSA | <https://commons.wikimedia.org/wiki/File:Cleveland-Cleveland_Trust_Company_(OHPTC)_-_16193440688.jpg> | CC BY 2.0 | 2015-01-23 |
| `banking-3` | Numbered safe-deposit boxes in a bank vault | Fixedsun | <https://commons.wikimedia.org/wiki/File:Safe_Deposit_Boxes.png> | CC0 1.0 | 2024-10-19 |
| `banking-4` | Stone columns seen from below | Inma Ibáñez inmaa_ic | <https://commons.wikimedia.org/wiki/File:Columns_Salzburg_(Unsplash).jpg> | CC0 1.0 | 2015-07-24 |
| `banking-5` | A historic hall with arches and a painted ceiling | Crew crew | <https://commons.wikimedia.org/wiki/File:Chairs_in_an_elegant_building_(Unsplash).jpg> | CC0 1.0 | 2016-04-26 |
| `banking-6` | Shelves with files and boxes in an archive | Samuel Zeller samuelzeller | <https://commons.wikimedia.org/wiki/File:Archive_storage_(Unsplash).jpg> | CC0 1.0 | 2016-08-02 |
| `world-1` | A map with coloured pins | delfi de la Rua delfidelarua7 | <https://commons.wikimedia.org/wiki/File:Map_with_colorful_pins_(Unsplash).jpg> | CC0 1.0 | 2016-10-20 |
| `world-2` | An empty conference hall with microphones | Andreas Praefcke | <https://commons.wikimedia.org/wiki/File:BMF_Europasaal.jpg> | CC BY 3.0 | 2007-04 |
| `world-3` | A large empty round table in a reception hall | Sandstein | <https://commons.wikimedia.org/wiki/File:Bernerhof_Large_Salon.jpg> | CC BY 3.0 | 2008-09-13 |
| `world-4` | An empty council chamber | Antti Leppänen | <https://commons.wikimedia.org/wiki/File:S%C3%A4yn%C3%A4tsalo_Town_Hall_council_chamber_towards_back.jpg> | CC BY 4.0 | 2024-07-06 |
| `world-5` | A hand holding a compass in front of hills | Heidi Sandstrom. sandstromfilm | <https://commons.wikimedia.org/wiki/File:Photograph_of_a_compass_being_held_upright.jpg> | CC0 1.0 | 2016-08-06 |
| `world-6` | A glass dome from inside | chuttersnap | <https://commons.wikimedia.org/wiki/File:Inside_a_building_with_a_dome_(Unsplash).jpg> | CC0 1.0 | 2017-03-27 |
| `conflict-1` | A large dish antenna before dark hills | Galen Crout galen_crout | <https://commons.wikimedia.org/wiki/File:Satellite_Antenna_Skyward_(Unsplash).jpg> | CC0 1.0 | 2016-12-14 |
| `conflict-2` | A wire fence, a road out of focus behind it | Ibrahim Boran ibrahimboran | <https://commons.wikimedia.org/wiki/File:Road_behind_a_fence_(Unsplash).jpg> | CC0 1.0 | 2016-10-27 |
| `conflict-3` | A security camera on a brick wall | Rishabh Varshney rishabh | <https://commons.wikimedia.org/wiki/File:Outdoor_cctv_(Unsplash).jpg> | CC0 1.0 | 2016-09-19 |
| `conflict-4` | A padlock and chain on a gate | Jason Blackeye jeisblack | <https://commons.wikimedia.org/wiki/File:Greece_padlocked_fence_(Unsplash).jpg> | CC0 1.0 | 2017-01-30 |
| `conflict-5` | Cargo ships on a grey horizon | Tim Mossholder timmossholder | <https://commons.wikimedia.org/wiki/File:Monochrome_ships_on_horizon_(Unsplash).jpg> | CC0 1.0 | 2014-11-02 |
| `conflict-6` | An empty road towards mountains | Jesse Collins jtc | <https://commons.wikimedia.org/wiki/File:Desert_Journey_(Unsplash).jpg> | CC0 1.0 | 2016-07-26 |
| `general-1` | A bridge disappearing in fog | Liane Metzler liane | <https://commons.wikimedia.org/wiki/File:Fog_over_a_bridge_(Unsplash).jpg> | CC0 1.0 | 2015-08-16 |
| `general-2` | A sea of houses under fog | Lauren Livingston laurenlivingston | <https://commons.wikimedia.org/wiki/File:Foggy_Cityscape_(Unsplash).jpg> | CC0 1.0 | 2014-12-21 |
| `general-3` | An old library hall with lamps | Mike Wilson mkwlsn | <https://commons.wikimedia.org/wiki/File:Impressive_library_collection_(Unsplash).jpg> | CC0 1.0 | 2016-07-04 |
| `general-4` | A spiral staircase from above | chuttersnap | <https://commons.wikimedia.org/wiki/File:Spiral_staircase_(Unsplash).jpg> | CC0 1.0 | 2016-12-23 |
| `general-5` | A globe in front of white window shutters | Andrew Neel andrewtneel | <https://commons.wikimedia.org/wiki/File:THE_REMEDY_IS_TRAVEL_(Unsplash).jpg> | CC0 1.0 | 2017-01-01 |
| `general-6` | Mountains under clouds | Jordan Sanchez | <https://commons.wikimedia.org/wiki/File:Mestia_mountains.jpg> | CC0 1.0 | 2016-03-07 |
| `ge-economy-1` | Port cranes in Batumi | Андрей Бобровский | <https://commons.wikimedia.org/wiki/File:%D0%93%D1%80%D1%83%D0%B7%D0%B8%D1%8F_-_panoramio_(21).jpg> | CC BY 3.0 | 2011-05-30 |
| `ge-economy-2` | Grapes in a vineyard in Tsinandali, Kakheti | ArcoVanDutch | <https://commons.wikimedia.org/wiki/File:Vineyard_in_Georgia_-_2018.jpg> | CC BY 4.0 | 2018-09-01 |
| `ge-economy-3` | The Enguri dam | Lika2672 at Georgian Wikipedia | <https://commons.wikimedia.org/wiki/File:%E1%83%94%E1%83%9C%E1%83%92%E1%83%A3%E1%83%A0%E1%83%98%E1%83%A1_%E1%83%B0%E1%83%98%E1%83%93%E1%83%A0%E1%83%9D%E1%83%94%E1%83%9A%E1%83%94%E1%83%A5%E1%83%A2%E1%83%A0%E1%83%9D%E1%83%A1%E1%83%90%E1%83%93%E1%83%92%E1%83%A3%E1%83%A0%E1%83%98.jpg> | Public domain | 2006 |
| `ge-economy-4` | Pomegranates in a crate in Tbilisi | Adrian Scoffham adrianpure | <https://commons.wikimedia.org/wiki/File:Tbilisi,_Georgia_(Unsplash_IO7q_2E2Vk).jpg> | CC0 1.0 | 2017-02-04 |
| `ge-economy-5` | The bay and harbour of Batumi with a big wheel | Andrew Milligan sumo | <https://commons.wikimedia.org/wiki/File:Black_Sea_port_at_Batumi,_Georgia.jpg> | CC BY 2.0 | 2019-01-12 |
| `ge-economy-6` | Ships in the port of Batumi | Khuroshvili Ilya from Moscow, Russia | <https://commons.wikimedia.org/wiki/File:Port_of_Batumi,_Georgia.jpg> | CC BY 2.0 | 2013-09-12 |
| `ge-banking-1` | A tall tower above old roofs in Tbilisi | Alexkom000 | <https://commons.wikimedia.org/wiki/File:2024-05-20_A_view_of_Tbilisi_from_a_building_on_Pier_Kobakhidze_street_1.jpg> | CC BY 4.0 | 2024-05-20 |
| `ge-banking-2` | The business quarter of Tbilisi from Mtatsminda | Alexkom000 | <https://commons.wikimedia.org/wiki/File:2025-03-29_View_of_Tbilisi_from_Mtatsminda.jpg> | CC BY 4.0 | 2025-03-29 |
| `ge-banking-3` | Towers of Batumi behind a park | Dalibor Z. Chvatal | <https://commons.wikimedia.org/wiki/File:Batumi,_Georgia_-_panoramio_(13).jpg> | CC BY 3.0 | 2013-07-27 |
| `ge-banking-4` | The seafront of Batumi with the Alphabet Tower at sunset | tomasz przechlewski from Sopot, Poland | <https://commons.wikimedia.org/wiki/File:Batumi_beach_(84).jpg> | CC BY 2.0 | 2015-08-28 |
| `ge-banking-5` | The roofs and towers of Batumi | Andrew Milligan sumo | <https://commons.wikimedia.org/wiki/File:Argo_Cable_Car,_Batumi_(51154202808).jpg> | CC BY 2.0 | 2019-01-13 |
| `ge-banking-6` | Tbilisi at nightfall with the television tower | Kober | <https://commons.wikimedia.org/wiki/File:Old_Tbilisi._Feb_2014_05.JPG> | CC0 1.0 | 2014-02-28 |
| `ge-politics-1` | The city hall building on Freedom Square in Tbilisi, upper floors | Andrew Milligan sumo | <https://commons.wikimedia.org/wiki/File:Burberry_Boutique,_Tbilisi,_Georgia_(40275876574).jpg> | CC BY 2.0 | 2018-02-11 |
| `ge-politics-2` | The facade of a public building in Tbilisi | Alsandro | <https://commons.wikimedia.org/wiki/File:Geosupremecourt.jpg> | Public domain | 2007 |
| `ge-politics-3` | The marine station of Batumi | Viggen | <https://commons.wikimedia.org/wiki/File:Batumi_marine_station.jpg> | CC BY 3.0 | 2009-10-09 |
| `ge-politics-4` | The opera house of Tbilisi at night | Gytis | <https://commons.wikimedia.org/wiki/File:Building_in_Rustaveli_str._TbilisiPastatas_Rustaveli_gatv%C4%97je_Tbilisyje.jpg> | CC BY 2.0 | 2009-08-25 |
| `ge-politics-5` | The river in Tbilisi and the former presidential palace | Kober | <https://commons.wikimedia.org/wiki/File:Rike_and_the_Presidential_Palace_in_Tbilisi_2010.jpg> | Public domain | 2010-08-01 |
| `ge-politics-6` | The State Chancellery in Tbilisi with a fountain | ufukonen | <https://commons.wikimedia.org/wiki/File:2004_Fountains_in_Tbilisi_-_panoramio.jpg> | CC BY 3.0 | 2004-05-24 |
| `ge-general-1` | Old towers of Mestia, Svaneti, before snowy mountains | Anne Sande | <https://commons.wikimedia.org/wiki/File:Mestia_April_2025.jpg> | CC BY 4.0 | 2025-04-17 |
| `ge-general-2` | Snowy mountains at Gudauri | Alexey Okhrimenko alexeyok | <https://commons.wikimedia.org/wiki/File:Gudauri_Ski_Resort,_Gudauri,_Georgia_(Unsplash).jpg> | CC0 1.0 | 2017-03-12 |
| `ge-general-3` | Houses of Sighnaghi on a green hill | Max Dawncat | <https://commons.wikimedia.org/wiki/File:2015-05-03_Signagi.jpg> | CC BY 2.0 | 2015-05-03 |
| `ge-general-4` | Sunrise over Tbilisi | Alexkom000 | <https://commons.wikimedia.org/wiki/File:2023-10-04_Sunrise_in_Tbilisi_in_December_02.jpg> | CC BY 4.0 | 2023-12-04 |
| `ge-general-5` | Old Tbilisi, the river and the Bridge of Peace | Alexkom000 | <https://commons.wikimedia.org/wiki/File:2023-12-02_View_of_Tbilisi_05.jpg> | CC BY 4.0 | 2023-12-02 |
| `ge-general-6` | The Narikala fortress above old Tbilisi | U.S. Army photo by Sgt. LaShic Patterson | <https://commons.wikimedia.org/wiki/File:2CR_concludes_AgS19_with_cultural_day_(5678625).jpg> | Public domain | 2019-08-10 |
