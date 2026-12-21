"""SPEC-0016 REQ-1651, AC-1651: Google News' RSS search for Georgia — the parser, the US-state filter and the
duplicate-title rule, on the answer fetched 2026-12-14 (tests/fixtures/georgia/google_news_georgia.xml: 15 of its 75
items, each saved as sent)."""

from __future__ import annotations

import datetime as dt
from pathlib import Path

import pytest

from ingest.feeds import (
    GOOGLE_NEWS_GEORGIA_URL,
    FeedItem,
    FeedParseError,
    drop_duplicate_titles,
    is_us_state,
    normalise_title,
    parse_google_news,
    strip_publisher,
)

SAVED = (Path(__file__).parent / "fixtures" / "georgia" / "google_news_georgia.xml").read_bytes()
AT = dt.datetime(2026, 12, 12, 9, tzinfo=dt.timezone.utc)


def _rss(*items: tuple[str, str, str]) -> bytes:
    body = "".join(
        f"<item><title>{title}</title><link>{link}</link><pubDate>Sat, 12 Dec 2026 09:00:00 GMT</pubDate>"
        f'<source url="https://example.org">{source}</source></item>'
        for title, source, link in items
    )
    return f'<rss version="2.0"><channel>{body}</channel></rss>'.encode()


def test_the_query_never_asks_for_the_bare_word_georgia() -> None:
    assert "q=Tbilisi%20OR%20%22Georgian%20Dream%22%20OR%20%22Georgia%27s%22%20when%3A2d" in GOOGLE_NEWS_GEORGIA_URL
    assert GOOGLE_NEWS_GEORGIA_URL.endswith("&hl=en-US&gl=US&ceid=US:en")
    assert "q=Georgia%20" not in GOOGLE_NEWS_GEORGIA_URL and "OR%20Georgia%20" not in GOOGLE_NEWS_GEORGIA_URL


def test_the_saved_answer_keeps_the_country_with_each_publisher() -> None:
    answer = parse_google_news(SAVED)
    assert (answer.readable, answer.us_state, answer.not_carried, answer.match_pages) == (15, 6, 0, 1)
    # since 2026-12-20 (the allowlist): "Georgia’s Mandarin Crop at Risk …" from EastFruit names no country marker and
    # EastFruit is not a listed publisher — a country item given up, counted here
    assert answer.not_country == 1
    assert [(it.title, it.publisher) for it in answer.items] == [
        ("Georgia’s Opposition Alliance Ceases to Exist", "Civil Georgia"),
        ("“Resign, Tbilisi mayor!” – Saturday pro-European march. Video podcast \"Protests in Georgia\"", "JAMnews"),
        ("The demand for the mayor's resignation was voiced by protesters in Tbilisi.", "Caucasian Knot"),
        ("Store Collapse Kills Two, Injures Five in Georgia’s Adjara Region", "Civil Georgia"),
        ("Tbilisi's Main New Year Tree to Be Lit on December 13", "SOVA"),
        ("Heavy snowfall leaves six villages without electricity in Georgia’s Zugdidi Municipality", "georgiaonline.ge"),
        ("Moscow seeks closer ties with Tbilisi, renews call to join ‘3+3’ format", "Latest news from Azerbaijan"),
    ]
    first = answer.items[0]
    assert first.published_at == dt.datetime(2026, 12, 13, 12, 38, 15, tzinfo=dt.timezone.utc)
    assert first.link.startswith("https://news.google.com/rss/articles/") and first.category == "News"
    assert not any(it.title.endswith(it.publisher) for it in answer.items)  # no trailing " - Publisher" is stored


def test_the_saved_answer_drops_the_us_state() -> None:
    """The state's broadcaster, its team site, its newspapers, a senator and a park — and a score service's page."""
    titles = " | ".join(it.title for it in parse_google_news(SAVED).items)
    for word in ("healthcare portal", "recruiting class", "Ocmulgee", "national park", "Ossoff", "Mountain Park",
                 "live score"):
        assert word not in titles


@pytest.mark.parametrize(("title", "publisher", "url"), [
    ("Georgia’s healthcare portal back online after being shutdown temporarily", "WSB-TV", "https://www.wsbtv.com"),
    ("Trump signature final step needed to create Georgia's first national park",
     "The Atlanta Journal-Constitution", "https://www.ajc.com"),
    ("Georgia's quarterback room is set", "Some Blog", ""),  # by the title alone
    ("Kemp signs Georgia's budget", "Reuters", ""),
    ("Georgia Tech opens a new lab", "Reuters", ""),
    ("Bulldogs win again", "Reuters", ""),
    ("Savannah port has a record month", "Reuters", ""),
    ("A quiet day", "Savannah Morning News", ""),  # by the publisher alone
    ("A quiet day", "11Alive.com", "https://www.11alive.com"),
])
def test_us_state_items_by_title_or_publisher(title: str, publisher: str, url: str) -> None:
    assert is_us_state(title, publisher, url)


@pytest.mark.parametrize(("title", "publisher"), [
    ("Georgia’s Opposition Alliance Ceases to Exist", "Civil Georgia"),
    ("Georgian Dream MPs back a new broadcasting law", "RFE/RL"),
    ("Tbilisi court sends a US Senate letter back unanswered", "Reuters"),  # a state word, but the country is named
    ("Georgia's central bank holds its rate", "Reuters"),
])
def test_country_items_are_not_taken_for_the_us_state(title: str, publisher: str) -> None:
    assert not is_us_state(title, publisher)


def test_outlets_the_owner_does_not_carry_are_dropped() -> None:
    """D-069 (owner, 2026-12-13): no government-leaning outlet and no Alia."""
    answer = parse_google_news(_rss(
        ("Tbilisi hosts a forum - Imedi News", "Imedi News", "https://example.org/1"),
        ("Tbilisi hosts a forum today - Alia", "Alia", "https://example.org/2"),
        ("Tbilisi hosts a summit - Rustavi 2", "Rustavi 2", "https://example.org/3"),
        ("Tbilisi hosts a fair - Reuters", "Reuters", "https://example.org/4"),
    ))
    assert (answer.not_carried, [it.publisher for it in answer.items]) == (3, ["Reuters"])


def test_titles_are_compared_without_case_punctuation_spaces_and_publisher() -> None:
    assert normalise_title("Georgia’s  Opposition Alliance Ceases to Exist - Civil Georgia", "Civil Georgia") == (
        "georgia s opposition alliance ceases to exist")
    assert normalise_title("GEORGIA'S opposition alliance: ceases to exist!") == "georgia s opposition alliance ceases to exist"
    assert strip_publisher("A - B - Reuters", "Reuters") == "A - B"
    assert strip_publisher("Markets - a view", "Reuters") == "Markets - a view"  # not its publisher: unchanged


def test_a_title_already_stored_from_an_outlet_is_dropped() -> None:
    """AC-1651's duplicate: JAMnews' own feed stored this headline; Google News lists it again as "… - JAMnews"."""
    stored = ["“Resign, Tbilisi mayor!” – Saturday pro-European march. Video podcast “Protests in Georgia”"]
    answer = parse_google_news(SAVED)
    kept = drop_duplicate_titles(answer.items, stored)
    assert len(kept) == len(answer.items) - 1
    assert "JAMnews" not in [it.publisher for it in kept]
    assert drop_duplicate_titles(answer.items, [it.title for it in answer.items]) == []  # a second run: nothing new


def test_the_same_title_from_two_publishers_is_kept_once() -> None:
    answer = parse_google_news(_rss(
        ("Tbilisi mayor resigns - Reuters", "Reuters", "https://example.org/1"),
        ("Tbilisi Mayor Resigns! - The Example Post", "The Example Post", "https://example.org/2"),
        ("Tbilisi mayor stays - Reuters", "Reuters", "https://example.org/3"),
    ))
    assert [(it.title, it.publisher) for it in answer.items] == [
        ("Tbilisi mayor resigns", "Reuters"), ("Tbilisi mayor stays", "Reuters")]
    one = FeedItem("Tbilisi mayor resigns", "https://example.org/9", "AP", "News", AT)
    assert drop_duplicate_titles([one, one]) == [one]


def test_an_item_without_a_source_is_not_stored_and_a_non_feed_is_refused() -> None:
    no_source = (b'<rss version="2.0"><channel><item><title>Tbilisi news</title><link>https://example.org/a</link>'
                 b"<pubDate>Sat, 12 Dec 2026 09:00:00 GMT</pubDate></item></channel></rss>")
    with pytest.raises(FeedParseError):
        parse_google_news(no_source)
    with pytest.raises(FeedParseError):
        parse_google_news(b"<html>Before you continue to Google</html>")
    with pytest.raises(FeedParseError):
        parse_google_news(b'<!DOCTYPE r [<!ENTITY a "b">]><rss version="2.0"><channel/></rss>')


def test_only_us_state_items_is_an_empty_answer_not_a_failure() -> None:
    answer = parse_google_news(_rss(("Bulldogs win - WSB-TV", "WSB-TV", "https://example.org/1")))
    assert (answer.items, answer.readable, answer.us_state) == ([], 1, 1)
