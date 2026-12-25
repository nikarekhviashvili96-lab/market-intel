"""Research's document reader, the fetching half (ADR-0116 §3, PLAN-0016 T4): `open` an address the run was shown.

- `open` answers with a document number, the kind and the size, or with one fixed sentence: never a title, an address or
  a word of a page. The model names documents by that number only.
- What was opened, what refused and what a session has used stand in one file of the reader's folder, written by code:
  the sessions of a run follow one another and share it. The document's bytes stand beside it. Nothing is printed.
- The reading half (`outline`, `find`, `read`, the text and the title) and the tool server around both are task T4b.
"""

from __future__ import annotations

import datetime as dt
import json
import os
import time
from collections.abc import Callable, Sequence
from pathlib import Path
from typing import Any

import httpx

from ingest.research import fetch, hosts, robots
from ingest.research.shown import Shown

RECORD = "record.json"
WHY = {
    "address": "This is not a plain https address of a public site.",
    "not_shown": "This address was not shown to you: open only results of your searches and links of documents you read.",
    "private": "This address is not on the public internet.",
    "no_name": "No site of this name was found.",
    "not_found": "The site has no page at this address.",
    "failed": "The request failed.",
    "redirects": "The site sent on too many times.",
    "type": "This is not a web page, a plain text or a PDF.",
    "too_large": "The document is too large.",
    "compressed": "The site sent a compressed answer, which is not read.",
    "terms": "The terms of this site's owner do not allow reading it. Do not look for its text at another address of the same body.",
    "robots": "This site's robots rules do not allow reading it. Do not look for its text at another address of the same body.",
    "site": "The site refused. You may look for the same document at another official address and name this refusal's number.",
    "limit": "The limit for new documents is reached. Finish with what you have read.",
}


class Record:
    """What the reader keeps of a run, in one file of its folder."""

    def __init__(self, folder: Path) -> None:
        self._file = folder / RECORD
        kept = json.loads(self._file.read_text(encoding="utf-8")) if self._file.exists() else {}
        self.documents: list[dict[str, Any]] = kept.get("documents", [])
        self.refusals: list[dict[str, Any]] = kept.get("refusals", [])
        self.not_read: dict[str, str] = kept.get("not_read", {})  # address asked → a code of WHY
        self.robots: dict[str, dict[str, Any]] = kept.get("robots", {})  # host → its rules, or how it refused them
        self.closed: dict[str, str] = kept.get("closed", {})  # body → its site whose robots rules refused
        self._sessions: dict[str, dict[str, Any]] = kept.get("sessions", {})

    def session(self, name: str) -> dict[str, Any]:
        return self._sessions.setdefault(name, {"requests": 0, "documents": 0, "bytes": 0, "seconds": 0.0})

    def save(self) -> None:
        kept = {"documents": self.documents, "refusals": self.refusals, "not_read": self.not_read, "robots": self.robots,
                "closed": self.closed, "sessions": self._sessions}
        new = self._file.with_suffix(".new")
        new.write_text(json.dumps(kept, ensure_ascii=False), encoding="utf-8", newline="\n")
        os.replace(new, self._file)


class Reader:
    """One session's reader. A real run gives neither client, names nor clock; the tests give stand-ins."""

    def __init__(self, folder: Path, session: str, client: httpx.Client | None = None, *,
                 resolve: Callable[[str], Sequence[str]] = fetch.system_resolve,
                 sleep: Callable[[float], None] = time.sleep, clock: Callable[[], float] = time.monotonic) -> None:
        self._folder, self._session = folder, session
        self._client = client or fetch.open_client()
        self._resolve, self._sleep, self._clock = resolve, sleep, clock
        self._last: dict[str, float] = {}  # site → when its last request ended
        self._started = 0.0  # when the call in hand began
        self._record = Record(folder)
        self._used = self._record.session(session)
        self.shown = Shown(folder)

    # ── the tool ───────────────────────────────────────────────────────────────────────────────────────────────────
    def open(self, address: str, instead_of: int | None = None) -> dict[str, Any]:
        """A document number for an address; `instead_of` names the refusal of an official address this one stands for."""
        self._started = self._clock()
        try:
            return self._open(address, instead_of)
        except fetch.LimitReached:
            return {"limit": WHY["limit"]}
        except fetch.NotRead as exc:
            return {"not_read": WHY[exc.why]}
        finally:
            self._used["seconds"] += self._clock() - self._started
            self._record.save()

    def _open(self, address: str, instead_of: object) -> dict[str, Any]:
        url = fetch.plain(address)
        asked = str(url)
        if document := self._known(asked):
            return self._opened(document, instead_of)
        if refusal := next((r for r in self._record.refusals if r["asked"] == asked), None):
            return self._refusal(refusal)
        if asked in self._record.not_read:
            raise fetch.NotRead(self._record.not_read[asked])
        is_front_page = fetch.path(url) == "/" and hosts.is_listed_site(fetch.host(url))
        if not is_front_page and not self.shown.has(url):
            raise fetch.NotRead("not_shown")
        if self._used["documents"] >= fetch.MAX_DOCUMENTS:
            raise fetch.LimitReached
        try:
            document = self._follow(url, asked)
        except fetch.NotRead as exc:
            if isinstance(exc, _RefusedAt):
                self._record.refusals.append({"number": len(self._record.refusals) + 1, "asked": asked, "address": str(exc.url),
                                              "why": exc.why, "status": exc.status})
                return self._refusal(self._record.refusals[-1])
            self._record.not_read[asked] = exc.why
            raise
        return self._opened(document, instead_of)

    def _known(self, address: str) -> dict[str, Any] | None:
        return next((d for d in self._record.documents if address in (d["asked"], d["address"], *d["also"])), None)

    def _keep(self, asked: str, url: httpx.URL, answer: fetch.Answer) -> dict[str, Any]:
        number = len(self._record.documents) + 1
        (self._folder / f"document-{number}").write_bytes(answer.body)
        self._used["documents"] += 1
        document = {
            "number": number, "asked": asked, "address": str(url), "also": [], "kind": answer.kind, "size": len(answer.body),
            "charset": answer.charset,
            "label": hosts.label(fetch.host(url)),  # of the host that answered
            "refused": None, "session": self._session, "opened_at": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
        }
        self._record.documents.append(document)
        return document

    # ── the answers ────────────────────────────────────────────────────────────────────────────────────────────────
    @staticmethod
    def _refusal(refusal: dict[str, Any]) -> dict[str, Any]:
        return {"refused": refusal["number"], "why": WHY[refusal["why"]]}

    def _opened(self, document: dict[str, Any], instead_of: object) -> dict[str, Any]:
        answer = {name: document[key] for name, key in (("document", "number"), ("kind", "kind"), ("size", "size"))}
        refusal = self._refusal_of(instead_of)
        if refusal and _is_known_body(document["address"]) and _is_known_body(refusal["address"]):
            document["refused"] = document["refused"] or refusal["address"]
            answer["instead_of"] = refusal["number"]
        return answer

    def _refusal_of(self, number: object) -> dict[str, Any] | None:
        """The refusal of a number the reader gave, exactly."""
        return next((r for r in self._record.refusals if type(number) is int and r["number"] == number), None)

    # ── on the way to a document ───────────────────────────────────────────────────────────────────────────────────
    def _follow(self, url: httpx.URL, asked: str) -> dict[str, Any]:
        """The document the address leads to, fetched only when the run does not have it yet. Every address on the way is
        checked like the first."""
        for _ in range(fetch.MAX_REDIRECTS + 1):
            if document := self._known(str(url)):
                document["also"].append(asked)
                return document
            try:
                self._check_owner(url)
                self._check_robots(url)
                answer = self._ask(url)
            except fetch.Refused as exc:
                raise _RefusedAt(url, exc) from None
            if isinstance(answer, fetch.Answer):
                return self._keep(asked, url, answer)
            url = fetch.plain(answer.address)
        raise fetch.NotRead("redirects")

    def _check_owner(self, url: httpx.URL) -> None:
        if hosts.is_forbidden(fetch.host(url)):
            raise fetch.Refused("terms")
        body = hosts.body(fetch.host(url))
        if body in self._record.closed and self._record.closed[body] != fetch.site(url):
            raise fetch.Refused("robots")

    def _check_robots(self, url: httpx.URL) -> None:
        name = fetch.host(url)
        if name not in self._record.robots:
            self._record.robots[name] = self._robots(url)
        found = self._record.robots[name]
        if "refused" in found:
            raise fetch.Refused("site", found["refused"])
        if not robots.allows(found["rules"], fetch.path(url)):
            if body := hosts.body(name):
                self._record.closed.setdefault(body, fetch.site(url))
            raise fetch.Refused("robots")

    def _robots(self, url: httpx.URL) -> dict[str, Any]:
        """The site's robots rules. No file: nothing is forbidden. A file too large to read: everything is."""
        at = url.join("/robots.txt")
        for _ in range(fetch.MAX_REDIRECTS + 1):
            if hosts.is_forbidden(fetch.host(at)):
                raise fetch.NotRead("failed")
            try:
                answer = self._ask(at, is_robots=True)
            except fetch.Refused as exc:
                return {"refused": exc.status}
            except fetch.NotRead as exc:
                if exc.why == "not_found":
                    return {"rules": []}
                if exc.why == "too_large":
                    return {"rules": [(False, "/")]}
                raise
            if isinstance(answer, fetch.Answer):
                return {"rules": robots.rules(answer.body.decode("utf-8", errors="replace"))}
            at = fetch.plain(answer.address)
        raise fetch.NotRead("redirects")

    def _ask(self, url: httpx.URL, is_robots: bool = False) -> fetch.Answer | fetch.Redirect:
        """One request within the session's limits, after a pause when the site was just asked."""
        share = fetch.SESSION_BYTES - self._used["bytes"]
        if self._used["requests"] >= fetch.MAX_REQUESTS or share <= 0:
            raise fetch.LimitReached
        ip = fetch.checked_ip(url, self._resolve)
        site = fetch.site(url)
        if site in self._last:
            wait = self._last[site] + fetch.PAUSE_SECONDS - self._clock()
            if wait > 0:
                self._sleep(wait)
        left = fetch.SESSION_SECONDS - self._used["seconds"] - (self._clock() - self._started)
        if left <= 0:
            raise fetch.LimitReached
        request = fetch.Request(self._client, url, ip, share=share, seconds=min(fetch.DOWNLOAD_SECONDS, left),
                                clock=self._clock, is_robots=is_robots)
        self._used["requests"] += 1
        try:
            return request.answer()
        except fetch.Refused as exc:
            if exc.status is None and left < fetch.DOWNLOAD_SECONDS:  # our time was over, not the site's
                raise fetch.LimitReached from None
            raise
        finally:
            self._used["bytes"] += request.received
            self._last[site] = self._clock()


class _RefusedAt(fetch.Refused):
    """A refusal with the address that refused, which may stand behind a redirect."""

    def __init__(self, url: httpx.URL, refusal: fetch.Refused) -> None:
        super().__init__(refusal.why, refusal.status)
        self.url = url


def _is_known_body(address: str) -> bool:
    return hosts.label(fetch.host(httpx.URL(address))) != "press"
