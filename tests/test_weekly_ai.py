"""PLAN-0011 T3 (SPEC-0020 REQ-2005, REQ-2006, REQ-2011; AC-2008, AC-2017): the Weekly letter's candidates, and the
reading step asked with the Weekly's own terms. TITLES are the 27 own posts of 12–18 December 2026, as the two feeds
held them on 2026-12-25. No network: httpx.MockTransport answers."""

from __future__ import annotations

import datetime as dt
import json

import httpx
import pytest

from ingest import newsletter_sources as sources
from ingest import weekly_candidates as W
from ingest import weekly_terms as terms
from ingest.newsletter_terms import NOT_SUMMARISED
from ingest.weekly_facts import Week

WEEK = Week(dt.date(2026, 12, 18))

OPENAI = """\
Staying in the loop: Measuring human oversight of agent-mediated AI research
How we built Intelligent UI in ChatGPT
Introducing GPT-Live-1.2 with full-duplex video
Qodo reviews code 1.5x as fast with 50% fewer tokens
Market beyond your means
How a small wealth firm puts ChatGPT, Codex, and dots to work
From better models to faster inference with Etched
Global post-election report
PerfectTed is making AI everyone’s advantage
How Deutsche Telekom turns conversation into connection
How Brex is testing Daybreak to speed up security reviews
The judgement bubble
Dynamic Weird Machine Programming
AI use is accelerating. So is the gap between companies.
How Meesho lets AI clear low-risk pull requests
OpenAI and NORAD bring more holiday magic to “NORAD Tracks Santa”
Meet Skydive
Preserving human understanding in the age of superintelligence
Is insurance the answer?
At CodeRabbit, a designer turns ideas into software with Codex
Ollive AI keeps agents in check with the Decisions API and Codex
How teams across MIXI build software with Codex""".splitlines()
DEEPMIND = """\
Pushing the frontier of natural conversations with Gemini Live 1 and Gemini Live Duplex 1
Advancing frontier cyber defense with Gemini Titanium
Lyria 4: Evolving music generation into co-production
How Gemini 4 is helping scientists accelerate their research
Gemini Decision 2: A frontier decision model""".splitlines()
CUSTOMER_STORIES = {t for t in OPENAI if t.startswith(("How a ", "How Deutsche", "How Brex", "How Meesho", "How teams",
                                                       "At "))}

SITES = {"openai": "openai.com", "deepmind": "deepmind.google", "googleai": "blog.google", "mistral": "mistral.ai",
         "nvidia": "blogs.nvidia.com", "theverge": "www.theverge.com"}


def item(kind: str, source_id: str, title: str, n: int, publisher: str = "") -> W.Item:
    """The n-th newest item of the week."""
    site = SITES.get(source_id, f"{source_id}.test")
    return W.Item(kind, source_id, publisher or source_id.title(), title, f"https://{site}/{kind}/{n}",
                  WEEK.end - dt.timedelta(minutes=10 * (n + 1)))


def posts(source_id: str, titles: list[str], publisher: str = "") -> list[W.Item]:
    return [item("news", source_id, t, n, publisher) for n, t in enumerate(titles)]


TRIAL = posts("openai", OPENAI, "OpenAI") + posts("deepmind", DEEPMIND, "Google DeepMind")


@pytest.fixture
def every_company(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(terms, "may_give_to_writer", lambda source_id: True)


# ── the AI posts (AC-2008) ─────────────────────────────────────────────────────────────────────────────────────────
def test_with_every_source_allowed_no_customer_story_four_a_company_eight_in_all(every_company: None) -> None:
    chosen = W.choose([*TRIAL, *posts("mistral", ["Mistral A", "Mistral B"]), item("news", "theverge", "AI news", 0)])
    titles = [p.title for p in chosen.posts]
    assert len(CUSTOMER_STORIES) == 6 and not CUSTOMER_STORIES & set(titles)
    assert [sum(p.source_id == s for p in chosen.posts) for s in ("openai", "deepmind", "mistral")] == [3, 3, 2]
    assert len(titles) == 8 and "AI news" not in titles
    assert chosen.withheld == ()


def test_the_newest_of_one_company_are_kept(every_company: None) -> None:
    assert [p.title for p in W.choose(posts("mistral", [f"Post {n}" for n in range(10)])).posts] == [
        "Post 0", "Post 1", "Post 2", "Post 3"]


@pytest.mark.parametrize("title, customer", [
    ("How Deutsche Telekom turns conversation into connection", True),
    ("At CodeRabbit, a designer turns ideas into software with Codex", True),
    ("How a small wealth firm puts ChatGPT, Codex, and dots to work", True),
    ("How teams across MIXI build software with Codex", True),
    ("How we built Intelligent UI in ChatGPT", False),
    ("How We Built Our New Model", False),
    ("How to Run a Model on Your Own Computer", False),
    ("How AI Is Changing the Weather Forecast", False),
    ("How Google keeps your data safe", False),  # the company itself
    ("At last, a smaller model", False),
    ("Is insurance the answer?", False),
    ("How Agentic AI Is Reshaping Factories", False),  # with every word capitalised a capital marks no name
    ("How Robots Learn to Walk", False),
])
def test_the_customer_story_rule(title: str, customer: bool) -> None:
    assert W.is_customer_story(title, "Google") is customer


def test_openai_is_listed_by_title_and_link_and_never_given() -> None:
    chosen = W.choose(TRIAL)
    assert {p.source_id for p in chosen.posts} == {"deepmind"}
    assert 1 <= len(chosen.withheld) <= 5 and {p.source_id for p in chosen.withheld} == {"openai"}
    assert not CUSTOMER_STORIES & {p.title for p in chosen.withheld}


def test_nvidias_posts_pass_the_ai_keyword_rule() -> None:
    chosen = W.choose(posts("nvidia", ["GeForce NOW adds 12 games in December", "A new AI model for robots"]))
    assert [p.title for p in chosen.posts] == ["A new AI model for robots"]


def test_the_owners_links_are_added_as_they_are_and_marked() -> None:
    mine = [W.OwnerLink("https://example.org/story", None), W.OwnerLink("https://example.org/two", "How Brex works")]
    full = [*posts("mistral", list("abcdef")), *posts("deepmind", DEEPMIND), *posts("googleai", list("uvwxyz"))]
    chosen = W.choose(full, mine)
    assert len(chosen.posts) == 10  # over the eight, not in place of any
    assert [(p.title, p.link, p.publisher, p.added_by_you) for p in chosen.posts[-2:]] == [
        ("https://example.org/story", "https://example.org/story", "Added by you", True),
        ("How Brex works", "https://example.org/two", "Added by you", True)]
    assert not any(p.added_by_you for p in chosen.posts[:-2])
    with pytest.raises(ValueError):
        W.choose([], mine * 3)


# ── the causes (AC-2017) ───────────────────────────────────────────────────────────────────────────────────────────
def test_candidate_caps() -> None:
    week = [*(item("radar", "fed", f"Release {n}", n) for n in range(30)),
            *(item("news", "finnhub", f"Headline {n}", n, "Reuters") for n in range(60)),
            *posts("mistral", [f"Post {n}" for n in range(10)])]
    chosen = W.choose(list(reversed(week)))
    radar, news = ([c for c in chosen.causes if c.kind == k] for k in ("radar", "news"))
    assert [c.title for c in radar] == [f"Release {n}" for n in range(20)]
    assert [c.title for c in news] == [f"Headline {n}" for n in range(40)]
    assert len(chosen.posts) == 4
    ids = [x.id for x in (*chosen.causes, *chosen.posts)]
    assert len(set(ids)) == len(ids) == 64


def test_a_marked_no_source_is_no_cause_and_takes_no_place() -> None:
    week = [*(item("radar", "finma", f"Guidance {n}", n) for n in range(5)),
            *(item("radar", "fed", f"Release {n}", n + 5) for n in range(20)),
            item("news", "bloomberg", "An outlet nobody marked", 0)]
    chosen = W.choose(week)
    assert [c.title for c in chosen.causes] == [f"Release {n}" for n in range(20)]


def test_with_finnhub_turned_off_no_headline_is_given(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setitem(terms.TERMS, "finnhub", terms.TERMS["openai"])
    assert W.choose([item("news", "finnhub", "Stocks fall", 0, "Reuters")]).causes == ()


def test_the_writer_is_given_titles_publishers_and_the_secondary_mark_and_no_address() -> None:
    chosen = W.choose([item("radar", "fed", "FOMC statement", 0, "Federal Reserve"),
                       item("news", "finnhub", "Stocks fall", 1, "Reuters")])
    given = W.causes_for_writer(chosen.causes)
    assert [(c["kind"], c["publisher"], c["title"], c["date"]) for c in given] == [
        ("primary source", "Federal Reserve", "FOMC statement", "December 18"),
        ("secondary source", "Reuters", "Stocks fall", "December 18")]
    assert set(given[0]) == {"id", "kind", "publisher", "title", "date"}
    assert "https://" not in json.dumps(given)


def test_load_items_asks_for_the_week_and_the_companies() -> None:
    row = ("news", "mistral", "Mistral", "A post", "https://mistral.ai/news/a", WEEK.start)

    class Db:
        def execute(self, sql: str, params: tuple) -> Db:
            assert (sql, params) == (W.SQL_ITEMS, (WEEK.start, WEEK.end, sorted(terms.COMPANIES)))
            return self

        def fetchall(self) -> list:
            return [row]

    assert W.load_items(Db(), WEEK) == [W.Item(*row)]


# ── the terms (REQ-2011) ───────────────────────────────────────────────────────────────────────────────────────────
def test_the_marks_are_the_owners() -> None:
    assert {s: terms.may_give_to_writer(s) for s in terms.TERMS} == {
        "googleai": True, "deepmind": True, "mistral": True, "nvidia": True, "openai": False, "finnhub": True}
    assert not terms.may_give_to_writer("nobody") and not terms.covers("nobody", "openai.com")
    assert terms.COMPANIES == {"googleai", "deepmind", "mistral", "nvidia", "openai"}


@pytest.mark.parametrize("source_id, host, covered", [
    ("googleai", "blog.google", True), ("googleai", "google.com", False), ("googleai", "evil.blog.google", False),
    ("deepmind", "deepmind.google", True), ("mistral", "mistral.ai", True), ("mistral", "chat.mistral.ai", False),
    ("nvidia", "blogs.nvidia.com", True), ("nvidia", "www.nvidia.com", False), ("nvidia", "nvidia.com.evil.test", False),
    ("finnhub", "finnhub.io", False),  # titles only: no headline's page is ever asked
])
def test_a_source_is_read_on_its_own_site_only(source_id: str, host: str, covered: bool) -> None:
    assert terms.covers(source_id, host) is covered


# ── the reading step asks the terms it is given ────────────────────────────────────────────────────────────────────
TEXT = "The company set out what its new model can do and how it was tested. " * 20


def read(candidates: list[W.Post], answers: dict[str, httpx.Response], **given: object) -> tuple[sources.SourcesRead, list[str]]:
    asked: list[str] = []

    def answer(request: httpx.Request) -> httpx.Response:
        asked.append(str(request.url))
        return answers[str(request.url)]

    with httpx.Client(transport=httpx.MockTransport(answer)) as client:
        result = sources.read_sources(candidates, client, resolve=lambda host: ["93.184.216.34"],
                                      sleep=lambda s: None, **given)  # type: ignore[arg-type]
    return result, asked


def page(text: str = TEXT, more: str = "") -> httpx.Response:
    return httpx.Response(200, html=f"<main><p>{text}</p>{more}</main>")


def post(source_id: str = "mistral", title: str = "Model tested", path: str = "one") -> W.Post:
    [chosen] = W.choose([W.Item("news", source_id, "Mistral", title, f"https://{SITES[source_id]}/{path}", WEEK.start)]).posts
    return chosen


def test_the_reading_step_asks_the_terms_it_is_given() -> None:
    mine = post()
    result, asked = read([mine], {mine.link: page()})
    assert (result.read, asked) == ((), []) and result.not_read[0].words == NOT_SUMMARISED  # the newsletter's terms
    result, asked = read([mine], {mine.link: page()}, terms=terms)
    assert asked == [mine.link] and result.read[0].page_text == TEXT.strip()


def test_a_real_run_which_opens_its_own_client_asks_them_too(monkeypatch: pytest.MonkeyPatch) -> None:
    transport = httpx.MockTransport(lambda request: page())
    monkeypatch.setattr(sources, "open_client", lambda: httpx.Client(transport=transport))
    result = sources.read_sources([post()], resolve=lambda host: ["93.184.216.34"], terms=terms)
    assert len(result.read) == 1


def test_only_on_its_own_site_a_redirect_and_a_linked_document_too() -> None:
    away = post(path="away")
    moved = httpx.Response(302, headers={"Location": "https://elsewhere.test/a"})
    result, asked = read([away], {away.link: moved}, terms=terms)
    assert asked == [away.link]
    assert result.not_read[0].records[0].reason == "the link is on a site whose terms were not read"
    mine = post(title="Mistral Large weather model")
    links = '<a href="https://elsewhere.test/large-weather-model.pdf">Large weather model</a>'
    result, asked = read([mine], {mine.link: page(more=links)}, terms=terms)
    assert asked == [mine.link] and result.read[0].document_url is None


def test_a_forbidden_page_and_a_short_one_are_listed_not_read() -> None:
    good, forbidden, short = post(path="good"), post(path="no"), post(path="short")
    result, _ = read([good, forbidden, short], {good.link: page(), forbidden.link: httpx.Response(403),
                                                short.link: page("x" * 54)}, terms=terms)
    assert [r.candidate for r in result.read] == [good]
    assert [r.candidate for r in result.not_read] == [forbidden, short]
    assert {r.words for r in result.not_read} == {sources.COULD_NOT_BE_READ}


def test_a_source_marked_no_is_not_asked_even_if_it_came_this_far() -> None:
    closed = W.Post("p1", "openai", "OpenAI", "Meet Skydive", "https://openai.com/index/meet-skydive", WEEK.start)
    result, asked = read([closed], {}, terms=terms)
    assert asked == [] and result.not_read[0].words == NOT_SUMMARISED
