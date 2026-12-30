"""`python -X utf8 -m ingest.valuation`: the whole valuation of the invented company, printed as a table."""
from __future__ import annotations

from .engine import value
from .table import invented, printed

print(printed(value(invented())), end="")
