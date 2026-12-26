"""What a site's robots.txt allows (RFC 9309): the rules for our name, or those for everybody; the longest rule that fits
decides, "allow" between equals. Python's own reader does not know "*" and "$" inside a rule, which sites use.

A rule is outside text: it is compared piece by piece, never as a regular expression.
"""

from __future__ import annotations

from collections.abc import Sequence
from urllib.parse import unquote

NAME = "market-intel"  # the product name in fetch.USER_AGENT
Rule = tuple[bool, str]  # allowed, the path's pattern


def rules(text: str) -> list[Rule]:
    """The rules that hold for us."""
    groups: dict[str, list[Rule]] = {}  # only ours and everybody's: a file can name thousands
    names: set[str] = set()
    in_rules = False
    for line in text.removeprefix("\ufeff").splitlines():
        key, colon, value = line.partition("#")[0].partition(":")
        key, value = key.strip().lower(), value.strip()
        if not colon:
            continue
        if key == "user-agent":
            if in_rules:
                names, in_rules = set(), False
            name = value.partition("/")[0].strip().lower()
            if name in (NAME, "*"):
                names.add(name)
                groups.setdefault(name, [])
        elif key in ("allow", "disallow"):
            in_rules = True
            if value:
                for name in names:
                    groups[name].append((key == "allow", unquote(value)))
    return groups.get(NAME, groups.get("*", []))


def _fits(pattern: str, path: str) -> bool:
    ends = pattern.endswith("$")
    first, *more = pattern.removesuffix("$").split("*")
    if not path.startswith(first):
        return False
    at = len(first)
    if not more:
        return not ends or at == len(path)
    *middle, last = more
    for piece in middle:
        found = path.find(piece, at)
        if found < 0:
            return False
        at = found + len(piece)
    return path.endswith(last) and len(path) - len(last) >= at if ends else path.find(last, at) >= 0


def allows(found: Sequence[Rule], path: str) -> bool:
    path = unquote(path)
    return max(((len(pattern), allowed) for allowed, pattern in found if _fits(pattern, path)), default=(0, True))[1]
