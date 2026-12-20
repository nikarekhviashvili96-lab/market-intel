"""Owner, 2026-12-20: a Google News item enters the Georgia section only when its title names the country or its
publisher is a Georgian or regional outlet (ingest.feeds.is_country); the US-state rules (is_us_state) stay as a
second layer. Checked on the whole answer fetched live on 2026-12-20
(tests/fixtures/georgia/google_news_georgia_2026-12-20.xml, 100 items, saved as sent), every item labelled by hand."""

from __future__ import annotations

import xml.etree.ElementTree as ET
from pathlib import Path

import pytest

from ingest.feeds import (
    _MATCH_PAGE,
    _NOT_CARRIED,
    GEORGIA_PUBLISHERS,
    is_country,
    is_lifestyle,
    is_us_state,
    parse_google_news,
    strip_publisher,
)

FRESH = (Path(__file__).parent / "fixtures" / "georgia" / "google_news_georgia_2026-12-20.xml").read_bytes()

C = "country"  # news about Georgia the country
U = "us_state"  # about the US state (or US sport that the word "Georgia's" brought in) — must never be kept
L = "listing"  # names a place in the country but is not news: a flight timetable, a club's page, a designer's profile

# Every item of the answer, in the feed's order: (label, publisher, title without the trailing " - Publisher").
# Read one by one on 2026-12-20. Where the title alone does not say which Georgia, the comment says how it was read.
LABELLED: list[tuple[str, str, str]] = [
    (U, "Savannah Morning News", "Congress approves Georgia's first national park"),
    (U, "WSB-TV", "Atlanta restaurant closing for good after 15 years"),
    (U, "247Sports", "Georgia's Path to a National Championship"),
    (U, "Cobb County School District", "Cobb Showcases Excellence in Georgia's School Report Card"),
    (U, "Georgia Recorder",
     "Frustration over cuts to autism treatment intensifies ahead of Georgia’s 2027 legislative session"),
    (U, "Howl.link", "Georgia Governor-Elect Targets Georgia's Six-Week Abortion Ban"),
    (U, "The Current",
     "Election deniers scramble to keep hold over Georgia’s election board before Democrats take office"),
    (U, "The Red & Black", "SEC announces Georgia’s 2027 football schedule"),
    # ambiguous: the title names no country and the publisher is a US local paper carrying a syndicated travel piece;
    # read as the country (Christmas kept on 7 January) because the query returned it — counted on the cautious side
    (C, "swiowanewssource.com", "Don’t Want Christmas to End? This Country Knows How to Keep the Festivities Going"),
    (U, "Dawn of the Dawg", "Georgia's 1st round CFP bye doesn't actually give them much of an advantage"),
    (C, "frontnews.eu", "Ukraine, Poland and Lithuania celebrate shared UNESCO-listed Christmas traditions in Tbilisi"),
    (U, "Atlanta News First",
     "Georgia’s new HOA oversight law starts Jan. 1. Here’s what homeowners and boards need to know"),
    (U, "A to Z Sports", "Georgia Playoff Chances: What Georgia Needs — Week 14"),
    (C, "Organized Crime and Corruption Reporting Project | OCCRP",
     "Council of Europe Flags Weak Oversight in Georgia’s Surrogacy Boom"),
    (L, "FlyTeam", "Berlin/Brandenburg (BER) to Tbilisi (TBS) January 2027 Flight Schedule"),
    (C, "SOVA",
     "Georgia's Economy Minister Travels to China for the Sixth Time This Year to Attend WAICO Meeting"),
    (U, "FOX Sports", "Rob Stone on Thomas Castellanos’ eligibility controversy, Who is Georgia’s biggest threat? | FTF"),
    (U, "WTOC", "Georgia’s three public HBCUs announce launch of Club Women’s Flag Football"),
    (U, "On3", "Three questions about Georgia's Peach Bowl opponent, BYU"),
    (L, "FlyTeam", "Munich (MUC) to Tbilisi (TBS) June 2027 Flight Schedule"),
    (C, "SOVA", "Joe Wilson: Anti-American Georgian Dream Poses a Threat to the US"),
    (L, "FlyTeam", "Tbilisi (TBS) to Munich (MUC) September 2027 Flight Schedule"),
    (L, "FlyTeam", "Tbilisi (TBS) to Krasnodar (KRR) February 2027 Flight Schedule"),
    # a US band's festival date ("Jam in the Streets"): the state — read from the publisher, a US live-music site
    (U, "Live For Live Music", "Twiddle Adds New 2027 Performance at Georgia’s Jam in the Streets"),
    (C, "Wine Industry Advisor",
     "Tbilisi Exporter VVV Group Opens Georgian Wine Supply to Importers in Asia and Beyond"),
    (L, "FlyTeam", "Tbilisi (TBS) to Larnaca (LCA) March 2027 Flight Schedule"),
    # the same syndicated piece as above, here in a paper of the US state's Fulton County; labelled as the first one
    (C, "Fulton Neighbor", "Don’t Want Christmas to End? This Country Knows How to Keep the Festivities Going"),
    (U, "CBS News", "Thousands of soldiers at Georgia's Fort Benning heading home to loved ones for the holidays"),
    (L, "FlyTeam", "Tbilisi (TBS) to Sharjah (SHJ) August 2027 Flight Schedule"),
    (U, "Yahoo Sports", "Who Georgia's football is playing in the Peach Bowl"),
    (L, "FlyTeam", "Athena (ATH) to Tbilisi (TBS) July 2027 Flight Schedule"),
    # ambiguous title (the state has a National Guard too): the country, by its publisher — a site under .ge; the
    # country's National Guard was founded in December 1990, which fits "36th anniversary"
    (C, "frontnews.ge", "Georgia’s National Guard marks 36th anniversary"),
    (U, "MARCA", "Notre Dame, Miami or Texas? Georgia’s biggest threats in the College Football Playoff"),
    (L, "FlyTeam", "Tbilisi (TBS) to Nice (NCE) February 2027 Flight Schedule"),
    (L, "FlyTeam", "Tbilisi (TBS) to Chisinau (RMO) February 2027 Flight Schedule"),
    (U, "13WMAZ", "Ocmulgee Mounds is one step away from becoming Georgia’s first national park"),
    (U, "Valdosta Daily Times", "Georgia’s approach to Medicaid will soon grow more expensive"),
    (L, "FashionNetwork France", "Lasha Jokhadze"),  # a Tbilisi designer's profile page
    (L, "FlyTeam", "Tbilisi (TBS) to Dubai (DXB) October 2027 Flight Schedule"),
    (U, "The Brunswick News", "Georgia's approach to Medicaid will soon grow more expensive"),
    (U, "FloWrestling", "Georgia’s Best Defensive Wrestlers: 145 Girls Through Dec 17"),  # US high-school wrestling
    (U, "Atlanta News First", "Georgia’s new HOA law"),
    (U, "Moultrie Observer", "Colquitt Regional ranked No. 1 among Georgia’s top medium-sized hospitals"),
    (U, "Tomorrow's News Today - Atlanta", "Atlanta: [ALERT] It's The Last Dance for Downtown Restaurant and Venue"),
    (C, "Georgia Today", "Solidarity march in support of stray animals takes place in Tbilisi"),
    (U, "Dawn of the Dawg", "Georgia's will learn one big fact about their CFP path Friday night"),
    (U, "13WMAZ",
     "Here's where things stand with Ocmulgee Mounds as it nears becoming Georgia's first national park"),
    (L, "FlyTeam", "Tbilisi (TBS) to Chisinau (RMO) September 2027 Flight Schedule"),
    (L, "FlyTeam", "Belgrade (BEG) to Tbilisi (TBS) May 2027 Flight Schedule"),
    (C, "ch-aviation", "Georgia's Geosky Airlines to add B767F capacity"),  # Geosky is a Tbilisi cargo airline
    (U, "FOX One",
     "Watch Rob Stone explains why Miami is the biggest threat to Georgia's national title run - First Things First"),
    # "Georgia's Own" is a credit union in the US state ("statewide")
    (U, "citybiz", "Georgia’s Own Brings Holiday Cheer to Kids Statewide with $10,000 in Gifts"),
    (C, "Farmer's Weekly SA", "Ancient grapes, new hope for Georgia’s wine industry"),  # ancient grapes: the country
    (U, "On3", "A look inside Georgia's 2028 defensive line board and long-term outlook"),
    (U, "247Sports", "Dawgs247 Expert Picks Against the Spread: Georgia's next opponent emerges as the playoff opens"),
    (U, "Dawn of the Dawg", "Ranking Georgia's six toughest matchups on the opposite side of the CFP bracket"),
    (U, "NewsBreak: Local News & Alerts",
     "Georgia’s Emergency Agency Says Freeze a Gallon Jug of Water to Keep Food Cold in an Outage, Keep Heat Sources 3"
     " Feet From Drapes and Stock 3 Days of Supplies"),
    (U, "Yahoo Sports", "Kirk Herbstreit Makes Prediction About Georgia’s College Football Playoff Run"),
    (U, "On3", "Best in The Benz: Rivals ranks the top 10 performers from Georgia's state championships"),
    (U, "ESPN Philippines", "Georgia's Dominic Lovett mixes defender to set up short TD"),
    (U, "ABC News - Breaking News, Latest News and Videos",
     "Trump-endorsed Rep. Mike Collins wins Georgia GOP runoff to take on Democratic Sen. Jon Ossoff: AP projects"),
    (U, "Columbia Daily Herald", "Peach Bowl matchup: Does Bear Bachmeier give BYU trump card vs Georgia in CFP?"),
    (C, "DFWatch", "Georgia’s jailed ex-PM accuses prosecutors of pressuring witnesses"),
    (C, "Caspian Post", "Azerbaijan, Türkiye, Georgia to Hold Trilateral Parliamentary Meeting in Tbilisi"),
    (C, "Kyiv Post", "US Congressman Calls Georgian Dream a Threat to American Security"),
    (U, "WRDW", "Medicaid expansion faces divided government when lawmakers return in January"),
    (L, "FashionNetwork France", "Diana Kvariani"),
    (L, "FashionNetwork France", "Anastasia"),
    (L, "FashionNetwork France", "Chubika"),
    (U, "Yahoo Sports",
     "How To Watch Indiana vs. BYU: College Football Playoff Opener To Determine Georgia’s Next Opponent"),
    (U, "WSB-TV", "Civil rights cold case bill passes. What it could mean for one of Georgia’s oldest cold cases"),
    (L, "FashionNetwork France", "Avtandil"),
    (L, "FlyTeam", "Novosibirsk (OVB) to Tbilisi (TBS) February 2027 Flight Schedule"),
    (U, "Saturday Down South", "BYU takes down Indiana: 3 things to know about Georgia’s Peach Bowl opponent"),
    (C, "Meduza",
     "Georgia toughened its stray-animal law despite protests. Now residents are hiding street dogs from dog catchers,"
     " fearing mass euthanasia."),  # the same stray-animal protests as Georgia Today's Tbilisi march above
    (C, "Apa.az", "Georgian PM: Azerbaijan and Armenia account for 9% of Georgia’s foreign trade"),
    (C, "frontnews.ge", "Diversified trade partnerships strengthen Georgia’s economic security, Kobakhidze says"),
    (C, "georgiaonline.ge", "Georgia’s agro-food exports nearly double to $1.84 billion between 2020 and 2024"),
    # US college athletics (the Bowerman award); not the country — nothing in it names either Georgia
    (U, "Marathon Handbook", "Ja'Kobe Tharp Wins the Bowerman a Year After Losing It"),
    (U, "BVM Sports", "Rob Stone on Thomas Castellanos’ eligibility controversy, Who is Georgia’s biggest threat? | FTF"),
    (C, "Travel and Leisure Asia", "Chasing Shemomechama: A Bar-Hopping Foodie Tour in Downtown Tbilisi"),
    (U, "KATU", "Georgia's Lt. Gov. proposes $10,000 incentive for teachers to carry firearms in schools"),
    (U, "Yahoo", "Rob Stone on Thomas Castellanos’ eligibility controversy, Who is Georgia’s biggest threat? | FTF"),
    (U, "Heavy.com", "Georgia’s CFP Quarterfinal Opponent Revealed After BYU-Indiana Matchup"),
    (C, "GlobeNewswire",
     "Georgia's Bagrationi 1882 Wins Five Silver Medals for Sparkling Wine at Asia Wine Ratings 2026 in Hong Kong"),
    (C, "The Aviation Hub", "Tbilisi Airport Guide: Georgia’s Gateway Between Continents"),
    (L, "FlyTeam", "Cologne (CGN) to Tbilisi (TBS) November 2027 Flight Schedule"),
    (C, "BM.GE", "Which Sectors of Georgia’s Economy Are Growing the Fastest? Q3 2026 Results"),
    (L, "FlyTeam", "Tbilisi (TBS) to Sochi (AER) January 2027 Flight Schedule"),
    (L, "Transfermarkt", "FC Tbilisi"),
    (L, "FlyTeam", "Tbilisi (TBS) to Minsk (MSQ) August 2027 Flight Schedule"),
    (L, "FlyTeam", "Tbilisi (TBS) to Amman (AMM) February 2027 Flight Schedule"),
    (L, "FlyTeam", "Tbilisi (TBS) to Bucharest (OTP) September 2027 Flight Schedule"),
    (L, "Transfermarkt", "FC Merani Tbilisi - Agent & contracts (Detailed view)"),
    (L, "FlyTeam", "Tbilisi (TBS) to Riga (RIX) August 2027 Flight Schedule"),
    (L, "FlyTeam", "Yerevan (EVN) to Tbilisi (TBS) July 2027 Flight Schedule"),
    (L, "FlyTeam", "Yerevan (EVN) to Tbilisi (TBS) May 2027 Flight Schedule"),
    (C, "frontnews.ge", "Major investment projects reflect Georgia’s economic transformation, Kobakhidze says"),
    (L, "Transfermarkt", "FC Spaeri Tbilisi Academy"),
    (L, "FlyTeam", "Tbilisi (TBS) to Munich (MUC) June 2027 Flight Schedule"),
]

# Country news the new rule gives up: neither a country marker in the title nor a listed publisher. Accepted by the
# owner's rule ("losing some is acceptable, leaking a US-state item is not").
LOST_COUNTRY = [
    "Don’t Want Christmas to End? This Country Knows How to Keep the Festivities Going",
    "Don’t Want Christmas to End? This Country Knows How to Keep the Festivities Going",
    "Georgia's Geosky Airlines to add B767F capacity",
    "Ancient grapes, new hope for Georgia’s wine industry",
    "Georgia toughened its stray-animal law despite protests. Now residents are hiding street dogs from dog catchers,"
    " fearing mass euthanasia.",
    "Georgia's Bagrationi 1882 Wins Five Silver Medals for Sparkling Wine at Asia Wine Ratings 2026 in Hong Kong",
]


def _items() -> list[tuple[str, str, str]]:
    """(title without the publisher, publisher, the publisher's site) of every item, as the parser reads them."""
    out = []
    for item in ET.fromstring(FRESH).iter("item"):
        source = item.find("source")
        assert source is not None
        publisher = " ".join((source.text or "").split())
        title = strip_publisher(" ".join((item.findtext("title") or "").split()), publisher)
        out.append((title, publisher, source.get("url") or ""))
    return out


def _old_rule(title: str, publisher: str, url: str) -> bool:
    """Kept by the rule before 2026-12-20: the denylist alone."""
    if _NOT_CARRIED.search(publisher) or _NOT_CARRIED.search(url):
        return False
    return not is_us_state(title, publisher, url) and not _MATCH_PAGE.search(title) and not is_lifestyle(title)


def _new_rule(title: str, publisher: str, url: str) -> bool:
    return _old_rule(title, publisher, url) and is_country(title, publisher, url)


def _count(rule) -> dict[str, int]:  # noqa: ANN001 — one of the two rules above
    kept = {C: 0, U: 0, L: 0}
    for (label, _, _), item in zip(LABELLED, _items(), strict=True):
        kept[label] += bool(rule(*item))
    return kept


def test_every_item_of_the_fresh_answer_is_labelled() -> None:
    assert [(title, publisher) for title, publisher, _ in _items()] == [(t, p) for _, p, t in LABELLED]
    totals = {label: sum(1 for got, _, _ in LABELLED if got == label) for label in (C, U, L)}
    assert totals == {C: 23, U: 47, L: 30}


def test_the_old_rule_leaked_the_us_state_on_the_fresh_answer() -> None:
    """Before: every country item kept, and 14 of the 47 US-state items with them."""
    assert _count(_old_rule) == {C: 23, U: 14, L: 30}


def test_the_new_rule_keeps_no_us_state_item() -> None:
    """After: no US-state item; 17 of the 23 country items (6 lost, named above); 25 of the 30 listings (the ones
    with Tbilisi in the title — they are not US-state items; the Georgia page's four topics leave them out)."""
    assert _count(_new_rule) == {C: 17, U: 0, L: 25}
    lost = [t for (label, _, t), item in zip(LABELLED, _items(), strict=True) if label == C and not _new_rule(*item)]
    assert lost == LOST_COUNTRY


def test_the_parser_stores_no_us_state_item_from_the_fresh_answer() -> None:
    answer = parse_google_news(FRESH)
    us_titles = {t for label, _, t in LABELLED if label == U}
    assert not [it.title for it in answer.items if it.title in us_titles]
    assert answer.readable == 100
    assert answer.us_state + answer.not_country == 58  # 47 US-state + 6 lost country + 5 listings
    assert answer.us_state + answer.not_country + answer.not_carried + answer.match_pages + len(answer.items) <= 100


@pytest.mark.parametrize(("title", "publisher", "url"), [
    ("Georgian parliament passes the budget", "Reuters", ""),
    ("Georgian government to raise pensions", "Reuters", ""),
    ("Georgian president signs the law", "AP", ""),
    ("Georgia's prime minister meets investors", "Bloomberg", ""),
    ("Georgia’s jailed ex-PM accuses prosecutors", "Some Site", ""),
    ("Lari weakens against the dollar", "Reuters", ""),
    ("NBG keeps its rate at 8%", "Reuters", ""),
    ("National Bank of Georgia holds", "Reuters", ""),
    ("Batumi port expands", "Reuters", ""),
    ("Saakashvili moved to a clinic", "AP", ""),
    ("A quiet day", "Civil Georgia", "https://civil.ge"),  # by the publisher alone, each of the owner's list
    ("A quiet day", "Interpressnews", ""),
    ("A quiet day", "InterPressNews", "https://www.interpressnews.ge"),
    ("A quiet day", "IPN", ""),
    ("A quiet day", "Agenda.ge", "https://agenda.ge"),
    ("A quiet day", "Georgia Today", "https://georgiatoday.ge"),
    ("A quiet day", "BM.GE", "https://bm.ge"),
    ("A quiet day", "Business Media Georgia", ""),
    ("A quiet day", "bne IntelliNews", "https://www.intellinews.com"),
    ("A quiet day", "Eurasianet", "https://eurasianet.org"),
    ("A quiet day", "RFE/RL", ""),
    ("A quiet day", "Radio Free Europe/Radio Liberty", "https://www.rferl.org"),
    ("A quiet day", "OC Media", "https://oc-media.org"),
    ("A quiet day", "JAMnews", "https://jam-news.net"),
    ("A quiet day", "Netgazeti", ""),
    ("A quiet day", "Forbes Georgia", "https://forbes.ge"),
    ("A quiet day", "Caucasus Watch", ""),
    ("A quiet day", "Commersant.ge", ""),
    ("A quiet day", "Example", "https://example.ge"),  # any site under .ge
])
def test_what_lets_an_item_in(title: str, publisher: str, url: str) -> None:
    assert is_country(title, publisher, url)
    assert not is_us_state(title, publisher, url)


@pytest.mark.parametrize(("title", "publisher", "url"), [
    ("Georgia's economy grows", "Reuters", "https://www.reuters.com"),  # which Georgia? not shown by the title
    ("Georgia governor signs the budget", "AP", ""),
    ("Georgia Senate passes a bill", "AP", ""),
    ("Atlanta airport has a record month", "Reuters", ""),
    ("Georgians face higher power bills", "CNN", ""),  # the state's people are Georgians too
    ("Georgian wins the lottery", "CNN", ""),
    ("Cobb Showcases Excellence in Georgia's School Report Card", "Cobb County School District",
     "https://www.cobbk12.org"),
    ("A quiet day", "Georgia Recorder", "https://georgiarecorder.com"),  # the state's outlet is not "Georgia Today"
    ("A quiet day", "General Electric", "https://www.ge.com"),  # ge.com is not a site under .ge
    ("A quiet day", "The Sovereign", ""),
])
def test_what_does_not_let_an_item_in(title: str, publisher: str, url: str) -> None:
    assert not is_country(title, publisher, url)


def test_the_denylist_still_drops_what_the_allowlist_would_pass() -> None:
    """The second layer: a listed publisher writing about the state, and a US-state outlet under any title."""
    rss = (
        '<rss version="2.0"><channel>'
        "<item><title>Georgia Senate runoff: what Europe should know - Eurasianet</title>"
        "<link>https://example.org/1</link><pubDate>Sun, 20 Dec 2026 09:00:00 GMT</pubDate>"
        '<source url="https://eurasianet.org">Eurasianet</source></item>'
        "<item><title>Georgia's economy grows - Reuters</title>"
        "<link>https://example.org/2</link><pubDate>Sun, 20 Dec 2026 09:00:00 GMT</pubDate>"
        '<source url="https://www.reuters.com">Reuters</source></item>'
        "<item><title>Georgian parliament passes the budget - Reuters</title>"
        "<link>https://example.org/3</link><pubDate>Sun, 20 Dec 2026 09:00:00 GMT</pubDate>"
        '<source url="https://www.reuters.com">Reuters</source></item>'
        "</channel></rss>"
    ).encode()
    answer = parse_google_news(rss)
    assert [it.title for it in answer.items] == ["Georgian parliament passes the budget"]
    assert (answer.readable, answer.us_state, answer.not_country) == (3, 1, 1)


def test_the_publishers_are_listed_in_one_place() -> None:
    assert isinstance(GEORGIA_PUBLISHERS, tuple) and len(GEORGIA_PUBLISHERS) >= 13
