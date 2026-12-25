"""The Weekly letter writer's boundary (ADR-0110; SPEC-0020 REQ-2011): which AI companies' posts may be read for the
writer and on which site, and whether the stored market headlines may be given to it.

The Radar's institutions stay in ingest/newsletter_terms.py. A source missing from both is "no". Every mark here is the
owner's decision and changes by a pull request on the owner's word; the terms are quoted in
docs/specs/evidence/2026-12-22-weekly-letter-probe.md §6."""

from __future__ import annotations

import datetime as dt

from ingest.newsletter_terms import Terms

_READ = dt.date(2026, 12, 22)
_PLACE = "2026-12-22-weekly-letter-probe §6"

TERMS: dict[str, Terms] = {
    "googleai": Terms(True, _READ, _PLACE, ("blog.google", "www.blog.google")),
    "deepmind": Terms(True, _READ, _PLACE, ("deepmind.google", "www.deepmind.google")),
    "mistral": Terms(True, _READ, _PLACE, ("mistral.ai", "www.mistral.ai")),
    "nvidia": Terms(True, _READ, _PLACE, ("blogs.nvidia.com",)),
    "openai": Terms(False, _READ, _PLACE, ("openai.com", "www.openai.com")),
    # owner, 2026-12-25: the titles and publisher names, as a "secondary source"; no headline's page is ever asked,
    # so there is no site
    "finnhub": Terms(True, dt.date(2026, 12, 25), "PLAN-0011 §2, the owner's answer", ()),
}
COMPANIES = frozenset(TERMS) - {"finnhub"}  # only these companies' own posts can be an AI item


def may_give_to_writer(source_id: str) -> bool:
    row = TERMS.get(source_id)
    return row is not None and row.allowed


def covers(source_id: str, host: str) -> bool:
    """Whether the source's posts may be read on this host."""
    row = TERMS.get(source_id)
    return row is not None and host in row.hosts
