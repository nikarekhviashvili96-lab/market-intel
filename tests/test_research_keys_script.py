"""scripts/make_research_keys.sh never lets a key leave the pipe from openssl to `gh secret set` (ADR-0118 section 2).

The owner's yes of 2026-12-26 covers exactly two secrets, machine-made, "never printed, never on a command line, never
in a log, a chat or a file that stays". The script cannot be run in a test (it would replace the real keys), so these
checks read its text. The three statements that touch a key are compared whole, character for character, up to their
failure message: any edit to them - another target, a second destination, a missing stop - fails here and has to be
reviewed again (critic-security, 2026-12-26: S2, S3).
"""
from __future__ import annotations

import hashlib
import re
from pathlib import Path

REVIEWED = "bcac35d1d67f3409a71b4260da1a3031d3fddcf4c14bc60213a4eadd200843ab"
SCRIPT =(Path(__file__).resolve().parents[1] / "scripts" / "make_research_keys.sh").read_text(encoding="utf-8")
CODE = "\n".join(line for line in SCRIPT.splitlines() if not line.lstrip().startswith("#"))
STATEMENTS = [line.strip() for line in CODE.splitlines() if line.strip()]

TARGET = ' --app actions --repo "$REPO" >/dev/null || { echo "'
REQUEST = "openssl rand -base64 48 2>/dev/null | gh secret set RESEARCH_REQUEST_KEY" + TARGET
RESULT = ("MSYS2_ARG_CONV_EXCL='*' openssl req -x509 -newkey rsa:3072 -noenc -keyout - -out \"$CERT.new\" -days 3650"
          ' -subj "/CN=market-intel research result" 2>/dev/null | gh secret set RESEARCH_RESULT_KEY' + TARGET)
CHECK = ('openssl x509 -in "$CERT.new" -noout -pubkey 2>/dev/null | openssl pkey -pubin -noout -text 2>/dev/null'
         ' | grep "Public-Key: (3072 bit)" >/dev/null || { echo "')
STOP = re.compile(r'^make_research_keys: FAILED at [^"$`\\]*" >&2; exit 1; \}$')  # fixed words, then the script stops


def test_the_script_is_the_one_that_was_reviewed() -> None:
    """The tests below explain single rules; this one pins everything. critic-security read exactly this code on
    2026-12-26 (two rounds). Any change to a line that is not a comment - a new line, a switched-off pipefail, another
    file read in, a loop around the key steps - changes the fingerprint: have the script reviewed again, then set the
    new value here in the same commit."""
    assert hashlib.sha256(CODE.encode("utf-8")).hexdigest() == REVIEWED


def the_one(start: str) -> str:
    found = [s for s in STATEMENTS if s.startswith(start)]
    assert len(found) == 1, start
    return found[0]


def test_the_three_statements_that_touch_a_key_are_exactly_these() -> None:
    for start in (REQUEST, RESULT, CHECK):
        statement = the_one(start)
        assert STOP.match(statement[len(start):]), statement[len(start):]
    # no continuation lines anywhere: a statement is one line, so the comparison above sees all of it
    assert "\\\n" not in CODE


def test_it_sets_exactly_the_two_secrets_for_this_repository() -> None:
    assert re.findall(r'^REPO="([^"]*)"$', CODE, flags=re.M) == ["github.com/nikarekhviashvili96-lab/market-intel"]
    assert CODE.count("REPO=") == 1 and CODE.count("CERT=") == 1
    # gh is used four times: found, signed in, and the two statements above; the last line only names a command
    with_gh = [s for s in STATEMENTS if re.search(r"\bgh\b", s)]
    assert len(with_gh) == 5
    assert with_gh[0].startswith("command -v gh >/dev/null || {")
    assert with_gh[1].startswith("gh auth status >/dev/null 2>&1 || {")
    assert with_gh[2].startswith(REQUEST) and with_gh[3].startswith(RESULT)
    assert with_gh[4].startswith('echo "done: both secrets are stored for $REPO;')
    assert len(re.findall(r"\bsecret\b", CODE)) == 3  # the two sets and the hint in the last line
    # nothing in the environment may point gh at another host or repository, or make it print its requests
    assert "unset GH_DEBUG DEBUG GH_HOST GH_REPO" in STATEMENTS[:3]


def test_a_key_is_made_nowhere_else_and_reaches_no_variable_file_or_screen() -> None:
    assert len(re.findall(r"openssl (rand|req|genpkey|genrsa|ecparam|dsaparam)\b", CODE)) == 2
    assert CODE.count("openssl") == 6  # found (and its message), rand, req, and the two that read the certificate
    # only fixed values and the place of the repository are ever put into a variable
    assert re.findall(r"^\s*([A-Za-z_]+)=", CODE, flags=re.M) == ["REPO", "CERT", "root"]
    assert re.findall(r"\$\(([^)]*)\)", CODE) == ["git rev-parse --show-toplevel"]
    for forbidden in ("`", "<(", "<<", "export", "eval", "declare", "mapfile", "tee", "--body", "--no-store", "source "):
        assert forbidden not in CODE, forbidden
    assert not re.search(r"(^|[;&|{(]\s*)(read|cat|printf)\b", CODE, flags=re.M)
    # the only redirections: to nowhere, and a message to the error stream
    assert set(re.findall(r"\d?>+\s*(\S+)", CODE)) <= {"/dev/null", "&1", "&2;"}
    # the only file openssl writes is the public certificate; the private key's destination is standard output
    assert re.findall(r"-out (\S+)", CODE) == ['"$CERT.new"'] and re.findall(r"-keyout (\S+)", CODE) == ["-"]
    # what the script itself prints is fixed text with, at most, the two public names
    for line in re.findall(r"echo (.*)", CODE):
        assert "$(" not in line and not re.search(r"\$(?!REPO\b|CERT\b)", line), line


def test_tracing_is_off_and_a_failed_step_stops_it() -> None:
    assert STATEMENTS[0] == "set +x" and STATEMENTS[1] == "set -euo pipefail"
    assert not re.search(r"set -[a-z]*[xv]|xtrace|verbose|BASH_XTRACEFD|PS4", CODE.replace("set +x", ""))
    assert 'case "$-" in *x*) echo "make_research_keys: tracing is on - stopped, nothing changed" >&2; exit 2 ;; esac' in STATEMENTS
    # every `||` of the script ends in an exit; none goes on after a failure
    for statement in STATEMENTS:
        if "||" in statement:
            assert re.search(r"; exit [12]; \}$", statement), statement


def test_the_certificate_is_checked_before_it_takes_the_old_ones_place() -> None:
    assert re.findall(r'^CERT="([^"]*)"$', CODE, flags=re.M) == ["ingest/research/result-certificate.crt"]
    order = [STATEMENTS.index(the_one(start)) for start in (REQUEST, RESULT, CHECK)]
    move = STATEMENTS.index(the_one('mv -f "$CERT.new" "$CERT" || { echo "make_research_keys: FAILED at moving the certificate'))
    assert order == sorted(order) and order[-1] < move
    assert CODE.count("mv ") == 1 and "rm " not in CODE and "cp " not in CODE
