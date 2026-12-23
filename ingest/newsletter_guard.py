"""The guard of every kind of issue (SPEC-0019 REQ-1910; ADR-0110).

The parts shared with the Digest are the Digest's own, imported as they are: how a number is read and compared, how
Claude's answer file is read, the verdict, the counts-only public lines and the feedback file. There is one copy.
"""

from __future__ import annotations

from ingest.digest_guard import (NUMBER, Token, Verdict, number_ok, public_lines, read_execution, sentences, tokens,
                                 write_feedback)

__all__ = ["NUMBER", "Token", "Verdict", "number_ok", "public_lines", "read_execution", "sentences", "tokens",
           "write_feedback"]
