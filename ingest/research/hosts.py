"""Whose site a host is (ADR-0116 §3): its label on a report, its body, and whether its terms forbid our reading.

The list is `hosts.txt`, for the owner to read and change. Names are compared by whole labels: "notgov.uz" and
"gov.uz.example.com" are nobody's official site.
"""

from __future__ import annotations

from collections.abc import Iterator
from dataclasses import dataclass
from pathlib import Path

from ingest.newsletter_terms import TERMS

LIST = Path(__file__).with_name("hosts.txt")


@dataclass(frozen=True)
class Host:
    label: str  # "official" or "international"
    body: str


def _read() -> dict[str, Host]:
    lines = (line for line in LIST.read_text(encoding="utf-8").splitlines() if line.strip() and not line.startswith("#"))
    rows = ([x.strip() for x in line.split("|")] for line in lines)
    return {host: Host(label, body) for host, label, body, _ in rows}


HOSTS = _read()
_FORBIDDEN_BODIES = {body for body, terms in TERMS.items() if not terms.allowed}
_FORBIDDEN_HOSTS = {host for body in _FORBIDDEN_BODIES for host in TERMS[body].hosts}


def _and_above(host: str) -> Iterator[str]:
    """The host, then every name it stands under."""
    labels = host.split(".")
    return (".".join(labels[n:]) for n in range(len(labels)))


def _listed(host: str) -> Host | None:
    return next((HOSTS[name] for name in _and_above(host) if name in HOSTS), None)


def label(host: str) -> str:
    """ "official", "international" or "press"."""
    if listed := _listed(host):
        return listed.label
    *_, second, last = ["", "", *host.split(".")]
    is_government = second and last == "gov" or second == "gov" and len(last) == 2
    return "official" if is_government or "europa.eu" in _and_above(host) else "press"


def body(host: str) -> str | None:
    """The body a listed host belongs to. Code cannot tell whose an unlisted host is."""
    listed = _listed(host)
    return listed.body if listed else None


def is_forbidden(host: str) -> bool:
    """The body's recorded terms do not allow giving its text to an AI."""
    return body(host) in _FORBIDDEN_BODIES or any(name in _FORBIDDEN_HOSTS for name in _and_above(host))


def is_listed_site(host: str) -> bool:
    """Exactly a host of the list, or its "www." name: a front page the run may open without a search."""
    return host.removeprefix("www.") in HOSTS
