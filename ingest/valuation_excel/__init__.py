"""A valuation saved as a working Excel model (D-799): every calculated figure a live formula, only inputs and reported facts typed.

`writer.build(path, data, values)` writes the file from plain data; `from_engine.data_of(...)` makes that data from the answer of
`ingest.valuation_inputs.document.answer`. Nothing here is reached from the site. XlsxWriter is needed to write and is not a
dependency of the site: it is imported inside `build` only.
"""
