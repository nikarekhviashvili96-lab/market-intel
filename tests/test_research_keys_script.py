"""scripts/make_research_keys.sh never lets a key leave the pipe from openssl to `gh secret set` (ADR-0118 section 2).

The owner's yes of 2026-12-26 covers exactly two secrets, machine-made, "never printed, never on a command line, never
in a log, a chat or a file that stays". The script cannot be run in a test (it would replace the real keys), so these
checks read its text: each of them fails on one way a later edit could leak a key or set another secret.
"""
from __future__ import annotations

import re
from pathlib import Path

SCRIPT = (Path(__file__).resolve().parents[1] / "scripts" / "make_research_keys.sh").read_text(encoding="utf-8")
CODE = "\n".join(line for line in SCRIPT.splitlines() if not line.lstrip().startswith("#"))
# a command with its continuation lines is one statement
STATEMENTS = [re.sub(r"\s+", " ", s).strip() for s in re.sub(r"\\\n", " ", CODE).split("\n") if s.strip()]

REQUEST = [s for s in STATEMENTS if "RESEARCH_REQUEST_KEY" in s and "gh secret set" in s]
RESULT = [s for s in STATEMENTS if "RESEARCH_RESULT_KEY" in s and "gh secret set" in s]


def test_it_sets_exactly_the_two_secrets_for_this_repository() -> None:
    assert re.findall(r"gh secret set (\S+)", CODE) == ["RESEARCH_REQUEST_KEY", "RESEARCH_RESULT_KEY"]
    assert re.findall(r'^REPO="([^"]*)"$', CODE, flags=re.M) == ["nikarekhviashvili96-lab/market-intel"]
    for statement in REQUEST + RESULT:
        assert '--app actions --repo "$REPO"' in statement
    assert len(REQUEST) == 1 and len(RESULT) == 1
    # no other way of writing a secret or a variable to GitHub, and no second repository
    assert not re.search(r"gh (variable|api|auth token|auth login)|--org|--user|--env\b|--env-file|-f ", CODE.replace("mv -f ", ""))


def test_each_key_goes_from_openssl_straight_into_the_pipe_to_gh() -> None:
    assert REQUEST[0].startswith("openssl rand -base64 48 2>/dev/null | gh secret set RESEARCH_REQUEST_KEY ")
    made = RESULT[0]
    assert made.startswith("MSYS2_ARG_CONV_EXCL='*' openssl req -x509 -newkey rsa:3072 -noenc -keyout - -out \"$CERT.new\" ")
    assert "2>/dev/null | gh secret set RESEARCH_RESULT_KEY " in made
    for statement in REQUEST + RESULT:
        assert statement.count("|") - 2 * statement.count("||") == 1  # one pipe: openssl to gh, nothing between
        after_gh = statement.split("gh secret set", 1)[1]
        assert ">/dev/null || {" in after_gh  # what gh prints is dropped; a failure stops the script
    # a key is made nowhere else in the script
    assert len(re.findall(r"openssl (rand|req|genpkey|genrsa)\b", CODE)) == 2


def test_a_key_reaches_no_variable_argument_file_or_screen() -> None:
    assert not re.search(r"--body|(?<![\w-])-b(?![\w-])|--no-store", CODE)  # never as an argument, never printed sealed
    assert "tee" not in re.findall(r"[a-z_]+", CODE) and "cat" not in re.findall(r"[a-z_]+", CODE)
    # only fixed values and the place of the repository are ever put into a variable
    assigned = re.findall(r"^\s*([A-Za-z_]+)=", CODE, flags=re.M)
    assert assigned == ["REPO", "CERT", "root"]
    assert re.findall(r"\$\(([^)]*)\)", CODE) == ["git rev-parse --show-toplevel"]
    for forbidden in ("`", "<(", "<<", "export", "eval", "declare", "mapfile"):
        assert forbidden not in CODE, forbidden
    assert not re.search(r"(^|[;&|{(]\s*)read\b", CODE, flags=re.M)  # the shell never reads a pipe into a variable
    # the only files written: the certificate (public) under its two names
    targets = re.findall(r"(?<![2&])>\s*(\S+)", CODE)
    assert set(targets) <= {"/dev/null", "&2;"}, targets
    assert re.findall(r"-out (\S+)", CODE) == ['"$CERT.new"']
    assert "-keyout -" in CODE and CODE.count("-keyout") == 1
    # what it prints is fixed text and the two names
    for line in re.findall(r"echo (.*)", CODE):
        assert "$(" not in line and not re.search(r"\$(?!REPO|CERT)\{?[A-Za-z_]", line), line


def test_tracing_is_off_and_a_failed_step_stops_it() -> None:
    lines = CODE.strip().splitlines()
    assert lines[0] == "set +x" and lines[1] == "set -euo pipefail"
    assert not re.search(r"set -[a-z]*x|xtrace|BASH_XTRACEFD|set -v|PS4", CODE.replace("set +x", ""))
    assert 'case "$-" in *x*)' in CODE


def test_the_certificate_is_checked_before_it_takes_the_old_ones_place() -> None:
    assert re.findall(r'^CERT="([^"]*)"$', CODE, flags=re.M) == ["ingest/research/result-certificate.crt"]
    check = CODE.index('grep -q "Public-Key: (3072 bit)"')
    move = CODE.index('mv -f "$CERT.new" "$CERT"')
    assert CODE.index("gh secret set RESEARCH_RESULT_KEY") < check < move
