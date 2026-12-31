"""The inputs of the valuation, made from stored figures by written rules (SPEC-0027; PLAN-0018 T2, second part).

`rules.inputs(stored, settings)` is pure: Decimal only, no database, no network. `settings.load()` reads the one
versioned file of the held sources. `stored.from_company(...)` reads a `rules.Stored` out of stage 1's figures and
measures. The engine that takes the result is `ingest/valuation`.
"""
