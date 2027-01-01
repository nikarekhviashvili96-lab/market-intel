"""The valuation engine of SPEC-0027 (ADR-0120): one folder, standard library only, deployable alone beside the site.

It imports nothing of this repository, reads no file, no database, no network and no clock, and calculates in exact
decimals. `value(Request(...))` is the one way in; `model.py` says what goes in and what comes out.
"""
from __future__ import annotations

from . import core, numbers, sentences
from .engine import request_from_document, value, value_of_document, values_from_document
from .model import (
    Answer,
    CaseAnswer,
    Figures,
    History,
    InputValue,
    Note,
    Peer,
    PeerFigures,
    Refusal,
    Request,
    Settings,
    Shares,
    Warning,
    to_plain,
)

__all__ = [
    "Answer", "CaseAnswer", "Figures", "History", "InputValue", "Note", "Peer", "PeerFigures", "Refusal", "Request", "Settings", "Shares",
    "Warning", "core", "numbers", "request_from_document", "sentences", "to_plain", "value", "value_of_document",
    "values_from_document",
]
