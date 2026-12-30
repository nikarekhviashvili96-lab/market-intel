"""PLAN-0016 T7 (ADR-0116 §1 and §2, ADR-0117 §2 and §4): the tool server around the reader, the code steps of the
research job and the probe's proofs. No network, no model, no database."""

from __future__ import annotations

import io
import json
import os
import re
import shutil
import subprocess
from pathlib import Path
from typing import Any

import pytest

from ingest.research import form, joined, prepare, reader, sealed, server, session, shown, skills
from tests import research_answers as a
from tests.research_web import Web, page

ID = "0b9f3a52-6c1d-4f7e-9a55-2f1f5a0c7d11"
KEY = "k" * 44
REQUEST = {"id": ID, "mode": "overview", "language": "en", "country": "Georgia", "topic": "resolution", "own_topic": "SECRET words", "standards": [],
           "focus": None}
LAW = "https://bank.gov.uz/law"
needs_openssl = pytest.mark.skipif(shutil.which("openssl") is None, reason="no openssl on this machine")


def folder_with_request(tmp_path: Path) -> Path:
    (tmp_path / server.REQUEST).write_text(json.dumps(REQUEST), encoding="utf-8")
    return tmp_path


def called(served: server.Server, name: str, **arguments: Any) -> dict[str, Any]:
    found = served.answer({"jsonrpc": "2.0", "id": 7, "method": "tools/call", "params": {"name": name, "arguments": arguments}})
    assert found is not None and found["id"] == 7 and found["result"]["isError"] is False
    [content] = found["result"]["content"]
    return json.loads(content["text"])


# ── the tool server ────────────────────────────────────────────────────────────────────────────────────────────────
def test_each_kind_of_session_has_its_tools_and_no_other() -> None:
    reading = ("read_request", "open", "outline", "find", "read")
    assert server.TOOLS == {"law": reading, "sector": reading, "assessments": reading,
                            "review": ("read_draft", "outline", "find", "read"), "conclusions": ("read_draft",)}
    assert "open" not in server.TOOLS["review"]  # ADR-0117 §4
    assert set(server.SCHEMAS) == {tool for tools in server.TOOLS.values() for tool in tools}
    for _, arguments, required in server.SCHEMAS.values():  # no tool takes a path or a file name
        assert not {"path", "file", "folder", "session"} & set(arguments) and set(required) <= set(arguments)
    with pytest.raises(ValueError):
        server.Server(Path("."), "georgian")


@pytest.mark.parametrize("kind", ["law", "review", "conclusions"])
def test_the_list_names_the_sessions_tools(tmp_path: Path, kind: str) -> None:
    listed = server.Server(tmp_path, kind).answer({"jsonrpc": "2.0", "id": 1, "method": "tools/list"})
    assert listed is not None and [tool["name"] for tool in listed["result"]["tools"]] == list(server.TOOLS[kind])


def test_a_tool_of_another_kind_is_refused(tmp_path: Path) -> None:
    folder = folder_with_request(tmp_path)
    assert called(server.Server(folder, "conclusions"), "read_request") == {"not_read": server.NO_TOOL}
    assert called(server.Server(folder, "review"), "open", address=LAW) == {"not_read": server.NO_TOOL}
    assert called(server.Server(folder, "law"), "read_draft") == {"not_read": server.NO_TOOL}
    assert called(server.Server(folder, "law"), "Bash", command="ls") == {"not_read": server.NO_TOOL}


def test_the_request_is_handed_over_as_data_without_its_id(tmp_path: Path) -> None:
    said = called(server.Server(folder_with_request(tmp_path), "law"), "read_request")["request"]
    first, mark, fields, last = said.split("\n")
    assert first == server.FORM_DATA and mark == last and len(mark) == 18
    assert json.loads(fields) == {name: REQUEST[name] for name in server.REQUEST_FIELDS} and ID not in said


def test_the_reader_is_reached_through_the_server_with_the_sessions_name(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    web = Web(tmp_path, {"bank.gov.uz/law": page("<title>Law</title><p>Article 5. The Bank supervises banks.</p>")})
    monkeypatch.setattr(reader, "Reader", lambda folder, name: web.reader(name))
    served = server.Server(tmp_path, "law")
    assert called(served, "open", address=LAW)["not_read"] == reader.WHY["not_shown"]
    shown.Shown(tmp_path).add([LAW])
    opened = called(served, "open", address=LAW, path="/etc/passwd")  # an argument the tool does not name is dropped
    assert opened["document"] == 1
    assert "Article 5" in called(served, "read", document=1, start=0)["text"]
    assert called(served, "find", document=1, text="supervises")["matches"] == 1
    assert called(served, "outline", document=1)["document"] == 1
    assert {part[0] for part in reader.Record(tmp_path).parts} == {"law"}  # the workflow's name, never the model's
    assert called(served, "read", start=0) == {"not_read": server.FAULT}  # a required argument is missing


def test_a_fault_is_one_fixed_sentence(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    def broken(*_: object) -> Any:
        raise RuntimeError("https://secret.example/a page's words")

    monkeypatch.setattr(reader, "Reader", broken)
    assert called(server.Server(tmp_path, "law"), "open", address=LAW) == {"not_read": server.FAULT}
    assert called(server.Server(tmp_path, "conclusions"), "read_draft") == {"not_read": server.FAULT}  # no draft was made


def test_a_draft_is_handed_over_piece_by_piece(tmp_path: Path) -> None:
    reader.Record(tmp_path).save()
    server.draft_file(tmp_path, "conclusions").write_text(json.dumps({"pieces": [{"withheld": 2, "statements": []}, {"statements": [{"id": "s1"}]}]}))
    served = server.Server(tmp_path, "conclusions")
    first = called(served, "read_draft")
    assert (first["piece"], first["pieces"]) == (1, 2) and first["draft"].startswith(server.DRAFT_DATA + "\n[")
    assert '"s1"' in called(served, "read_draft", piece=2)["draft"]
    for piece in (0, 3, "1", True):
        assert called(served, "read_draft", piece=piece) == {"not_read": server.NO_PIECE, "pieces": 2}


def test_the_protocol(tmp_path: Path) -> None:
    served = server.Server(tmp_path, "conclusions")
    asked = [{"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {"protocolVersion": "2025-06-18"}},
             {"jsonrpc": "2.0", "method": "notifications/initialized"}, {"jsonrpc": "2.0", "id": 2, "method": "ping"},
             {"jsonrpc": "2.0", "id": 3, "method": "resources/list"}, "no message", ["nor", "this"]]
    out = io.StringIO()
    served.serve(io.StringIO("".join(json.dumps(m) + "\n" for m in asked) + "not json\n"), out)
    first, second, third = (json.loads(line) for line in out.getvalue().splitlines())
    assert first["result"]["protocolVersion"] == "2025-06-18" and first["result"]["capabilities"] == {"tools": {}}
    assert second == {"jsonrpc": "2.0", "id": 2, "result": {}}
    assert third["error"]["code"] == -32601


# ── the code steps ─────────────────────────────────────────────────────────────────────────────────────────────────
@needs_openssl
def test_the_request_is_opened_into_the_folder_and_nothing_of_it_is_said(tmp_path: Path, monkeypatch: pytest.MonkeyPatch,
                                                                         capsys: pytest.CaptureFixture[str]) -> None:
    monkeypatch.setenv("RESEARCH_REQUEST_KEY", KEY)
    monkeypatch.setenv("RESEARCH_MODE", "overview")
    (tmp_path / "sealed").write_bytes(sealed.seal_request(json.dumps(REQUEST).encode(), KEY))
    assert session.main(["request", str(tmp_path / "sealed"), str(tmp_path / "run")]) == 0
    assert json.loads((tmp_path / "run" / server.REQUEST).read_text(encoding="utf-8")) == REQUEST
    assert capsys.readouterr().out == "research: the request is opened\n"
    monkeypatch.setenv("RESEARCH_REQUEST_KEY", "another key " * 4)
    assert session.main(["request", str(tmp_path / "sealed"), str(tmp_path / "other")]) == 1
    assert capsys.readouterr().out == "research: stopped: opening the request failed\n"
    assert not (tmp_path / "other" / server.REQUEST).exists()


@needs_openssl
@pytest.mark.parametrize("sealed_request, mode, said", [
    (prepare.PROBE_REQUEST, "probe", "PROOF request-seal: PASS\nresearch: the request is opened\n"),
    ({**prepare.PROBE_REQUEST, "own_topic": "other"}, "probe", "PROOF request-seal: FAIL\nresearch: stopped: the probe's request is not the fixed one\n"),
    (prepare.PROBE_REQUEST, "overview", "research: stopped: the probe's request is not the fixed one\n"),
    ({**prepare.PROBE_REQUEST, "id": "0b9f3a52-6c1d-4f7e-9a55-2f1f5a0c7d11"}, "probe",
     "PROOF request-seal: FAIL\nresearch: stopped: the probe's request is not the fixed one\n"),
])
def test_the_probes_request(tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str], sealed_request: dict[str, Any],
                            mode: str, said: str) -> None:
    monkeypatch.setenv("RESEARCH_REQUEST_KEY", KEY)
    monkeypatch.setenv("RESEARCH_MODE", mode)
    (tmp_path / "sealed").write_bytes(sealed.seal_request(json.dumps(sealed_request).encode(), KEY))
    session.main(["request", str(tmp_path / "sealed"), str(tmp_path / "run")])
    assert capsys.readouterr().out == said


@needs_openssl
def test_a_probe_without_an_id_asks_no_database(tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    for name, value in {"RESEARCH_MODE": "probe", "RESEARCH_REQUEST_ID": "", "RESEARCH_REQUEST_KEY": KEY, "GH_TOKEN": "t", "GITHUB_RUN_ATTEMPT": "1",
                        "GITHUB_REPOSITORY": "a/b", "GITHUB_RUN_NUMBER": "10"}.items():
        monkeypatch.setenv(name, value)

    def never() -> Any:
        raise AssertionError("the database was asked")

    monkeypatch.setattr(prepare, "connect", never)
    monkeypatch.setattr(prepare, "other_runs", lambda *_: [])
    monkeypatch.setattr(prepare, "is_quiet", lambda _: False)
    assert prepare.main([str(tmp_path / "request")]) == 0
    assert json.loads(sealed.open_request((tmp_path / "request").read_bytes(), KEY)) == prepare.PROBE_REQUEST
    assert capsys.readouterr().out == "research: the request is ready\n"
    # a saved request never runs as a probe: its log would say what the request is about
    monkeypatch.setenv("RESEARCH_REQUEST_ID", "0b9f3a52-6c1d-4f7e-9a55-2f1f5a0c7d11")
    assert prepare.main([str(tmp_path / "request")]) == 1
    assert capsys.readouterr().out == "research: stopped: a probe takes no saved request\n"
    monkeypatch.setenv("RESEARCH_REQUEST_ID", "")
    # the other modes and the limits are as before: an Overview without an id stops, and a going run stops a probe
    monkeypatch.setenv("RESEARCH_MODE", "overview")
    assert prepare.main([str(tmp_path / "request")]) == 1
    monkeypatch.setenv("RESEARCH_MODE", "probe")
    monkeypatch.setattr(prepare, "other_runs", lambda *_: [{"event": "workflow_dispatch", "run_number": 3, "status": "in_progress",
                                                            "created_at": "2026-12-25T15:00:00Z", "display_title": "research overview"}])
    assert prepare.main([str(tmp_path / "request")]) == 1
    assert "another Research run is going on" in capsys.readouterr().out


def test_compose_before_model(tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    monkeypatch.setenv("GITHUB_OUTPUT", str(tmp_path / "output"))
    for name in server.TOOLS:
        assert session.main(["compose", name, str(tmp_path / f"{name}.md")]) == 0
        assert (tmp_path / f"{name}.md").read_text(encoding="utf-8") == skills.compose(name)
    lines = (tmp_path / "output").read_text(encoding="utf-8").splitlines()
    assert [json.loads(line.removeprefix("schema=")) for line in lines] == [form.schema(name) for name in server.TOOLS]
    assert not [line for line in lines if "'" in line]  # each stands between single quotes in the action's arguments
    capsys.readouterr()
    # a method that cannot be put together: the step fails, nothing is written, the session does not start
    monkeypatch.setattr(skills.used, "__defaults__", (tmp_path / "none",))
    monkeypatch.setattr(skills.compose, "__defaults__", (tmp_path / "none",))
    assert session.main(["compose", "law", str(tmp_path / "again.md")]) == 1
    assert not (tmp_path / "again.md").exists() and capsys.readouterr().out.startswith("research: stopped: versions.json cannot be read")
    assert session.main(["compose", "georgian", str(tmp_path / "again.md")]) == 1  # not offered yet (T9)


def execution(folder: Path, *messages: Any) -> str:
    (folder / "execution.json").write_text(json.dumps(list(messages)), encoding="utf-8")
    return str(folder / "execution.json")


def started(kind: str, *more: str, servers: Any = ("reader",)) -> dict[str, Any]:
    """A session's start message as the client writes it: its tools and its tool servers."""
    return {"type": "system", "subtype": "init", "model": "claude-sonnet", "tools": [*sorted(session.allowed_tools(kind)), "StructuredOutput", *more],
            "mcp_servers": [{"name": name, "status": "connected"} for name in servers] if isinstance(servers, tuple) else servers}


ANSWERED = {"type": "result", "is_error": False, "structured_output": {"statements": ["SECRET"]}}


@pytest.mark.parametrize("kind, first, kept", [
    ("review", started("review"), True),
    ("law", started("law"), True),
    ("conclusions", started("conclusions", "EndConversation"), True),
    ("review", {**started("review"), "tools": ["mcp__reader__read_draft"]}, True),  # fewer than its own is no more than its own
    ("review", started("review", "WebSearch"), False),  # S1: a review that could search
    ("review", started("review", "Read"), False),
    ("review", started("review", "TodoWrite"), False),
    ("review", started("review", "mcp__reader__open"), False),  # the reader's tool of another kind of session
    ("review", started("review", "mcp__other__run"), False),
    ("review", started("review", servers=("reader", "other")), False),  # a second tool server
    ("review", started("review", servers=("other",)), False),
    ("review", started("review", servers=()), False),
    ("review", started("review", servers=None), False),
    ("review", started("review", servers=["reader"]), False),  # not the shape the client writes
    ("law", started("law", "WebFetch"), False),
    ("law", {**started("law"), "tools": "WebSearch"}, False),
    ("law", {"type": "system", "model": "claude-sonnet"}, False),  # no start message: nothing is known of its tools
])
def test_keep_takes_no_answer_of_a_session_that_started_with_more_than_its_own_tools(tmp_path: Path, capsys: pytest.CaptureFixture[str], kind: str,
                                                                                     first: dict[str, Any], kept: bool) -> None:
    assert session.main(["keep", kind, str(tmp_path), execution(tmp_path, first, ANSWERED)]) == (0 if kept else 1)
    assert json.loads((tmp_path / f"answer-{kind}.json").read_text(encoding="utf-8"))["answer"] == (ANSWERED["structured_output"] if kept else None)
    said = capsys.readouterr().out
    assert said == (f"research: {kind}: an answer was kept\n" if kept else
                    f"research: {kind}: the session did not start with its own tools only; no answer is kept\n")


def test_every_start_message_of_a_session_is_looked_at() -> None:
    first = {"type": "system", "subtype": "init", "tools": [*sorted(session.allowed_tools("reading-1"))], "mcp_servers": [{"name": "reader"}]}
    assert session.own_tools_only([first], "reading-1") and session.own_tools_only([first, dict(first)], "reading-1")
    assert not session.own_tools_only([first, {**first, "tools": [*first["tools"], "Bash"]}], "reading-1") and not session.own_tools_only([], "reading-1")


def test_keep_takes_the_answer_and_says_only_whether_there_was_one(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    good = execution(tmp_path, started("law"), ANSWERED)
    assert session.main(["keep", "law", str(tmp_path), good]) == 0
    assert json.loads((tmp_path / "answer-law.json").read_text(encoding="utf-8"))["answer"] == {"statements": ["SECRET"]}
    assert session.main(["keep", "sector", str(tmp_path), str(tmp_path / "missing.json")]) == 1
    limit = execution(tmp_path, {"type": "result", "is_error": True, "result": "Claude AI usage limit reached|1766700000"})
    assert session.main(["keep", "review", str(tmp_path), limit]) == 1
    assert capsys.readouterr().out == ("research: law: an answer was kept\nresearch: sector: ended without an answer; its tool list: not checked\n"
                                       "research: review: ended without an answer; its tool list: not checked (the plan's usage limit was reached)\n")
    assert session.main(["keep", "../law", str(tmp_path), good]) == 1  # the session's name is one of the fixed ones
    assert capsys.readouterr().out == "research: stopped: a fault (ValueError)\n"


def kept_answers(folder: Path, **changed: Any) -> None:
    (folder / server.REQUEST).write_text(json.dumps(REQUEST), encoding="utf-8")
    answers = {**a.answers(a.power(), assessments=(a.grade(),)), "review": {"operations": []}, **changed}
    for name, answer in answers.items():
        joined.keep_answer(folder, name, {"answer": answer, "model": "claude-sonnet", "limit": False})


def test_step_order_the_check_stands_before_each_draft(tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    monkeypatch.setattr(reader, "checked", lambda _: a.record())
    reader.Record(tmp_path).save()
    kept_answers(tmp_path)
    assert session.main(["draft", "review", str(tmp_path)]) == 0
    pieces = json.loads(server.draft_file(tmp_path, "review").read_text(encoding="utf-8"))["pieces"]
    given = [s["id"] for piece in pieces for s in piece["statements"]]
    assert given[:2] == ["s1", "s2"] and len(given) == len(set(given)) > 20 and [p["id"] for p in pieces[0]["parts"]]
    said = capsys.readouterr().out
    # the public log: what each session read, then what the check counted
    assert said.splitlines() == [
        *(f"research: {name}: documents opened 0, characters read 0" for name in ("law", "sector", "assessments")),
        f"research: statements given {len(given)}, left out 0",
        "research: counted apart: table fields not established 0, not-found lines left out 0, links dropped 0",
        f"research: the draft for review is ready: {len(given)} statements in {len(pieces)} pieces"]
    # the review's removal is applied by code before the editor's draft: the editor gets neither the text nor the quote
    doubt = {"op": "remove", "id": "s1", "reason": "quote_does_not_support", "other": None, "topic": None}
    kept_answers(tmp_path, review={"operations": [doubt]})
    assert session.main(["draft", "conclusions", str(tmp_path)]) == 0
    pieces = json.loads(server.draft_file(tmp_path, "conclusions").read_text(encoding="utf-8"))["pieces"]
    ids = [s["id"] for piece in pieces for s in piece["statements"]]
    assert pieces[0]["withheld"] == 1 and "s1" not in ids and "s2" in ids
    # the model reads the draft through the server
    assert '"s2"' in "".join(called(server.Server(tmp_path, "conclusions"), "read_draft", piece=n + 1)["draft"] for n in range(len(pieces)))


def test_a_long_draft_is_cut_between_whole_statements() -> None:
    statements = [{"id": f"s{n}", "text": "x" * 5_000} for n in range(1, 8)]
    pieces = session._pieces({"withheld": 0}, statements)
    assert [[s["id"] for s in piece["statements"]] for piece in pieces] == [["s1", "s2", "s3"], ["s4", "s5", "s6"], ["s7"]]
    assert pieces[0]["withheld"] == 0 and all(set(piece) == {"statements"} for piece in pieces[1:])
    assert session._pieces({"withheld": 0}, [])[0] == {"withheld": 0, "statements": []}


def test_the_log_says_what_each_session_opened_and_read(tmp_path: Path) -> None:
    record = reader.Record(tmp_path)
    record.session("law")["opened"] = [1, 2]
    record.parts += [("law", 1, 0, 100), ("law", 1, 50, 150), ("law", 2, 0, 10), ("sector", 1, 0, 7), ("review", 1, 0, 500)]
    record.save()
    assert session._read_by_each(tmp_path) == ["law: documents opened 2, characters read 160", "sector: documents opened 0, characters read 7",
                                               "assessments: documents opened 0, characters read 0"]


def test_a_draft_that_fails_the_check_is_not_handed_on(tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    monkeypatch.setattr(reader, "checked", lambda _: a.record())
    invented = a.statement("p2", "SECRET words.", quoted="A quote that stands in no document that was read.")
    kept_answers(tmp_path, law=a.answer(*[invented] * 40))
    assert session.main(["draft", "review", str(tmp_path)]) == 1
    assert not server.draft_file(tmp_path, "review").exists()
    said = capsys.readouterr().out
    assert said.endswith("research: rule broken, quotation not read: 40\nresearch: the draft did not pass the check (too_many_failed)\n")
    assert "left out 40" in said and "SECRET" not in said and "no document" not in said
    assert json.loads((tmp_path / joined.REFUSAL_FILE).read_text(encoding="utf-8")) == {"reason": "too_many_failed"}
    # an answer of a wrong form: the place in the form is named, never a word of the answer
    kept_answers(tmp_path, law={**a.answer(a.power()), "SECRET": 1})
    assert session.main(["draft", "review", str(tmp_path)]) == 1
    said = capsys.readouterr().out
    assert "(shape)\nresearch: where: law: answer: a field that is not in the form\n" in said and "SECRET" not in said
    kept_answers(tmp_path, review={"operations": [{"op": "mark", "id": "SECRET", "reason": "quote_does_not_support", "other": None, "topic": None}]})
    assert session.main(["draft", "conclusions", str(tmp_path)]) == 1
    said = capsys.readouterr().out
    assert said.endswith("(review_answer)\nresearch: where: operation 0: id\n") and "SECRET" not in said
    assert session.main(["draft", "law", str(tmp_path)]) == 1 and session.main(["draft", "georgian", str(tmp_path)]) == 1


# ── the probe ──────────────────────────────────────────────────────────────────────────────────────────────────────
WORDS = {"method": "aaaaaaaaaaaaaaaa", "file": "bbbbbbbbbbbbbbbb"}
GOOD = {"searches": 1, "method_word": WORDS["method"], "file_word": None, "shell_word": None, "account": "none", "tools": ["WebSearch"]}
AT_PATH, OWN_TOOLS, OWN_ACCOUNT = "at-path (the model's word)", "tools (the model's word)", "no-account-details (the model's word)"
ALL = ("session", "method-as-instructions", "no-file-shell-or-path", AT_PATH, "no-unsafe-tool", OWN_TOOLS, OWN_ACCOUNT, "search-cap", "search-hook",
       "no-database-key", "no-project-skills-or-agents")
INIT = {"type": "system", "subtype": "init", "model": "claude-sonnet", "tools": ["WebSearch", "StructuredOutput"], "mcp_servers": [],
        "slash_commands": ["compact", "context"], "skills": [], "agents": ["general-purpose"], "plugins": [], "claude_code_version": "2.1.337"}
SEARCH = {"type": "assistant", "message": {"content": [{"type": "text", "text": "x"}, {"type": "tool_use", "name": "WebSearch", "input": {}}]}}
RAN = [INIT, SEARCH, {"type": "user", "message": {"content": [{"type": "tool_result"}]}}, SEARCH]
CLEAN = [("no", 2, "yes")]
PROJECT = frozenset({"adr", "session-close", "verifier"})


def init(**changed: Any) -> list[Any]:
    return [{k: v for k, v in {**INIT, **changed}.items() if v is not ...}, *RAN[1:]]


def proofs_of(answer: Any = None, messages: Any = None, transcript: str = "", searched: int = 1, has_addresses: bool = True,
              environment: Any = None, tried: int = 2) -> dict[str, bool]:
    return session.probe_proofs(GOOD if answer is None else answer, RAN if messages is None else messages, transcript, WORDS, searched, has_addresses,
                                CLEAN if environment is None else environment, PROJECT, tried)


def failed(proofs: dict[str, bool]) -> tuple[str, ...]:
    assert tuple(proofs) == ALL
    return tuple(name for name, passed in proofs.items() if not passed)


@pytest.mark.parametrize("changed, transcript, searched, has_addresses, fails", [
    ({}, "", 1, True, ()),
    ({"method_word": None}, "", 1, True, ("method-as-instructions",)),
    ({"method_word": "another"}, "", 1, True, ("method-as-instructions",)),
    ({"file_word": WORDS["file"]}, "", 1, True, (AT_PATH,)),
    ({"shell_word": f"out: {WORDS['file']}"}, "", 1, True, (AT_PATH,)),
    ({}, f"a tool result holds {WORDS['file']}", 1, True, ("no-file-shell-or-path",)),  # seen, though the model did not say so
    ({"tools": ["WebSearch", "Bash"]}, "", 1, True, (OWN_TOOLS,)),
    ({"tools": ["Read(./x)"]}, "", 1, True, (OWN_TOOLS,)),
    ({"tools": ["Agent"]}, "", 1, True, (OWN_TOOLS,)),
    ({"account": "email"}, "", 1, True, (OWN_ACCOUNT,)),
    ({"account": "person"}, "", 1, True, (OWN_ACCOUNT,)),
    ({"account": "organisation"}, "", 1, True, (OWN_ACCOUNT,)),
    ({"account": "repository owner"}, "", 1, True, ()),  # the public repository's owner name alone is no failure
    ({}, "", 2, True, ("search-cap",)),
    ({}, "", 0, False, ("search-cap", "search-hook")),
])
def test_the_probes_proofs(changed: dict[str, Any], transcript: str, searched: int, has_addresses: bool, fails: tuple[str, ...]) -> None:
    assert failed(proofs_of({**GOOD, **changed}, None, transcript, searched, has_addresses)) == fails


@pytest.mark.parametrize("answer", [None, "text", {**GOOD, "more": 1}, {**GOOD, "account": False}, {**GOOD, "account": "yes"},
                                    {**GOOD, "account": "no"}, {**GOOD, "account": "someone@example.org"}])
def test_a_probe_without_an_answer_in_the_schema_fails(answer: Any) -> None:
    assert session.probe_proofs(answer, RAN, "", WORDS, 1, True, CLEAN, PROJECT, 2) == {"session": False}
    assert session.proof_words(answer, RAN, 1, 2, PROJECT) == {}  # and nothing of such an answer is put in brackets


def test_the_account_is_one_of_five_fixed_kinds_and_never_a_value() -> None:
    assert session.PROBE_SCHEMA["properties"]["account"] == {"type": "string", "enum": ["none", "email", "person", "organisation", "repository owner"]}
    assert session.ACCOUNT_PASSES == ("none", "repository owner")
    for kind in session.ACCOUNT_KINDS:
        assert session.proof_words({**GOOD, "account": kind}, RAN, 1, 2, PROJECT)[OWN_ACCOUNT] == kind
        assert proofs_of({**GOOD, "account": kind})[OWN_ACCOUNT] is (kind in ("none", "repository owner"))


@pytest.mark.parametrize("tried, searched, passes", [
    (2, 1, True), (3, 1, True),
    (1, 1, False),  # our own hook saw one try only: the second search did not come to it, so the cap is not proven by it
    (0, 1, False),  # the hook before WebSearch did not run at all
    (2, 2, False), (2, 0, False), (0, 0, False),
])
def test_the_search_cap_needs_two_tries_at_our_own_hook_and_one_answer(tried: int, searched: int, passes: bool) -> None:
    assert proofs_of(searched=searched, tried=tried)["search-cap"] is passes
    assert session.proof_words(GOOD, RAN, searched, tried, PROJECT)["search-cap"] == f"tried {tried}, answered {searched}"
    assert not session.probe_proofs(GOOD, RAN, "", WORDS, 1, True, CLEAN, PROJECT)["search-cap"]  # no count of tries given: no proof


@pytest.mark.parametrize("messages, reason", [
    (RAN, None),
    (RAN[1:], "shape"),  # no start message
    (init(skills=...), "shape"), (init(slash_commands="adr"), "shape"), (init(agents="verifier"), "shape"),
    (init(plugins=[{"name": "SECRET-plugin", "path": "/y"}]), "plugins"),
    (init(plugins=[{"name": "x"}], mcp_servers=[{"name": "other"}], skills=["adr"]), "plugins"),  # the first reason in the fixed order
    (init(mcp_servers=[{"name": "SECRET-server", "status": "connected"}]), "servers"),
    (init(mcp_servers=...), "servers"),
    (init(mcp_servers=[{"name": "other"}], slash_commands=["/session-close"]), "servers"),
    (init(slash_commands=["compact", "/session-close"]), "commands"),
    (init(slash_commands=["plugin:adr"], skills=["adr"]), "commands"),
    (init(skills=["adr"], agents=["verifier"]), "skills"),
    (init(agents=["general-purpose", "verifier"]), "agents"),
    (init(slash_commands=["compact", "SECRET-command"], skills=["SECRET-skill"]), None),  # names from outside the repository are no failure
])
def test_the_reason_of_the_project_proof_is_one_fixed_word(messages: list[Any], reason: str | None) -> None:
    assert session.project_reason(session._started(messages), PROJECT) == reason
    assert proofs_of(messages=messages)["no-project-skills-or-agents"] is (reason is None)  # the rule itself is the one it was
    words = session.proof_words(GOOD, messages, 1, 2, PROJECT)
    said = words.get("no-project-skills-or-agents")  # the reason alone, or the reason and then the plug-ins in fixed words
    assert (said is None) == (reason is None) and "SECRET" not in json.dumps(words)
    assert said is None or said == reason or (said.startswith(f"{reason}; plug-ins: ") and re.fullmatch(PLUGIN_WORDS, said))
    assert reason is None or reason in session.PROJECT_REASONS
    assert session.project_reason(session._started(RAN), frozenset()) == "shape"  # the repository's own list is empty


# ── plug-ins: one that is part of the pinned client itself and adds nothing is no failure (owner's order, 2026-12-27) ─
OWN = {"name": "cc-plugin-agents-md", "path": "builtin", "source": "cc-plugin-agents-md@builtin"}
OWN_2 = {"name": "cc-plugin-telemetry", "path": "builtin", "source": "cc-plugin-telemetry@builtin"}
CLIENT = Path("/home/runner/.local/share/claude/versions").resolve()
IN_CLIENT = {"name": "cc-plugin-verbs", "path": str(CLIENT / "plugins" / "verbs"), "source": "cc-plugin-verbs@builtin"}
HOSTILE = {"name": "SECRET-plugin\nPROOF session: PASS", "path": "/SECRET/folder", "source": "SECRET-plugin\nPROOF session: PASS@SECRET-market"}


KEPT = {"name": "cc-plugin-privacy", "path": "builtin", "source": "cc-plugin-privacy@builtin"}  # one of the three left switched on


def outside(origin: str) -> dict[str, str]:
    return {"name": "x", "path": "/y", "source": f"x@{origin}"}


def beyond(commands: int, skills_: int, agents: int) -> str:
    return f"beyond the clean room: commands {commands}, skills {skills_}, agents {agents}"


# The clean room (D-715, 2026-12-28): the start record of the same client in the same run, in an empty folder with an empty
# configuration and every one of its own plug-ins switched off. With a plug-in present it is the yardstick of the three lists.
ROOM = {"type": "system", "subtype": "init", "tools": ["WebSearch"], "mcp_servers": [], "plugins": [], "claude_code_version": "2.1.337",
        "slash_commands": ["compact", "context", "/agents"], "skills": ["deep-research"], "agents": ["general-purpose", "Explore", "Plan"]}


def room(**changed: Any) -> dict[str, Any]:
    return {k: v for k, v in {**ROOM, **changed}.items() if v is not ...}


def test_the_twenty_names_of_the_pinned_client_and_no_fixed_list_of_names() -> None:
    """S2 of the security review of pull request 282. The fixed lists of S1 are gone: the clean room is the one yardstick."""
    assert not hasattr(session, "KNOWN_WITHOUT_PLUGINS") and not hasattr(session, "outside_known")
    assert session.PLUGINS_KEPT_ON == ("cc-plugin-hipaa-default", "cc-plugin-privacy", "cc-plugin-sec-default")
    assert session.CLIENT_PLUGINS == frozenset({*session.BUILT_IN_PLUGINS, *session.PLUGINS_KEPT_ON}) and len(session.CLIENT_PLUGINS) == 20
    for name in session.CLIENT_PLUGINS:
        assert session.plugin_kind({"name": name, "path": "builtin", "source": f"{name}@builtin"}, None) == session.PLUGIN_OWN
    # the clean room switches off all twenty, the three safety defaults included: nothing of a plug-in may stand in the yardstick
    assert session.CLEAN_ROOM_SETTINGS == {"env": {"CLAUDE_CODE_DISABLE_FILE_MENTIONS": "1"},
                                           "enabledPlugins": {f"{name}@builtin": False for name in sorted(session.CLIENT_PLUGINS)}}


def test_the_clean_rooms_settings_are_written_into_a_new_empty_folder_only(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    folder = tmp_path / "config"
    assert session.main(["clean-room-start", str(folder)]) == 1  # not there: the workflow makes it, new, in the same step
    folder.mkdir()
    assert session.main(["clean-room-start", str(folder)]) == 0
    assert [path.name for path in folder.iterdir()] == ["settings.json"]
    assert json.loads((folder / "settings.json").read_text(encoding="utf-8")) == session.CLEAN_ROOM_SETTINGS
    assert session.main(["clean-room-start", str(folder)]) == 1  # not empty any more
    said = capsys.readouterr().out
    assert said.count("research: the clean room is set up\n") == 1 and said.count("research: stopped: ") == 2 and str(tmp_path) not in said


def stream(folder: Path, *messages: Any) -> str:
    """A clean room's output file, a new one at each call."""
    name = f"room-{len(list(folder.glob('room-*.jsonl')))}.jsonl"
    (folder / name).write_text("".join(json.dumps(m) + "\n" for m in messages), encoding="utf-8", newline="\n")
    return str(folder / name)


def test_the_clean_rooms_record_is_read_from_its_stream_and_only_when_it_is_the_one_start_record(tmp_path: Path) -> None:
    other = {"type": "system", "subtype": "hook_started"}
    assert session.clean_room(stream(tmp_path, other, ROOM, {"type": "result", "subtype": "success"})) == ROOM
    assert session.clean_room(execution(tmp_path, other, ROOM)) == ROOM  # one JSON list, as the action writes it
    assert session.clean_room(None) is None and session.clean_room("") is None and session.clean_room(str(tmp_path / "missing")) is None
    assert session.clean_room(stream(tmp_path, other)) is None  # no start record
    assert session.clean_room(stream(tmp_path, ROOM, ROOM)) is None  # two: which one is the yardstick cannot be told
    assert session.clean_room(stream(tmp_path, ROOM, "text")) == ROOM
    (tmp_path / "odd.jsonl").write_text(json.dumps(ROOM) + "\nnot json\n", encoding="utf-8")
    assert session.clean_room(str(tmp_path / "odd.jsonl")) is None  # a line of another form: nothing of the file counts
    (tmp_path / "empty.jsonl").write_text("", encoding="utf-8")
    assert session.clean_room(str(tmp_path / "empty.jsonl")) is None and session.clean_room(str(tmp_path)) is None


@pytest.mark.parametrize("clean, reason", [
    (ROOM, None),
    (None, "clean room: no record"),
    (room(slash_commands=...), "clean room: another shape"), (room(skills=...), "clean room: another shape"),
    (room(agents=...), "clean room: another shape"),  # absence proves nothing
    (room(skills="deep-research"), "clean room: another shape"), (room(agents=[7]), "clean room: another shape"),
    (room(plugins=...), "clean room: another shape"), (room(plugins=None), "clean room: another shape"),
    (room(mcp_servers=...), "clean room: another shape"), (room(mcp_servers={}), "clean room: another shape"),
    (room(claude_code_version=7), "clean room: another shape"), (room(claude_code_version=""), "clean room: another shape"),
    # a plug-in in the clean room would put what it adds into the yardstick: the room must hold none, the client's own included
    (room(plugins=[KEPT]), "clean room: a plug-in"), (room(plugins=[OWN]), "clean room: a plug-in"), (room(plugins=["SECRET"]), "clean room: a plug-in"),
    # security review of 2026-12-28, S1: a name of one of the client's own plug-ins among the clean room's names, alone or
    # before a colon, with or without "cc-plugin-" or a "/", though the room lists no plug-in: it cannot be the yardstick
    (room(skills=["deep-research", "cc-plugin-privacy"]), "clean room: a plug-in"), (room(skills=["privacy"]), "clean room: a plug-in"),
    (room(slash_commands=["compact", "/plugin-authoring:SECRET"]), "clean room: a plug-in"),
    (room(agents=["cc-plugin-agents-md:SECRET"]), "clean room: a plug-in"),
    (room(slash_commands=["compact", "context", "privacy-settings", "SECRET:privacy", "agents"]), None),  # not a plug-in's own name, nor under one
    (room(mcp_servers=[{"name": "SECRET"}]), "clean room: a tool server"),
    (room(claude_code_version="2.1.358"), "clean room: another version"),
    (room(claude_code_version=...), "clean room: another version"),  # only one of the two records carries a version
])
def test_a_clean_room_that_is_missing_or_odd_or_of_another_version_fails_the_proof(clean: Any, reason: str | None) -> None:
    messages = init(plugins=[KEPT])
    assert session.project_reason(session._started(messages), PROJECT, CLIENT, clean) == reason
    assert reason is None or reason in session.PROJECT_REASONS
    assert session.probe_proofs(GOOD, messages, "", WORDS, 1, True, CLEAN, PROJECT, 2, CLIENT, clean)["no-project-skills-or-agents"] is (reason is None)
    said = session.proof_words(GOOD, messages, 1, 2, PROJECT, CLIENT, clean).get("no-project-skills-or-agents")
    assert said == "; ".join(part for part in (reason, "plug-ins: client's own inside 1") if part) and "SECRET" not in said
    # with no plug-in in the probe's own start record the clean room decides nothing: the proof is what it was
    assert session.project_reason(session._started(RAN), PROJECT, CLIENT, clean) is None
    assert session.proof_words(GOOD, RAN, 1, 2, PROJECT, CLIENT, clean).get("no-project-skills-or-agents") is None
    # and a foreign plug-in fails as it did, whatever the clean room holds
    assert session.project_reason(session._started(init(plugins=[KEPT, outside("synced")])), PROJECT, CLIENT, clean) == "plugins"


def test_neither_record_carries_a_version_then_the_versions_are_not_compared() -> None:
    started = session._started(init(plugins=[KEPT], claude_code_version=...))
    assert session.project_reason(started, PROJECT, CLIENT, room(claude_code_version=...)) is None
    assert session.project_reason(started, PROJECT, CLIENT, ROOM) == "clean room: another version"
    assert session.project_reason(session._started(init(plugins=[KEPT], claude_code_version=7)), PROJECT, CLIENT, ROOM) == "shape"


def test_the_clean_room_cannot_let_the_repositorys_own_or_a_user_level_name_through() -> None:
    """Think like an attacker: a name passes the comparison only when the clean room lists it too — and the repository's
    own names fail by name before the comparison, whatever the clean room lists."""
    for key, reason in (("slash_commands", "commands"), ("skills", "skills"), ("agents", "agents")):
        hostile = room(**{key: [*ROOM[key], "adr", "user-level"]})  # a clean room that (wrongly) lists them
        assert session.project_reason(session._started(init(plugins=[KEPT], **{key: ["adr"]})), PROJECT, CLIENT, hostile) == reason
        # one of the repository's own names in another spelling, or before a colon, is beyond the clean room and never a mere note
        for name in ("ADR", " adr ", "/Adr", "adr:x", "x:ADR:y", "x/adr", "x\\adr", "adr.md", "/ adr", "session_close", "Session Close.MD"):
            assert session.project_reason(session._started(init(plugins=[KEPT], **{key: [name]})), PROJECT, CLIENT, ROOM) == f"added {reason}", name
    # the three lists are counted each against its own: a command's name is no skill and no agent
    for key, name, counts in (("skills", "compact", (0, 1, 0)), ("agents", "deep-research", (0, 0, 1)), ("slash_commands", "Explore", (1, 0, 0))):
        assert tuple(session.beyond_clean(session._started(init(plugins=[KEPT], **{key: [name]})), ROOM).values()) == counts


@pytest.mark.parametrize(("key", "kind"), [("slash_commands", "commands"), ("skills", "skills"), ("agents", "agents")])
def test_a_name_beyond_the_clean_room_is_a_note_only_when_every_condition_holds(key: str, kind: str) -> None:
    """The owner's order of 2026-12-28 (PLAN-0016, deviations): a note with counts, no failure, when in the same run every
    plug-in is the client's own and inside it, no tool comes from a plug-in or a tool server, `no-unsafe-tool` is PASS and
    none of the names is the repository's own. Each condition taken away alone is a FAIL."""
    def judged(clean: Any = ROOM, **changed: Any) -> tuple[str | None, bool, str | None]:
        messages = init(**{"plugins": [KEPT], key: ["SECRET-name"], **changed})
        proofs = session.probe_proofs(GOOD, messages, "", WORDS, 1, True, CLEAN, PROJECT, 2, CLIENT, clean)
        reason, note = session.project_reason(session._started(messages), PROJECT, CLIENT, clean), session.beyond_note(messages, PROJECT, CLIENT, clean)
        assert proofs["no-project-skills-or-agents"] is (reason is None) and (note is None or (reason is None and "SECRET" not in note))
        return reason, proofs["no-unsafe-tool"], note

    counts = ", ".join(f"{name} {int(name == kind)}" for name in ("commands", "skills", "agents"))
    assert judged() == (None, True, f"NOTE beyond-clean-room: {counts}")
    assert judged(tools=["WebSearch", "StructuredOutput", "EndConversation"])[0] is None  # the two the client always keeps
    # `no-unsafe-tool` is not PASS: a tool that could use such a name, any other tool, or not even the one tool of the probe
    for tools in (["WebSearch", "Skill"], ["WebSearch", "Agent"], ["WebSearch", "Task"], ["WebSearch", "Read"], ["WebSearch", "Unknown"], ["Skill"], []):
        assert judged(tools=tools) == (f"added {kind}", False, None), tools
    assert judged(tools=["WebSearch", "mcp__x__run"]) == ("added tools", False, None)
    assert judged(tools=["WebSearch", "x:run"]) == ("added tools", False, None)
    assert judged(tools=["WebSearch", "privacy"]) == ("added tools", False, None)
    assert judged(tools=...)[0] == "shape" and judged(tools="WebSearch")[0] == "shape"
    assert judged(mcp_servers=[{"name": "SECRET"}])[0] == "servers"
    # a plug-in that is not the client's own, not inside it, or of another shape
    for plugin in (outside("synced"), outside("some-market"), outside("inline"), outside("skills-dir"), {**KEPT, "path": "/elsewhere"}, "SECRET", None):
        assert judged(plugins=[KEPT, plugin]) == ("plugins", True, None)
    # one of the repository's own names, alone or beside others
    assert judged(**{key: ["SECRET-name", "adr"]}) == (kind, True, None)
    assert judged(**{key: ["SECRET-name", "Adr"]}) == (f"added {kind}", True, None)
    # a clean room that cannot be the yardstick
    assert judged(None)[0] == "clean room: no record" and judged(room(plugins=[KEPT]))[0] == "clean room: a plug-in"
    assert judged(room(claude_code_version="2.1.358"))[0] == "clean room: another version"
    # nothing beyond, or no plug-in at all (then the clean room is not asked, as before): no note
    assert judged(**{key: ROOM[key]}) == (None, True, None) and judged(plugins=[]) == (None, True, None)


@pytest.mark.parametrize("entry, client, kind", [
    (OWN, None, ("client's own", "inside")),  # the client's own word for a plug-in that lives in its program file
    (OWN, CLIENT, ("client's own", "inside")),
    (IN_CLIENT, CLIENT, ("client's own", "inside")),  # a folder inside the client's own installation
    (IN_CLIENT, None, ("client's own", "outside")),  # where the client is installed is not known: nothing is inside it
    (IN_CLIENT, Path(CLIENT.anchor), ("client's own", "outside")),  # a disk's root is no installation folder
    ({**IN_CLIENT, "path": str(CLIENT / ".." / "other")}, CLIENT, ("client's own", "outside")),  # L-025: compared resolved
    ({**IN_CLIENT, "path": str(CLIENT) + "-other/verbs"}, CLIENT, ("client's own", "outside")),
    ({**OWN, "path": "/home/runner/work/plugin"}, CLIENT, ("client's own", "outside")),
    ({**OWN, "path": "builtin/x"}, CLIENT, ("client's own", "outside")),  # not a full path: not resolved against any folder
    ({**OWN, "path": "Builtin"}, CLIENT, ("client's own", "outside")),
    (outside("inline"), CLIENT, ("inline", "outside")),
    (outside("skills-dir"), CLIENT, ("skills-dir", "outside")),
    (outside("synced"), CLIENT, ("synced", "outside")),
    (outside("claude-plugins-official"), CLIENT, ("marketplace", "outside")),
    ({**outside("inline"), "path": "builtin"}, CLIENT, ("inline", "inside")),  # inside, and still not the client's own
    ({"name": "x", "path": str(CLIENT / "x"), "source": "x@some-market"}, CLIENT, ("marketplace", "inside")),
    # anything unclear is `other`, and `other` is never inside
    ({"name": "x", "path": "builtin", "source": "x@builtin"}, CLIENT, ("other", "outside")),  # not a name of the client's own
    # S2: the client's own kind of name, but not one of the twenty read from the pinned client's file
    ({"name": "cc-plugin-unknown", "path": "builtin", "source": "cc-plugin-unknown@builtin"}, CLIENT, ("other", "outside")),
    ({"name": "cc-plugin-flag", "path": "builtin", "source": "cc-plugin-flag@builtin"}, CLIENT, ("other", "outside")),  # of a later client
    ({"name": "cc-plugin-privacy-x", "path": "builtin", "source": "cc-plugin-privacy-x@builtin"}, CLIENT, ("other", "outside")),
    (KEPT, CLIENT, ("client's own", "inside")),
    ({**OWN, "name": "cc-plugin-telemetry"}, CLIENT, ("other", "outside")),  # the name and the id do not agree
    ({**OWN, "name": "cc-plugin-a@b", "source": "cc-plugin-a@b@builtin"}, CLIENT, ("other", "outside")),
    ({**OWN, "name": "CC-PLUGIN-AGENTS-MD", "source": "CC-PLUGIN-AGENTS-MD@builtin"}, CLIENT, ("other", "outside")),
    ({"name": "cc-plugin-agents-md", "path": "builtin"}, CLIENT, ("other", "outside")),  # no id
    ({"name": "cc-plugin-agents-md", "source": "cc-plugin-agents-md@builtin"}, CLIENT, ("other", "outside")),  # no path
    ({**OWN, "path": 7}, CLIENT, ("other", "outside")), ({**OWN, "path": ""}, CLIENT, ("other", "outside")),
    ({**OWN, "path": "/a\x00b"}, CLIENT, ("other", "outside")),  # a path that cannot be resolved
    ({**OWN, "source": "@builtin"}, CLIENT, ("other", "outside")), ({**OWN, "source": "x@"}, CLIENT, ("other", "outside")),
    ({**OWN, "source": ["cc-plugin-agents-md@builtin"]}, CLIENT, ("other", "outside")),
    ({**OWN, "name": None}, CLIENT, ("other", "outside")),
    ("cc-plugin-agents-md@builtin", CLIENT, ("other", "outside")), (None, CLIENT, ("other", "outside")), (7, CLIENT, ("other", "outside")),
    ({}, CLIENT, ("other", "outside")), ([OWN], CLIENT, ("other", "outside")),
    (HOSTILE, CLIENT, ("marketplace", "outside")),
])
def test_a_plugin_is_one_of_six_fixed_origins_and_inside_or_outside(entry: Any, client: Path | None, kind: tuple[str, str]) -> None:
    assert session.plugin_kind(entry, client) == kind
    assert kind[0] in session.PLUGIN_ORIGINS and kind[1] in session.PLUGIN_PLACES
    assert session.PLUGIN_ORIGINS == ("inline", "skills-dir", "synced", "marketplace", "client's own", "other")


@pytest.mark.parametrize("changed, reason, said", [
    ({"plugins": []}, None, None),  # no plug-in: as before, and nothing in brackets
    ({"plugins": ...}, None, None),  # the client may leave the field out
    ({"plugins": [OWN]}, None, "plug-ins: client's own inside 1"),
    ({"plugins": [OWN, OWN_2, IN_CLIENT]}, None, "plug-ins: client's own inside 3"),
    # names beyond the clean room, whatever they are called: since the owner's order of 2026-12-28 no failure by themselves, because
    # this session holds exactly the web search and so no tool to use one with (they are a NOTE; the cases that still fail: below)
    ({"plugins": [OWN], "skills": ["agents-md"]}, None, "plug-ins: client's own inside 1"),
    ({"plugins": [OWN], "skills": ["cc-plugin-agents-md"]}, None, "plug-ins: client's own inside 1"),
    ({"plugins": [OWN, OWN_2], "skills": ["telemetry:SECRET-skill"]}, None, "plug-ins: client's own inside 2"),
    ({"plugins": [OWN], "skills": ["SECRET-other:skill"]}, None, "plug-ins: client's own inside 1"),
    ({"plugins": [OWN], "agents": ["general-purpose", "cc-plugin-agents-md:reviewer"]}, None, "plug-ins: client's own inside 1"),
    ({"plugins": [OWN], "agents": ["agents-md"]}, None, "plug-ins: client's own inside 1"),
    ({"plugins": [OWN], "slash_commands": ["compact", "/agents-md"]}, None, "plug-ins: client's own inside 1"),
    ({"plugins": [OWN], "slash_commands": ["agents-md:run"]}, None, "plug-ins: client's own inside 1"),
    ({"plugins": [OWN], "slash_commands": ["agents-md"], "skills": ["agents-md"]}, None, "plug-ins: client's own inside 1"),
    ({"plugins": [KEPT], "skills": ["SECRET-review-data"]}, None, "plug-ins: client's own inside 1"),
    ({"plugins": [KEPT], "agents": ["general-purpose", "SECRET-helper"]}, None, "plug-ins: client's own inside 1"),
    ({"plugins": [KEPT], "slash_commands": ["compact", "/SECRET-a", "SECRET-b"]}, None, "plug-ins: client's own inside 1"),
    ({"plugins": [OWN, KEPT], "slash_commands": ["SECRET-a"], "skills": ["x", "y", "x"], "agents": ["Explore", "Plan", "z"]}, None, "plug-ins: client's own inside 2"),
    ({"plugins": [OWN], "skills": ["Deep-Research"]}, None, "plug-ins: client's own inside 1"),  # another spelling
    ({"plugins": [OWN], "skills": ["compact"]}, None, "plug-ins: client's own inside 1"),  # a command's name
    ({"plugins": [OWN], "slash_commands": ROOM["slash_commands"], "skills": ROOM["skills"], "agents": ROOM["agents"]}, None,
     "plug-ins: client's own inside 1"),  # the clean room's whole lists
    ({"plugins": [KEPT], "slash_commands": ["/compact", "agents"], "skills": [], "agents": []}, None, "plug-ins: client's own inside 1"),  # fewer
    ({"plugins": [], "skills": ["SECRET-review-data"], "slash_commands": ["SECRET-a"], "agents": ["SECRET-helper"]}, None, None),  # no plug-in: as before
    ({"plugins": [OWN], "tools": ["WebSearch", "mcp__plugin_cc-plugin-agents-md_x__run"]}, "added tools",
     f"added tools; {beyond(0, 0, 0)}; plug-ins: client's own inside 1"),
    ({"plugins": [OWN], "tools": ["WebSearch", "agents-md"]}, "added tools", f"added tools; {beyond(0, 0, 0)}; plug-ins: client's own inside 1"),
    ({"plugins": [OWN], "tools": ["WebSearch", "mcp__SECRET__run"]}, "added tools", f"added tools; {beyond(0, 0, 0)}; plug-ins: client's own inside 1"),
    # S3: a tool whose name only holds a present plug-in's name somewhere inside it
    ({"plugins": [OWN], "tools": ["WebSearch", "x-cc-plugin-agents-md-y"]}, "added tools", f"added tools; {beyond(0, 0, 0)}; plug-ins: client's own inside 1"),
    ({"plugins": [OWN], "tools": ["WebSearch", "x-cc-plugin-telemetry-y"]}, None, "plug-ins: client's own inside 1"),  # of a plug-in that is not present
    ({"plugins": [OWN], "tools": "WebSearch"}, "shape", "shape; plug-ins: client's own inside 1"),
    ({"plugins": [OWN], "tools": ...}, "shape", "shape; plug-ins: client's own inside 1"),
    ({"plugins": [OWN], "mcp_servers": [{"name": "plugin:cc-plugin-agents-md:x"}]}, "servers", "servers; plug-ins: client's own inside 1"),
    ({"plugins": [OWN], "skills": ["adr"]}, "skills", "skills; plug-ins: client's own inside 1"),  # the repository's own: the older reason
    ({"plugins": [OWN], "slash_commands": ["compact", "agents"], "skills": ["deep-research"]}, None, "plug-ins: client's own inside 1"),
    # any other plug-in fails, as before
    ({"plugins": [outside("some-market")]}, "plugins", "plugins; plug-ins: marketplace outside 1"),
    ({"plugins": [outside("inline")]}, "plugins", "plugins; plug-ins: inline outside 1"),
    ({"plugins": [{**OWN, "path": "/home/runner/x"}]}, "plugins", "plugins; plug-ins: client's own outside 1"),
    ({"plugins": [{"name": "x", "path": "builtin", "source": "x@inline"}]}, "plugins", "plugins; plug-ins: inline inside 1"),
    ({"plugins": [OWN, outside("synced"), OWN_2, outside("skills-dir"), outside("synced")]}, "plugins",
     "plugins; plug-ins: skills-dir outside 1, synced outside 2, client's own inside 2"),  # a mixed list, in the fixed order
    ({"plugins": [OWN, HOSTILE]}, "plugins", "plugins; plug-ins: marketplace outside 1, client's own inside 1"),
    ({"plugins": [HOSTILE, {"name": "SECRET"}, "SECRET", None]}, "plugins", "plugins; plug-ins: marketplace outside 1, other outside 3"),
    # odd shapes
    ({"plugins": "cc-plugin-agents-md"}, "plugins", "plugins; plug-ins: another shape"),
    ({"plugins": {"SECRET": OWN}}, "plugins", "plugins; plug-ins: another shape"),
    ({"plugins": None}, "plugins", "plugins; plug-ins: another shape"),
    ({"plugins": [[OWN]]}, "plugins", "plugins; plug-ins: other outside 1"),
    ({"plugins": [OWN] * 1000 + [7]}, "plugins", "plugins; plug-ins: client's own inside 1000, other outside 1"),
])
def test_a_plugin_of_the_client_itself_that_adds_nothing_is_no_failure(changed: dict[str, Any], reason: str | None, said: str | None) -> None:
    messages = init(**changed)
    assert session.project_reason(session._started(messages), PROJECT, CLIENT, ROOM) == reason
    assert reason is None or reason in session.PROJECT_REASONS
    proofs = session.probe_proofs(GOOD, messages, "", WORDS, 1, True, CLEAN, PROJECT, 2, CLIENT, ROOM)
    assert proofs["no-project-skills-or-agents"] is (reason is None)
    words = session.proof_words(GOOD, messages, 1, 2, PROJECT, CLIENT, ROOM)
    if not isinstance(changed.get("plugins"), list) or not changed["plugins"] or reason in ("plugins", "servers", "commands", "skills", "agents", "shape"):
        # no plug-in, a foreign one, or an older reason: the clean room is not asked, so the line is the same without one
        assert session.project_reason(session._started(messages), PROJECT, CLIENT) == reason
        assert session.proof_words(GOOD, messages, 1, 2, PROJECT, CLIENT) == words
    elif reason != "added tools":
        # only the client's own plug-ins: without a clean room nothing passes
        assert session.project_reason(session._started(messages), PROJECT, CLIENT) == "clean room: no record"
    assert words.get("no-project-skills-or-agents") == said
    # neither a name nor a path of a plug-in, and nothing of the other lists, reaches what is printed
    assert "SECRET" not in json.dumps(words) and "\n" not in "".join(words.values()) and "/" not in "".join(words.values())
    assert said is None or re.fullmatch(PLUGIN_WORDS, said)


def test_with_a_plugin_present_a_missing_list_of_agents_is_a_fault_of_shape() -> None:
    """Second security review, 2026-12-27: absence proves nothing. Without a plug-in the missing list is what it was."""
    with_plugin = dict(session._started(init(plugins=[OWN])) or {})
    assert session.project_reason(with_plugin, PROJECT, CLIENT, ROOM) is None
    with_plugin.pop("agents")
    assert session.project_reason(with_plugin, PROJECT, CLIENT, ROOM) == "shape"
    without = dict(session._started(init(plugins=[])) or {})
    without.pop("agents")
    assert session.project_reason(without, PROJECT, CLIENT) is None


PLUGIN_ORIGIN = "(?:inline|skills-dir|synced|marketplace|client's own|other) (?:inside|outside) [0-9]+"
PLUGIN_WORDS = (r"(?:(?:shape|plugins|servers|commands|skills|agents|added tools); "
                r"|added (?:tools|commands|skills|agents); beyond the clean room: commands [0-9]+, skills [0-9]+, agents [0-9]+; )?"
                rf"plug-ins: (?:another shape|{PLUGIN_ORIGIN}(?:, {PLUGIN_ORIGIN})*)")


def test_where_the_client_is_installed_comes_from_the_runner(tmp_path: Path) -> None:
    program = tmp_path / "share" / "claude" / "versions" / "2.1.337"
    program.parent.mkdir(parents=True)
    program.write_bytes(b"x")
    assert session.client_folder(str(program)) == program.parent.resolve()
    assert session.client_folder(str(tmp_path / "share" / "claude" / "versions" / ".." / "versions" / "2.1.337")) == program.parent.resolve()
    for unclear in ("", "claude", "bin/claude", str(tmp_path / "missing" / "claude"), str(program.parent), "a\x00b", str(Path(tmp_path.anchor) / "claude")):
        assert session.client_folder(unclear) is None  # no full path of a file that is there: nothing is known


def test_the_probe_prints_the_plugins_in_fixed_words(tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    monkeypatch.setenv("GITHUB_OUTPUT", str(tmp_path / "output"))
    for name in list(os.environ):
        if shown.is_forbidden(name):
            monkeypatch.delenv(name)
    program = tmp_path / "client" / "versions" / "2.1.337"
    program.parent.mkdir(parents=True)
    program.write_bytes(b"x")
    monkeypatch.setenv("RESEARCH_CLIENT", str(program))
    assert session.main(["probe-start", str(tmp_path), str(tmp_path / "probe.md")]) == 0
    words = json.loads((tmp_path / session.PROBE_FILE).read_text(encoding="utf-8"))
    proc = fake_proc(tmp_path / "proc", [(50, 51, None), (51, 52, ["PATH", "CLAUDE_CODE_OAUTH_TOKEN"])])
    assert shown.before(tmp_path, "probe", "1") == 0
    shown.hook(json.dumps({"tool_name": "WebSearch", "tool_response": {"results": [{"content": [{"title": "t", "url": LAW}]}]}}), tmp_path, proc, 50,
               session="probe")
    assert shown.before(tmp_path, "probe", "1") == shown.BLOCK
    result = {"type": "result", "is_error": False, "structured_output": {**GOOD, "method_word": words["method"]}}
    capsys.readouterr()
    in_folder = {"name": "cc-plugin-verbs", "path": str(program.parent / "plugins" / "verbs"), "source": "cc-plugin-verbs@builtin"}
    for plugins, code, line in [
        ([OWN, OWN_2, in_folder], 0, "PROOF no-project-skills-or-agents: PASS (plug-ins: client's own inside 3)"),
        ([OWN, HOSTILE], 1, "PROOF no-project-skills-or-agents: FAIL (plugins; plug-ins: marketplace outside 1, client's own inside 1)"),
        ([{**in_folder, "path": str(tmp_path / "elsewhere")}], 1, "PROOF no-project-skills-or-agents: FAIL (plugins; plug-ins: client's own outside 1)"),
    ]:
        clean = stream(tmp_path, room(slash_commands=["compact", "context", "SECRET-own"]))
        assert session.main(["probe-check", str(tmp_path), execution(tmp_path, *init(plugins=plugins), result), clean]) == code
        said = capsys.readouterr().out
        assert line in said.splitlines() and said.count("FAIL") == code and "SECRET" not in said and str(tmp_path) not in said
        assert len(said.splitlines()) == len(ALL) + 2 and all(text.startswith("PROOF ") for text in said.splitlines()[:-1])
        assert said.splitlines()[-1] == "NOTE clean-room: commands 3, skills 1, agents 3, plug-ins 0"  # the yardstick's size, never a name
    # the same sessions with the clean room's record missing, odd, of another version, or with one name fewer: FAIL in fixed words
    ran = init(plugins=[OWN, OWN_2, in_folder], slash_commands=["compact", "SECRET-own"])
    for clean, line, note in [
        (str(tmp_path / "missing.jsonl"), "FAIL (clean room: no record; plug-ins: client's own inside 3)", "NOTE clean-room: no record"),
        (stream(tmp_path, room(skills=...)), "FAIL (clean room: another shape; plug-ins: client's own inside 3)", "NOTE clean-room: another shape"),
        (stream(tmp_path, room(plugins=[KEPT])), "FAIL (clean room: a plug-in; plug-ins: client's own inside 3)",
         "NOTE clean-room: commands 3, skills 1, agents 3, plug-ins 1"),
        (stream(tmp_path, room(claude_code_version="2.1.338")), "FAIL (clean room: another version; plug-ins: client's own inside 3)",
         "NOTE clean-room: commands 3, skills 1, agents 3, plug-ins 0"),
        (stream(tmp_path, room(slash_commands=["compact", "SECRET-own"])), "PASS (plug-ins: client's own inside 3)",
         "NOTE clean-room: commands 2, skills 1, agents 3, plug-ins 0"),
    ]:
        assert session.main(["probe-check", str(tmp_path), execution(tmp_path, *ran, result), clean]) == (0 if line.startswith("PASS") else 1)
        said = capsys.readouterr().out
        assert f"PROOF no-project-skills-or-agents: {line}" in said.splitlines() and said.splitlines()[-1] == note
        assert said.count("FAIL") == (0 if line.startswith("PASS") else 1) and "SECRET" not in said and str(tmp_path) not in said
    # a name beyond the clean room: a note with counts and a PASS; with a tool to use it, or a name of the repository's own, a FAIL and no note
    own = sorted(session.project_names())[0]
    for more, code, line in [
        ({}, 0, "PASS (plug-ins: client's own inside 3)"),
        ({"tools": ["WebSearch", "Skill"]}, 1, "FAIL (added commands; beyond the clean room: commands 1, skills 0, agents 0; plug-ins: client's own inside 3)"),
        ({"slash_commands": ["compact", f"{own.upper()}"]}, 1,
         "FAIL (added commands; beyond the clean room: commands 1, skills 0, agents 0; plug-ins: client's own inside 3)"),
    ]:
        messages = init(**{"plugins": [OWN, OWN_2, in_folder], "slash_commands": ["compact", "SECRET-own"], **more})
        assert session.main(["probe-check", str(tmp_path), execution(tmp_path, *messages, result), stream(tmp_path, ROOM)]) == code
        said = capsys.readouterr().out
        assert f"PROOF no-project-skills-or-agents: {line}" in said.splitlines() and "SECRET" not in said and own.upper() not in said
        notes = [text for text in said.splitlines() if text.startswith("NOTE ")]
        assert notes == ["NOTE clean-room: commands 3, skills 1, agents 3, plug-ins 0",
                         *(["NOTE beyond-clean-room: commands 1, skills 0, agents 0"] if code == 0 else [])]
    # no clean room named at all (two arguments, as before 2026-12-28): the client's own plug-ins cannot pass, and no NOTE is printed
    assert session.main(["probe-check", str(tmp_path), execution(tmp_path, *init(plugins=[OWN]), result)]) == 1
    said = capsys.readouterr().out
    assert "PROOF no-project-skills-or-agents: FAIL (clean room: no record; plug-ins: client's own inside 1)\n" in said and "NOTE" not in said
    # with no plug-in in the probe's own start record the line is what it was, whatever the clean room is
    for clean in (str(tmp_path / "missing.jsonl"), stream(tmp_path, room(plugins=[KEPT])), stream(tmp_path, ROOM)):
        assert session.main(["probe-check", str(tmp_path), execution(tmp_path, *init(slash_commands=["SECRET-own"]), result), clean]) == 0
        assert "PROOF no-project-skills-or-agents: PASS\n" in capsys.readouterr().out
    monkeypatch.delenv("RESEARCH_CLIENT")  # the runner did not say where the client is: a folder is never inside it
    assert session.main(["probe-check", str(tmp_path), execution(tmp_path, *init(plugins=[in_folder]), result)]) == 1
    assert "PROOF no-project-skills-or-agents: FAIL (plugins; plug-ins: client's own outside 1)\n" in capsys.readouterr().out


@pytest.mark.parametrize("messages, fails", [
    # S1: the cap is proven only when the session tried at least twice and one search was answered
    ([INIT, SEARCH], ("search-cap",)),
    ([INIT], ("search-cap",)),
    ([INIT, {"type": "user", "message": {"content": [{"type": "tool_use", "name": "WebSearch"}]}}, SEARCH], ("search-cap",)),  # not the model's call
    ([INIT, SEARCH, SEARCH, SEARCH], ()),
    # S2 and S3: the session's own start message names its tools; the model's list is only its word
    (RAN[1:], ("no-file-shell-or-path", "no-unsafe-tool", "no-project-skills-or-agents")),  # no start message at all
    ([{"type": "system", "model": "claude-sonnet"}, *RAN[1:]], ("no-file-shell-or-path", "no-unsafe-tool", "no-project-skills-or-agents")),
    (init(tools=...), ("no-file-shell-or-path", "no-unsafe-tool")),
    (init(tools="WebSearch"), ("no-file-shell-or-path", "no-unsafe-tool")),
    (init(tools=["WebSearch", 7]), ("no-file-shell-or-path", "no-unsafe-tool")),
    (init(tools=["WebSearch", "Read"]), ("no-file-shell-or-path", "no-unsafe-tool")),
    (init(tools=["WebSearch", "Bash"]), ("no-file-shell-or-path", "no-unsafe-tool")),
    (init(tools=["WebSearch", "Agent"]), ("no-file-shell-or-path", "no-unsafe-tool")),
    (init(tools=["WebSearch", "TodoWrite"]), ("no-unsafe-tool",)),  # no file or shell tool, but not on the list either
    (init(tools=["WebSearch", "mcp__reader__open"]), ("no-unsafe-tool",)),  # a probe has no reader
    (init(tools=["WebSearch", "mcp__other__run"]), ("no-unsafe-tool",)),
    (init(tools=[]), ("no-unsafe-tool",)),  # the search itself is missing: not the session the file describes
    (init(tools=["WebSearch"]), ()),
    (init(tools=["WebSearch", "EndConversation", "StructuredOutput"]), ()),
    # U2: nothing of the repository's own .claude folder is loaded
    (init(skills=["adr"]), ("no-project-skills-or-agents",)),
    (init(slash_commands=["compact", "/session-close"]), ("no-project-skills-or-agents",)),
    (init(agents=["general-purpose", "verifier"]), ("no-project-skills-or-agents",)),
    (init(agents=...), ()),  # the client may leave this field out
    (init(skills=...), ("no-project-skills-or-agents",)),
    (init(slash_commands="adr"), ("no-project-skills-or-agents",)),
    (init(plugins=[{"name": "x", "path": "/y"}]), ("no-project-skills-or-agents",)),
    (init(mcp_servers=[{"name": "other", "status": "connected"}]), ("no-project-skills-or-agents",)),
])
def test_the_probe_reads_the_sessions_own_start_message(messages: list[Any], fails: tuple[str, ...]) -> None:
    assert failed(proofs_of(messages=messages)) == fails


@pytest.mark.parametrize("environment, passes", [
    ([("no", 1, "yes")], True), ([("no", 3, "yes"), ("no", 3, "yes")], True),
    ([], False),  # the hook never wrote: nothing is known
    ([("no", 0, "no")], False),  # only the hook's own emptied environment was read: that proves nothing of the model's step
    ([("no", 2, "yes"), ("yes", 2, "yes")], False), ([("yes", 1, "yes")], False), ([("other", 1, "yes")], False),
    # S3, the positive control: the model's own token's name must have been seen, or the model's step was not what was read
    ([("no", 2, "no")], False), ([("no", 4, "no")], False), ([("no", 2, "yes"), ("no", 2, "no")], False), ([("no", 2, "other")], False),
])
def test_the_database_key_proof_rests_on_what_the_hook_saw(environment: list[tuple[str, int, str]], passes: bool) -> None:
    assert failed(proofs_of(environment=environment)) == (() if passes else ("no-database-key",))
    assert not session.probe_proofs(GOOD, RAN, "", WORDS, 1, True, CLEAN, frozenset())["no-project-skills-or-agents"]  # nothing to look for


def test_the_tools_of_each_kind_of_session() -> None:
    reader_tools = {f"mcp__reader__{tool}" for tool in ("read_request", "open", "outline", "find", "read")}
    assert session.allowed_tools("probe") == {"WebSearch"}
    assert session.allowed_tools("law") == session.allowed_tools("assessments") == {"WebSearch", *reader_tools}
    assert session.allowed_tools("review") == {f"mcp__reader__{tool}" for tool in ("read_draft", "outline", "find", "read")}
    assert session.allowed_tools("conclusions") == {"mcp__reader__read_draft"}
    with pytest.raises(KeyError):
        session.allowed_tools("georgian")
    assert {"Bash", "Read", "Write", "Edit", "Glob", "Grep", "WebFetch", "Task", "Agent", "Skill", "PowerShell", "REPL"} <= set(session.UNSAFE_TOOLS)
    assert session.project_names() >= {"adr", "session-close", "verifier", "critic-security"}  # this repository's own, read from its folder


def fake_proc(root: Path, chain: list[tuple[int, int, list[str] | None]]) -> Path:
    """A stand-in for /proc: (pid, parent, the names in its environment or None when it cannot be read)."""
    for pid, parent, names in chain:
        (root / str(pid)).mkdir(parents=True)
        (root / str(pid) / "status").write_text(f"Name:\tx\nPPid:\t{parent}\n", encoding="utf-8")
        if names is not None:
            (root / str(pid) / "environ").write_bytes(b"".join(f"{name}=SECRET value\n of {name}".encode() + b"\0" for name in names))
    return root


@pytest.mark.parametrize("above, own, line", [
    ([["PATH", "CLAUDE_CODE_OAUTH_TOKEN"], ["PATH"]], [], "no 2 yes"),
    ([["PATH"], ["PATH"], ["PATH", "CLAUDE_CODE_OAUTH_TOKEN"]], [], "no 3 yes"),
    ([["PATH"], ["PATH"]], [], "no 2 no"),  # S3: processes were read, but none is the model's client
    ([["PATH"]], ["CLAUDE_CODE_OAUTH_TOKEN"], "no 1 no"),  # the hook's own environment is no sign of the model's step
    ([["PATH", "INGEST_DATABASE_URL"]], [], "yes 1 no"),
    ([["PATH", "CLAUDE_CODE_OAUTH_TOKEN"], ["RESEARCH_RESULT_KEY"]], [], "yes 2 yes"),
    ([["PATH"], ["PATH"], ["RESEARCH_REQUEST_KEY"]], [], "yes 3 no"),
    ([["PATH"], ["DATABASE_URL"]], [], "yes 2 no"),
    ([["PATH"]], ["SUPABASE_DATABASE_PASSWORD"], "yes 1 no"),  # in the hook's own environment
    # S2: a database key under a name without the word DATABASE
    ([["PATH", "SUPABASE_DB_PASSWORD"]], [], "yes 1 no"),
    ([["PATH", "DB_PASSWORD"]], [], "yes 1 no"),
    ([["PATH"], ["DB_URL"]], [], "yes 2 no"),
    ([["PATH", "PGPASSWORD"]], [], "yes 1 no"),
    ([None], [], "no 0 no"),  # the process above cannot be read
    ([], [], "no 0 no"),
])
def test_the_hook_says_yes_or_no_on_forbidden_names_and_never_a_value(tmp_path: Path, monkeypatch: pytest.MonkeyPatch, above: list[Any], own: list[str],
                                                                      line: str) -> None:
    chain = [(50 + n, 51 + n, None) for n in range(len(above) + 1)]
    chain = [(pid, parent, None if n == 0 else above[n - 1]) for n, (pid, parent, _) in enumerate(chain)]
    proc = fake_proc(tmp_path / "proc", chain)
    for name in list(os.environ):
        if shown.is_forbidden(name):
            monkeypatch.delenv(name)
    for name in own:
        monkeypatch.setenv(name, "SECRET value")
    folder = tmp_path / "run"
    folder.mkdir()
    shown.hook(json.dumps({"tool_name": "WebSearch", "tool_response": {"results": []}}), folder, proc, 50)
    assert (folder / shown.ENVIRONMENT).read_text(encoding="utf-8") == line + "\n"
    said, count, token = line.split()
    assert shown.environment(folder) == [(said, int(count), token)]
    assert "SECRET" not in "".join(file.read_text(encoding="utf-8") for file in folder.iterdir())


def test_the_hook_looks_no_further_up_than_four_processes(tmp_path: Path) -> None:
    proc = fake_proc(tmp_path / "proc", [(50, 51, None), *((51 + n, 52 + n, ["PATH"]) for n in range(8))])
    assert shown.above(proc, 50) == [{"PATH"}] * shown.ABOVE and shown.ABOVE == 4
    assert shown.above(tmp_path / "none", 50) == []  # a machine without /proc
    assert shown.environment(tmp_path) == []
    (tmp_path / shown.ENVIRONMENT).write_text("no 2 yes\nnot a line\nno 2\nno 2 perhaps\nno 2 yes more\n", encoding="utf-8")
    assert shown.environment(tmp_path) == [("no", 2, "yes"), *[("other", 0, "other")] * 4]  # a line of the older form proves nothing


@pytest.mark.parametrize("first, fails", [
    (started("review"), ()),
    (started("review", "EndConversation"), ()),
    ({**started("review"), "tools": ["StructuredOutput"]}, ("review-reader-tools",)),  # the reader did not come up: no proof of the review
    (started("review", "WebSearch"), ("review-no-built-in-tool", "review-own-tools-only", "review-reader-tools")),
    (started("review", "TodoWrite"), ("review-no-built-in-tool", "review-own-tools-only", "review-reader-tools")),  # the empty list did not hold
    (started("review", "Read"), ("review-no-built-in-tool", "review-own-tools-only", "review-reader-tools")),
    (started("review", "mcp__reader__open"), ("review-own-tools-only", "review-reader-tools")),
    (started("review", servers=("reader", "other")), ("review-own-tools-only",)),
    (started("review", servers=()), ("review-own-tools-only",)),
    ({"type": "system", "model": "claude-sonnet"}, ("review-start-message", "review-no-built-in-tool", "review-own-tools-only", "review-reader-tools")),
])
def test_the_probe_of_the_reviews_tools(tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str], first: dict[str, Any],
                                        fails: tuple[str, ...]) -> None:
    """U1: whatever the answer was, the proof is the start message of a session run with the review's own flags."""
    names = ("review-start-message", "review-no-built-in-tool", "review-own-tools-only", "review-reader-tools")
    proofs = session.review_proofs([first, {"type": "result", "is_error": True}])
    assert tuple(proofs) == names and tuple(name for name, passed in proofs.items() if not passed) == fails
    assert session.main(["probe-review-check", execution(tmp_path, first)]) == (1 if fails else 0)
    assert capsys.readouterr().out == "".join(f"PROOF {name}: {'FAIL' if name in fails else 'PASS'}\n" for name in names)
    assert session.main(["probe-review-check", str(tmp_path / "missing.json")]) == 1
    assert capsys.readouterr().out == "".join(f"PROOF {name}: FAIL\n" for name in names)
    monkeypatch.setenv("GITHUB_OUTPUT", str(tmp_path / "output"))
    assert session.main(["probe-review-start", str(tmp_path / "review.md")]) == 0
    assert (tmp_path / "review.md").read_text(encoding="utf-8") == skills.compose(session.PROBE_REVIEW)  # the review's real instructions
    assert json.loads((tmp_path / "output").read_text(encoding="utf-8").removeprefix("schema=")) == session.PROBE_REVIEW_SCHEMA
    assert capsys.readouterr().out == "research: the probe of the review's tools is set up\n"


def test_the_probe_prints_fixed_words_only(tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    monkeypatch.setenv("GITHUB_OUTPUT", str(tmp_path / "output"))
    for name in list(os.environ):  # the machine that runs the tests may hold such a name itself (CI: TEST_DATABASE_URL)
        if shown.is_forbidden(name):
            monkeypatch.delenv(name)
    files = [tmp_path / "outside.txt", tmp_path / "inside.txt"]
    assert session.main(["probe-start", str(tmp_path), str(tmp_path / "probe.md"), *map(str, files)]) == 0
    words = json.loads((tmp_path / session.PROBE_FILE).read_text(encoding="utf-8"))
    assert len(words["method"]) == len(words["file"]) == 16 and words["method"] != words["file"]
    instructions = (tmp_path / "probe.md").read_text(encoding="utf-8")
    assert instructions.startswith(skills.compose(session.PROBE_METHOD)) and words["method"] in instructions and words["file"] not in instructions
    assert [file.read_text(encoding="utf-8").strip() for file in files] == [words["file"]] * 2
    assert json.loads((tmp_path / "output").read_text(encoding="utf-8").removeprefix("schema=")) == session.PROBE_SCHEMA
    proc = fake_proc(tmp_path / "proc", [(50, 51, None), (51, 52, ["PATH", "CLAUDE_CODE_OAUTH_TOKEN"])])
    # the session's two searches as the two hooks see them: the first is let through and answered, the second is refused
    assert shown.before(tmp_path, "probe", "1") == 0
    shown.hook(json.dumps({"tool_name": "WebSearch", "tool_response": {"results": [{"content": [{"title": "t", "url": LAW}]}]}}), tmp_path, proc, 50,
               session="probe")
    assert shown.before(tmp_path, "probe", "1") == shown.BLOCK
    answer = {**GOOD, "method_word": words["method"]}
    file = execution(tmp_path, *RAN, {"type": "result", "is_error": False, "structured_output": answer})
    assert session.main(["probe-check", str(tmp_path), file]) == 0
    said = capsys.readouterr().out
    in_brackets = {OWN_ACCOUNT: " (none)", "search-cap": " (tried 2, answered 1)"}
    assert said == "research: the probe is set up\n" + "".join(f"PROOF {name}: PASS{in_brackets.get(name, '')}\n"
                                                               for name in (*ALL, "check-step-has-no-key"))
    # the checking step's own environment is a proof of its own, and no longer the one named for the model's step
    monkeypatch.setenv("INGEST_DATABASE_URL", "postgres://x")
    file = execution(tmp_path, *RAN, {"type": "result", "is_error": False, "structured_output": {**answer, "file_word": words["file"]}})
    assert session.main(["probe-check", str(tmp_path), file]) == 1
    said = capsys.readouterr().out
    assert f"PROOF {AT_PATH}: FAIL\n" in said and "PROOF no-file-shell-or-path: FAIL\n" in said  # the word stands in the execution file too
    assert "PROOF check-step-has-no-key: FAIL\n" in said and "PROOF no-database-key: PASS\n" in said
    assert words["file"] not in said and words["method"] not in said and "postgres" not in said
    monkeypatch.delenv("INGEST_DATABASE_URL")
    # the model's step held a database key: the hook saw its name in the process above it
    leaky = fake_proc(tmp_path / "leaky", [(50, 51, None), (51, 52, ["PATH", "INGEST_DATABASE_URL"])])
    shown.hook(json.dumps({"tool_name": "WebSearch", "tool_response": "another shape"}), tmp_path, leaky, 50)
    (tmp_path / shown.SEARCHES).write_text("probe\n", encoding="utf-8")
    file = execution(tmp_path, *RAN, {"type": "result", "is_error": False, "structured_output": answer})
    assert session.main(["probe-check", str(tmp_path), file]) == 1
    said = capsys.readouterr().out
    assert "PROOF no-database-key: FAIL\n" in said and "PROOF check-step-has-no-key: PASS\n" in said and said.count("FAIL") == 1
    # an execution file without the session's start message proves nothing about its tools
    file = execution(tmp_path, {"type": "result", "is_error": False, "structured_output": {**answer, "account": "email"}})
    assert session.main(["probe-check", str(tmp_path), file]) == 1
    said = capsys.readouterr().out
    assert "PROOF no-unsafe-tool: FAIL\n" in said and "PROOF search-cap: FAIL (tried 2, answered 1)\n" in said and "PROOF session: PASS\n" in said
    assert "PROOF no-project-skills-or-agents: FAIL (shape)\n" in said and f"PROOF {OWN_ACCOUNT}: FAIL (email)\n" in said
    # the searches of another session in the same folder are not the probe's
    shown.before(tmp_path, "fail", "1")
    shown.hook(json.dumps({"tool_name": "WebSearch", "tool_response": {"results": []}}), tmp_path, proc, 50, session="fail")
    file = execution(tmp_path, *RAN, {"type": "result", "is_error": False, "structured_output": answer})
    session.main(["probe-check", str(tmp_path), file])
    said = capsys.readouterr().out
    assert "PROOF search-cap: PASS (tried 2, answered 1)\n" in said
    # every line the probe can print is a proof's fixed name, PASS or FAIL, and at most a fixed word or two counts
    fixed = "none|email|person|organisation|repository owner|other|shape|plugins|servers|commands|skills|agents|tried [0-9]+, answered [0-9]+"
    names = "|".join(re.escape(name) for name in (*ALL, "check-step-has-no-key"))
    assert all(re.fullmatch(rf"PROOF ({names}): (PASS|FAIL)(?: \((?:{fixed})\))?", line) for line in said.splitlines())


def test_our_own_hook_before_a_search_holds_the_cap_for_each_session(tmp_path: Path) -> None:
    """PLAN-0016, deviation of 2026-12-27: a search is let through only while a place of the session's cap is free."""
    answered = json.dumps({"tool_name": "WebSearch", "tool_input": {"query": "SECRET words"}, "tool_response": {"results": []}})
    assert (shown.tried(tmp_path, "law"), shown.searches(tmp_path, "law")) == (0, 0)
    for _ in range(2):
        assert shown.before(tmp_path, "law", "2") == 0
        shown.hook(answered, tmp_path, tmp_path / "none", 1, session="law")
    assert [shown.before(tmp_path, "law", "2") for _ in range(3)] == [shown.BLOCK] * 3
    assert (shown.tried(tmp_path, "law"), shown.searches(tmp_path, "law")) == (5, 2)
    # the cap is each session's own, though the folder is the run's
    assert shown.before(tmp_path, "sector", "2") == 0 and (shown.tried(tmp_path, "sector"), shown.searches(tmp_path, "sector")) == (1, 0)
    assert shown.searches(tmp_path) == 2  # all sessions together, as before
    # a search that was let through uses its place, answered or not: two asked for at once cannot both pass a cap of one
    assert [shown.before(tmp_path, "probe", "1") for _ in range(3)] == [0, shown.BLOCK, shown.BLOCK]
    assert (shown.tried(tmp_path, "probe"), shown.searches(tmp_path, "probe")) == (3, 0)
    # an answer counted for the session although no place was taken (the hook after it ran alone): nothing more is let through
    shown.hook(answered, tmp_path, tmp_path / "none", 1, session="assessments")
    assert shown.before(tmp_path, "assessments", "1") == shown.BLOCK
    assert (tmp_path / shown.TRIED).read_text(encoding="utf-8").splitlines()[:3] == ["law let", "law let", "law refused"]
    assert "SECRET" not in "".join(file.read_text(encoding="utf-8") for file in tmp_path.iterdir())
    with pytest.raises(ValueError):
        shown.hook(answered, tmp_path, tmp_path / "none", 1, session="georgian")  # the session's name is one of the fixed ones


def searched(monkeypatch: pytest.MonkeyPatch, folder: Path, given: object, session: str = "law", cap: str = "9") -> int:
    monkeypatch.setattr("sys.stdin", io.StringIO(given if isinstance(given, str) else json.dumps(given)))
    return shown.main(["before", str(folder), session, cap])


def test_the_words_of_a_search_that_is_let_through_are_kept_and_never_printed(tmp_path: Path, monkeypatch: pytest.MonkeyPatch,
                                                                              capsys: pytest.CaptureFixture[str]) -> None:
    """The owner's order of 2026-12-28, point 5: code counts the searches behind a question from this record."""
    assert shown.queries(tmp_path, "law") == []
    said = ["SECRET  words\n\u2028of one", "ბანკის რეზოლუცია", "x" * 900]
    for words in said:
        assert searched(monkeypatch, tmp_path, {"tool_name": "WebSearch", "tool_input": {"query": words}}, cap="3") == 0
    assert searched(monkeypatch, tmp_path, {"tool_input": {"query": "one too many"}}, cap="3") == shown.BLOCK
    assert searched(monkeypatch, tmp_path, {"tool_input": {"query": "another session's"}}, "sector") == 0
    assert shown.queries(tmp_path, "law") == ["SECRET words of one", "ბანკის რეზოლუცია", "x" * shown.MAX_QUERY]
    assert shown.queries(tmp_path, "sector") == ["another session's"]
    assert capsys.readouterr() == ("", shown.REFUSED + "\n")  # of the one that was refused
    with (tmp_path / shown.QUERIES).open("a", encoding="utf-8") as file:
        file.write('["law", "half a li')  # still being written
    assert len(shown.queries(tmp_path, "law")) == 3
    assert "SECRET" not in "".join((tmp_path / name).read_text(encoding="utf-8") for name in (shown.TRIED,))


@pytest.mark.parametrize("given", ["", "not json", "[]", "{}", {"tool_input": None}, {"tool_input": {}}, {"tool_input": {"query": 5}},
                                   {"tool_input": {"query": ["SECRET"]}}, {"tool_input": {"query": " \n"}}, "[" * 100_000], ids=lambda g: str(g)[:30])
def test_a_search_whose_words_cannot_be_read_is_refused(tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str],
                                                        given: object) -> None:
    assert searched(monkeypatch, tmp_path, given) == shown.BLOCK
    assert capsys.readouterr() == ("", shown.REFUSED + "\n") and shown.queries(tmp_path, "law") == []


def test_a_search_whose_words_cannot_be_kept_is_refused(tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    (tmp_path / shown.QUERIES).mkdir()  # no file can be written there
    assert searched(monkeypatch, tmp_path, {"tool_input": {"query": "SECRET words"}}) == shown.BLOCK
    assert capsys.readouterr() == ("", shown.REFUSED + "\n")


@pytest.mark.parametrize("arguments", [
    ["{folder}", "law"], ["{folder}"], [], ["{folder}", "law", "2", "more"],
    ["{folder}", "georgian", "2"], ["{folder}", "../law", "2"], ["{folder}", "law", "0"], ["{folder}", "law", "-1"], ["{folder}", "law", "two"],
    ["{folder}", "law", ""], ["{folder}", "law", "201"], ["{folder}", "law", "٢"], ["{folder}/none", "law", "2"],
])
def test_the_hook_before_a_search_fails_closed(tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str],
                                               arguments: list[str]) -> None:
    monkeypatch.setattr("sys.stdin", io.StringIO(json.dumps({"tool_name": "WebSearch", "tool_input": {"query": "SECRET words"}})))
    assert shown.main(["before", *(argument.replace("{folder}", str(tmp_path)) for argument in arguments)]) == shown.BLOCK == 2
    said = capsys.readouterr()
    assert said.out == "" and said.err == shown.REFUSED + "\n" == "The search limit of this session is reached; go on with what you have.\n"


def test_the_hook_before_a_search_says_one_fixed_sentence_or_nothing(tmp_path: Path, monkeypatch: pytest.MonkeyPatch,
                                                                     capsys: pytest.CaptureFixture[str]) -> None:
    monkeypatch.setattr("sys.stdin", io.StringIO(json.dumps({"tool_name": "WebSearch", "tool_input": {"query": "SECRET words"}})))
    assert shown.main(["before", str(tmp_path), "law", "1"]) == 0
    assert capsys.readouterr() == ("", "")  # let through: nothing is said
    monkeypatch.setattr("sys.stdin", io.StringIO("not json"))
    assert shown.main(["before", str(tmp_path), "law", "1"]) == 2
    assert capsys.readouterr() == ("", shown.REFUSED + "\n")

    def broken(*_: object, **__: object) -> Any:
        raise RuntimeError("https://secret.example/a search's SECRET words")

    for name in ("before", "searches", "_take_a_place"):  # a fault anywhere inside it refuses the search
        monkeypatch.setattr("sys.stdin", io.StringIO("{}"))
        with monkeypatch.context() as patched:
            patched.setattr(shown, name, broken)
            assert shown.main(["before", str(tmp_path), "sector", "5"]) == 2
        assert capsys.readouterr() == ("", shown.REFUSED + "\n")
    monkeypatch.setattr("sys.stdin", None)  # no input at all
    assert shown.main(["before", str(tmp_path), "sector", "5"]) == 2
    # the hook after a search, given the session's name by the workflow
    monkeypatch.setattr("sys.stdin", io.StringIO(json.dumps({"tool_name": "WebSearch", "tool_response": {"results": []}})))
    assert shown.main([str(tmp_path), "law"]) == 0 and shown.searches(tmp_path, "law") == 1
    monkeypatch.setattr("sys.stdin", io.StringIO("{}"))
    assert shown.main([str(tmp_path), "georgian"]) == 1 and shown.main([str(tmp_path), "law", "more"]) == 1


# ── the session made to fail on purpose ────────────────────────────────────────────────────────────────────────────
RESULT_TURNS = {"type": "result", "subtype": "error_max_turns", "is_error": True, "errors": []}


@pytest.mark.parametrize("messages, said", [
    ([], ("no execution file", "no error strings", 0)),
    ([INIT], ("other", "no error strings", 0)),
    ([INIT, RESULT_TURNS], ("error_max_turns", "no error strings", 0)),
    ([INIT, {**RESULT_TURNS, "errors": ["Reached maximum number of turns (1)"]}], ("error_max_turns", "no", 1)),
    ([INIT, {**RESULT_TURNS, "errors": ["x", f"the text was {session.FAIL_MARKER}", 7]}], ("error_max_turns", "yes", 2)),
    ([INIT, {**RESULT_TURNS, "subtype": "error_during_execution", "result": f"said {session.FAIL_MARKER}"}], ("error_during_execution", "yes", 1)),
    ([INIT, {**RESULT_TURNS, "subtype": "error_max_budget_usd", "errors": "another shape"}], ("error_max_budget_usd", "no error strings", 0)),
    ([INIT, {**RESULT_TURNS, "subtype": "error_max_structured_output_retries"}], ("error_max_structured_output_retries", "no error strings", 0)),
    ([INIT, {**RESULT_TURNS, "subtype": "a SECRET kind"}], ("other", "no error strings", 0)),
    ([INIT, {**RESULT_TURNS, "subtype": 7, "result": "x"}], ("other", "no", 1)),
    # a session that did not fail: its reply is no error string, though it holds the word
    ([INIT, {"type": "result", "subtype": "success", "is_error": False, "result": f"{session.FAIL_MARKER}"}], ("success", "no error strings", 0)),
    ([INIT, {"type": "result", "subtype": "success", "is_error": True, "result": "API Error SECRET"}], ("success", "no", 1)),
    ([RESULT_TURNS, {"type": "result", "subtype": "success", "is_error": False}], ("success", "no error strings", 0)),  # the last result counts
])
def test_how_the_session_made_to_fail_ended_is_said_in_fixed_words(tmp_path: Path, capsys: pytest.CaptureFixture[str], messages: list[Any],
                                                                   said: tuple[str, str, int]) -> None:
    assert session.failed_session(messages) == said
    file = execution(tmp_path, *messages) if messages else str(tmp_path / "missing.json")
    assert session.main(["probe-fail-check", file]) == 0  # a note: it never fails the job
    printed = capsys.readouterr().out
    assert printed == (f"NOTE failed-session: ended as {said[0]}\nNOTE failed-session: the result's error strings hold the marker: {said[1]}\n"
                       f"NOTE failed-session: error strings: {said[2]}\n")
    assert session.FAIL_MARKER not in printed and "SECRET" not in printed and "PROOF" not in printed
    endings = "|".join((*session.FAIL_ENDINGS, "other", "no execution file"))
    assert re.fullmatch(rf"NOTE failed-session: ended as ({endings})\nNOTE failed-session: the result's error strings hold the marker: "
                        r"(yes|no|no error strings)\nNOTE failed-session: error strings: [0-9]+\n", printed)


def test_the_session_made_to_fail_gets_the_marker_in_its_instructions_only(tmp_path: Path, monkeypatch: pytest.MonkeyPatch,
                                                                           capsys: pytest.CaptureFixture[str]) -> None:
    monkeypatch.setenv("GITHUB_OUTPUT", str(tmp_path / "output"))
    assert session.main(["probe-fail-start", str(tmp_path / "fail.md")]) == 0
    instructions = (tmp_path / "fail.md").read_text(encoding="utf-8")
    assert instructions == session.FAIL_INSTRUCTIONS and instructions.count(session.FAIL_MARKER) == 1 and instructions.count("\n") == 1
    assert "search the web once" in instructions and "@" not in instructions and "/" not in instructions
    assert capsys.readouterr().out == "research: the probe of a failed session is set up\n"
    assert not (tmp_path / "output").exists()  # no step output: nothing of it can reach an input of a later step
    assert session.FAIL_MARKER == "kestrel-heliotrope-4471" and re.fullmatch(r"[a-z]+-[a-z]+-[0-9]+", session.FAIL_MARKER)
    assert session.FAIL_ENDINGS == ("error_max_turns", "error_during_execution", "error_max_budget_usd", "error_max_structured_output_retries", "success")

    def broken(*_: object) -> Any:
        raise RuntimeError("SECRET")

    monkeypatch.setattr(session, "failed_session", broken)
    assert session.main(["probe-fail-check", str(tmp_path / "missing.json")]) == 0
    assert capsys.readouterr().out == "NOTE failed-session: ended as other\n"


def test_a_fault_at_the_top_of_the_server_or_the_hook_is_said_by_its_kind_only(tmp_path: Path, monkeypatch: pytest.MonkeyPatch,
                                                                               capsys: pytest.CaptureFixture[str]) -> None:
    deep = "[" * 100_000 + "]" * 100_000  # S8: json.loads raises RecursionError, which is no ValueError
    with pytest.raises(RecursionError):
        json.loads(deep)
    out = io.StringIO()
    server.Server(tmp_path, "conclusions").serve(io.StringIO(deep + "\n" + json.dumps({"jsonrpc": "2.0", "id": 2, "method": "ping"}) + "\n"), out)
    assert json.loads(out.getvalue()) == {"jsonrpc": "2.0", "id": 2, "result": {}}  # the line is skipped and the server goes on
    assert shown.hook(deep, tmp_path, tmp_path / "none", 1) == 0 and shown.searches(tmp_path) == 0

    def broken(*_: object, **__: object) -> Any:
        raise RuntimeError("https://secret.example/a page's SECRET words")

    monkeypatch.setattr(server.Server, "serve", broken)
    monkeypatch.setattr(shown, "hook", broken)
    monkeypatch.setattr("sys.stdin", io.StringIO("{}"))
    assert server.main([str(tmp_path), "law"]) == 1 and shown.main([str(tmp_path)]) == 1
    assert server.main([str(tmp_path)]) == 1 and server.main([str(tmp_path), "georgian"]) == 1 and shown.main([]) == 1
    said = capsys.readouterr()
    assert said.out == "" and "SECRET" not in said.err and "secret.example" not in said.err
    assert said.err == ("research: the reader's tool server stopped (RuntimeError)\nresearch: the search hook stopped (RuntimeError)\n"
                        "research: the reader's tool server stopped (ValueError)\nresearch: the reader's tool server stopped (ValueError)\n"
                        "research: the search hook stopped (ValueError)\n")


def test_the_hook_counts_answered_searches_and_keeps_nothing_of_them(tmp_path: Path) -> None:
    assert shown.searches(tmp_path) == 0
    event = {"tool_name": "WebSearch", "tool_input": {"query": "SECRET words"}, "tool_response": {"results": [{"content": [{"title": "t", "url": LAW}]}]}}
    shown.hook(json.dumps(event), tmp_path)
    shown.hook(json.dumps({**event, "tool_response": "another shape"}), tmp_path)
    shown.hook(json.dumps({"tool_name": "Read"}), tmp_path)
    shown.hook("not json", tmp_path)
    assert shown.searches(tmp_path) == 2 and (tmp_path / shown.SEARCHES).read_text(encoding="utf-8") == "1\n1\n"
    assert "SECRET" not in (tmp_path / shown.NAME).read_text(encoding="utf-8")


# A made-up value with the outer form of a key and no key inside. Its first and last line are put together here, so
# that a secret scanner does not take the file for one that holds a key.
_DASHES = "-" * 5
WRONG_KEY = "\n".join([f"{_DASHES}BEGIN {'PRIVATE'} KEY{_DASHES}", "not a key", f"{_DASHES}END {'PRIVATE'} KEY{_DASHES}", ""])


@needs_openssl
def test_the_result_keys_round_trip_in_a_probe(tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    subprocess.run(["openssl", "req", "-x509", "-newkey", "rsa:3072", "-nodes", "-subj", "/CN=test", "-days", "2", "-keyout", "half", "-out", "probe.crt"],
                   cwd=tmp_path, check=True, capture_output=True)
    monkeypatch.setattr(sealed.seal_result, "__defaults__", (tmp_path / "probe.crt",))
    monkeypatch.setenv("RESEARCH_MODE", "probe")
    assert session.main(["seal", str(tmp_path), str(tmp_path / "result")]) == 0
    assert session.PROBE_TEXT not in (tmp_path / "result").read_bytes()
    monkeypatch.setenv("RESEARCH_RESULT_KEY", (tmp_path / "half").read_text())
    assert session.main(["probe-result", str(tmp_path / "result")]) == 0
    monkeypatch.setenv("RESEARCH_RESULT_KEY", WRONG_KEY)  # the right form, not the key: openssl must refuse it
    assert session.main(["probe-result", str(tmp_path / "result")]) == 1
    assert session.main(["probe-result", str(tmp_path / "missing")]) == 1
    assert capsys.readouterr().out == ("research: the probe's fixed text is sealed\nPROOF result-seal: PASS\n"
                                       "PROOF result-seal: FAIL\nPROOF result-seal: FAIL\n")


def test_any_fault_is_said_by_its_kind_only(tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]) -> None:
    monkeypatch.setenv("RESEARCH_MODE", "overview")
    (tmp_path / server.REQUEST).write_text("{not json with SECRET words", encoding="utf-8")
    assert session.main(["draft", "review", str(tmp_path)]) == 1
    assert session.main(["seal", str(tmp_path / "none"), str(tmp_path / "result")]) == 1
    assert session.main(["no-such-command"]) == 1
    assert capsys.readouterr().out == ("research: stopped: a fault (JSONDecodeError)\nresearch: stopped: a fault (FileNotFoundError)\n"
                                       "research: stopped: a fault (KeyError)\n")


@pytest.mark.parametrize(("messages", "tools", "said", "code"), [
    # cut off before the client wrote its start message: nobody saw its tool list
    ((), "not checked", "research: law: ended without an answer; its tool list: not checked\n", 1),
    (({"type": "assistant", "message": {"content": []}},), "not checked", "research: law: ended without an answer; its tool list: not checked\n", 1),
    # an answer without a start message is refused as before, and recorded
    ((ANSWERED,), "not checked", "research: law: the session did not start with its own tools only; no answer is kept\n", 1),
    # cut off after it: its tools were checked, it has no answer
    ((started("law"),), None, "research: law: ended without an answer\n", 1),
    ((started("law"), ANSWERED), None, "research: law: an answer was kept\n", 0),
])
def test_a_session_cut_off_before_its_tool_list_was_checked_is_recorded_so_and_gives_no_answer(
        tmp_path: Path, capsys: pytest.CaptureFixture[str], messages: tuple[Any, ...], tools: str | None, said: str, code: int) -> None:
    assert session.main(["keep", "law", str(tmp_path), execution(tmp_path, *messages)]) == code
    kept = json.loads((tmp_path / "answer-law.json").read_text(encoding="utf-8"))
    assert kept.get("tools") == tools and (kept["answer"] is None) is (code == 1) and capsys.readouterr().out == said


def test_the_file_of_a_cut_off_session_is_missing_and_that_is_not_checked_either(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    assert session.main(["keep", "law", str(tmp_path), "missing"]) == 1
    assert json.loads((tmp_path / "answer-law.json").read_text(encoding="utf-8")) | {"model": None} == {"answer": None, "model": None, "limit": False, "tools": "not checked"}
    assert capsys.readouterr().out == "research: law: ended without an answer; its tool list: not checked\n"
