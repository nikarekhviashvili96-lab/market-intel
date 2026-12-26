"""A subject's own expected topics (the owner, 2026-12-26; PLAN-0016 deviations): the reviewer of a report on resolution
is asked about resolution's topics, a subject without a list of its own keeps the general one, and a list that is
written wrongly stops the program instead of being passed over."""

from __future__ import annotations

import copy
import hashlib
import json
import re
from pathlib import Path
from typing import Any

import pytest

from ingest.research import check, form, review
from ingest.research.check import Refused
from tests import research_answers as a

WEB_TOPICS = Path(__file__).parents[1] / "web" / "lib" / "research-request.ts"
RESOLUTION = check.Request("overview", topic="resolution")
SIX = {"p3": ["trigger", "tools", "creditor-ranking", "stays-appeals"], "p5": ["mrel", "resolution-funding"]}


def checked(request: check.Request) -> check.Report:
    return check.check_reading(a.answers(a.power(), assessments=(a.grade(),), filler=20), a.record(), request)


def given(request: check.Request) -> dict[str, list[str]]:
    return {p["id"]: [x["id"] for x in p["topics"]] for p in review.material(checked(request), "overview")["parts"]}


def missing(part: str, topic: str) -> dict[str, Any]:
    return {"op": "mark", "id": part, "reason": "missing_topic", "other": None, "topic": topic}


def reviewed(request: check.Request, *operations: dict[str, Any]) -> check.Report:
    return review.apply({"overview": {"operations": list(operations)}}, checked(request))


# ── resolution ─────────────────────────────────────────────────────────────────────────────────────────────────────
def test_resolution_has_the_owners_six_topics():
    topics = given(RESOLUTION)
    assert {part: [t for t in topics[part] if t in ids] for part, ids in SIX.items()} == SIX
    said = " ".join(x["en"] for part in SIX for x in form.topics("resolution")[part])
    for word in ("who decides", "conditions", "sale", "bridge bank", "bail-in", "ranking", "no creditor worse off", "MREL",
                 "resolution fund", "public backstop", "stays", "appeals"):
        assert word in said


def test_a_resolution_report_is_not_marked_for_licensing():
    """It covers the six topics and says nothing of licensing: the reviewer is not asked about licensing at all, and an
    answer that marks it all the same is no answer."""
    assert "licensing" not in [t for topics in given(RESOLUTION).values() for t in topics]
    assert reviewed(RESOLUTION, missing("p3", "trigger")).missing == [{"part": "p3", "topic": "trigger"}]  # its own topic is taken
    with pytest.raises(Refused) as caught:
        reviewed(RESOLUTION, missing("p3", "licensing"))
    assert caught.value.reason == "review_answer"


def test_a_resolution_report_without_mrel_is_marked_for_it():
    found = reviewed(RESOLUTION, missing("p5", "mrel"))
    assert found.missing == [{"part": "p5", "topic": "mrel"}]
    (part,) = (p for p in check.body(found, a.record())["parts"] if p["id"] == "p5")
    assert len(part["missing"]) == 1 and part["missing"][0].startswith("The reviewer found nothing here on: MREL")


def test_the_missing_topic_is_named_in_georgian_in_a_georgian_report():
    found = review.apply({"overview": {"operations": [missing("p5", "mrel")]}},
                         checked(check.Request("overview", "ka", topic="resolution")))
    (part,) = (p for p in check.body(found, a.record())["parts"] if p["id"] == "p5")
    assert "MREL" in part["missing"][0] and any("ა" <= c <= "ჰ" for c in part["missing"][0])


def test_parts_resolution_does_not_name_keep_the_general_list():
    own, general = form.topics("resolution"), form.TOPICS
    assert sorted(own) == sorted(general)
    assert {part: own[part] for part in general if part not in SIX} == {part: general[part] for part in general if part not in SIX}


# ── every other subject ────────────────────────────────────────────────────────────────────────────────────────────
@pytest.mark.parametrize("subject", ["supervision", None, "deposit-insurance", "a subject nobody wrote", ""])
def test_a_subject_without_its_own_list_gets_the_general_one(subject: str | None):
    general = {part: [x["id"] for x in topics] for part, topics in form.TOPICS.items()}
    assert form.topics(subject) == form.TOPICS
    assert given(check.Request("overview", topic=subject)) == general == given(a.OVERVIEW)
    found = reviewed(check.Request("overview", topic=subject), missing("p3", "licensing"))
    assert check.body(found, a.record())["parts"][2]["missing"] == ["The reviewer found nothing here on: licensing and its withdrawal."]
    with pytest.raises(Refused):
        reviewed(check.Request("overview", topic=subject), missing("p5", "mrel"))


def test_the_general_list_is_the_one_of_25_december():
    """Supervision reads what it read before: the ids of the general list, part by part."""
    assert {part: [x["id"] for x in topics] for part, topics in form.TOPICS.items()} == {
        "p2": ["authority", "governance", "other-authorities"], "p3": ["licensing", "information", "corrective", "conditions"],
        "p4": ["institutions", "persons", "deciding-body"], "p5": ["thresholds", "scope", "application-date"],
        "p6": ["main-law", "regulations", "amendments"], "p7": ["practice", "latest-changes"],
        "p8": ["size", "soundness", "topic-figures"], "p9": ["grades", "after-assessment"],
        "p10": ["imf", "world-bank", "fsb", "recommendations"], "p11": ["plans", "plan-dates"], "p12": ["press-news"]}


GENERAL_SHA256 = "a09b15c4bc5609bcfa7fcadc62a20ab25e4fb39102980eabc19e07c2ba697fe6"


def test_the_general_lists_words_are_those_of_25_december():
    """Its English and its Georgian too, to the letter: editing a subject's own copy cannot change what the reviewer of
    supervision reads. Whoever means to change the general list changes this hash with it."""
    written = json.dumps(form.TOPICS, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    assert hashlib.sha256(written.encode("utf-8")).hexdigest() == GENERAL_SHA256
    for subject in (None, "supervision", "deposit-insurance"):
        assert form.topics(subject) == form.TOPICS
    own = form.topics("resolution")
    assert all(own[part] == form.TOPICS[part] for part in form.TOPICS if part not in SIX)


def test_a_glossary_term_in_a_georgian_topic_carries_its_english_in_brackets():
    """SPEC-0025 REQ-2506, AC-2509: the rule the Georgian pass is held to (`check._terms_in_brackets`) holds for the
    topics' own Georgian, which stands in a report as written."""
    with_a_term = []
    for subject in (None, *form.SUBJECTS):
        for part, topics in form.topics(subject).items():
            for topic in topics:
                assert check._terms_in_brackets(topic["ka"]), (subject, part, topic["id"])
                for term in form.GLOSSARY:
                    if term["stem"] in topic["ka"]:
                        after = topic["ka"][topic["ka"].index(term["stem"]):]  # the brackets stand right after the term
                        assert re.match(rf"{re.escape(term['stem'])}\w* \({re.escape(term['en'])}\)", after), (topic["id"], term["en"])
                        with_a_term.append((subject, topic["id"], term["en"]))
    assert {("resolution", "tools", "bridge bank"), ("resolution", "tools", "bail-in"), ("resolution", "tools", "bank resolution"),
            ("resolution", "trigger", "bank resolution"), ("resolution", "resolution-funding", "bank resolution")} <= set(with_a_term)
    assert not check._terms_in_brackets("რეზოლუციის ინსტრუმენტები")  # the rule can fail


def test_mrel_is_written_out_in_georgian_with_its_abbreviation_in_brackets():
    (mrel,) = (x for x in form.topics("resolution")["p5"] if x["id"] == "mrel")
    assert mrel["ka"].startswith("საკუთარი სახსრებისა და დასაშვები ვალდებულებების მინიმალური მოთხოვნა (MREL)")


# ── the file's shape ───────────────────────────────────────────────────────────────────────────────────────────────
def raw() -> dict[str, Any]:
    return json.loads((Path(form.__file__).parent / "topics.json").read_text(encoding="utf-8"))


def test_the_file_as_it_stands_is_read():
    general, subjects = form.read_topics(raw())
    assert general == form.TOPICS and list(subjects) == ["resolution"]


def spoiled(change: Any) -> dict[str, Any]:
    value = copy.deepcopy(raw())
    change(value)
    return value


TOPIC = {"id": "x", "en": "a topic", "ka": "თემა"}


@pytest.mark.parametrize("change", [
    lambda v: v["subjects"].update({"resolutoin": {"p3": [TOPIC]}}),  # a subject the form does not offer
    lambda v: v["subjects"].update({"supervision": {}}),  # a subject with no part
    lambda v: v["subjects"]["resolution"].update({"p3": []}),  # an empty list
    lambda v: v["subjects"]["resolution"].update({"p99": [TOPIC]}),  # a part no session writes
    lambda v: v["subjects"]["resolution"].update({"p1": [TOPIC]}),
    lambda v: v["subjects"]["resolution"].update({"p3": [TOPIC, TOPIC]}),  # one id twice
    lambda v: v["subjects"]["resolution"].update({"p3": [{"id": "x", "en": "a topic"}]}),  # no Georgian
    lambda v: v["subjects"]["resolution"].update({"p3": [{**TOPIC, "note": "more"}]}),  # a field nobody reads
    lambda v: v["subjects"]["resolution"].update({"p3": [{**TOPIC, "en": " "}]}),
    lambda v: v["subjects"]["resolution"].update({"p3": [{**TOPIC, "id": 7}]}),
    lambda v: v["subjects"]["resolution"].update({"p3": "licensing"}),
    lambda v: v["subjects"].update({"resolution": [TOPIC]}),
    lambda v: v.update({"subjects": []}),
    lambda v: v.update({"p3": []}),  # the general list is held to the same rule
    lambda v: v.update({"p99": [TOPIC]}),
    lambda v: v.pop("p12"),
    lambda v: v.update({"subject": {}}),  # a misspelt key is an unknown part, not a thing passed over
])
def test_a_wrongly_written_list_stops_the_program(change: Any):
    with pytest.raises(ValueError, match=r"^topics\.json: "):
        form.read_topics(spoiled(change))


def test_a_file_without_subjects_is_the_general_list_alone():
    general, subjects = form.read_topics(spoiled(lambda v: v.pop("subjects")))
    assert general == form.TOPICS and subjects == {}


def test_the_subjects_are_the_forms_seven():
    """`form.SUBJECTS` is what the web form stores as a request's topic (web/lib/research-request.ts)."""
    block = re.search(r"export const TOPICS = \{(.*?)\} as const", WEB_TOPICS.read_text(encoding="utf-8"), re.S)
    assert block is not None
    codes = re.findall(r'^\s*"?([a-z-]+)"?:', block.group(1), re.M)
    assert len(codes) == 7 and sorted(codes) == sorted(form.SUBJECTS)


def test_every_subjects_topics_are_written_in_both_languages():
    for subject in form.SUBJECTS:
        for topics in form.topics(subject).values():
            assert all(t["en"].isascii() and any("ა" <= c <= "ჰ" for c in t["ka"]) for t in topics)


def test_the_stored_request_gives_the_report_its_subject():
    """`store` builds the request the check and the review read: its topic is the stored one."""
    from ingest.research import store

    assert store.as_request({"mode": "overview", "language": "en", "standards": [], "topic": "resolution", "own_topic": None}).topic == "resolution"
    assert store.as_request({"mode": "overview", "language": "en", "standards": [], "topic": None, "own_topic": "bank levies"}).topic is None
