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

# The country codes ISO 3166-1 assigns, and "uk", the ending the United Kingdom uses. Under an ending that is no country's
# (.eu, .su, .ac) anybody may hold the name "gov". Colombia's gov.co is official like any other.
COUNTRIES = frozenset("""
    ad ae af ag ai al am ao aq ar as at au aw ax az ba bb bd be bf bg bh bi bj bl bm bn bo bq br bs bt bv bw by bz
    ca cc cd cf cg ch ci ck cl cm cn co cr cu cv cw cx cy cz de dj dk dm do dz ec ee eg eh er es et fi fj fk fm fo fr
    ga gb gd ge gf gg gh gi gl gm gn gp gq gr gs gt gu gw gy hk hm hn hr ht hu id ie il im in io iq ir is it je jm jo jp
    ke kg kh ki km kn kp kr kw ky kz la lb lc li lk lr ls lt lu lv ly ma mc md me mf mg mh mk ml mm mn mo mp mq mr ms mt
    mu mv mw mx my mz na nc ne nf ng ni nl no np nr nu nz om pa pe pf pg ph pk pl pm pn pr ps pt pw py qa re ro rs ru rw
    sa sb sc sd se sg sh si sj sk sl sm sn so sr ss st sv sx sy sz tc td tf tg th tj tk tl tm tn to tr tt tv tw tz
    ua ug um us uy uz va vc ve vg vi vn vu wf ws ye yt za zm zw uk
""".split())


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
    is_government = second and last == "gov" or second == "gov" and last in COUNTRIES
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
