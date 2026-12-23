"""PLAN-0006 T6 to T8 (SPEC-0019 REQ-1908 to REQ-1911): the newsletter's guard."""

from __future__ import annotations

import pytest

from ingest import digest_guard
from ingest import newsletter_guard as guard


# ── T6: one guard, not two ─────────────────────────────────────────────────────────────────────────────────────────
@pytest.mark.parametrize("name", ["NUMBER", "Token", "tokens", "number_ok", "sentences", "Verdict", "read_execution",
                                  "public_lines", "write_feedback"])
def test_the_shared_checks_are_the_digests_own(name: str) -> None:
    assert getattr(guard, name) is getattr(digest_guard, name)
