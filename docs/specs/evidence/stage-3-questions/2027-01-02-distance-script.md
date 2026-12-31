# The script behind the appendix of the questions of 2 January 2027

It is not the product's code and is in no test. It was run once, on 1 January 2027, from the root of the repository at `origin/main`
(ad467e8f) with the project's own Python. It reads the inputs of the control calculation and asks the engine for the values; it
calculates no value itself. Its output is the table in [the page of questions](2027-01-02-questions.md).

```python
import copy, sys
from decimal import Decimal as D
from statistics import median
sys.path.insert(0, ".")
import tests.test_valuation_control as t
from ingest.valuation import value
from ingest.valuation_inputs.rules import by_number

LOW, HIGH = D("-0.05"), D("0.25")  # SPEC-0027 section 4b: where a growth made by the rule is held

def move(series):  # the typical yearly move: the median of the absolute changes from year to year
    s = [D(x) for x in series]
    return median([abs(b - a) for a, b in zip(s, s[1:])])

def shown(answer, case):
    one = answer.cases[case].per_share_price_day
    return one.text if one is not None else "none"

for ticker, company in t.COMPANIES.items():
    today, new = value(t.asked(company)), copy.deepcopy(company)
    base_in = company["cases"]["base"]["inputs"]
    for driver in ("growth", "margin"):
        d = move(company["history"][driver])
        rule = by_number(tuple(D(x) for x in company["history"][driver]))[2]
        base = D(base_in[driver])  # Boeing's margin is the industry's stand-in
        old = {c: D(company["cases"][c]["inputs"][driver]) if c in company["cases"] else (rule[c] if driver == "growth" else None)
               for c in ("bear", "bull")}
        bear = base - d if old["bear"] is None else min(old["bear"], base - d)
        bull = base + d if old["bull"] is None else max(old["bull"], base + d)
        if driver == "growth":
            bear, bull = max(bear, LOW), min(bull, HIGH)
        for case, v in (("bear", bear), ("bull", bull)):
            new["cases"].setdefault(case, {"inputs": dict(base_in)})["inputs"][driver] = str(v)
        print(ticker, driver, "move", d * 100, "bear", bear * 100, "bull", bull * 100)
    answer = value(t.asked(new))
    print(ticker, "today", [shown(today, c) for c in ("bear", "base", "bull")],
          "proposed", [shown(answer, c) for c in ("bear", "base", "bull")])
```

This is the rule of the first draft, without its later point 4, and for Boeing it leaves out on purpose the point that keeps "Base
alone", to show what the rule would give there. Two more columns of the page were run with the same script and one changed line each:

- **the rule with point 4** (never beyond the stored years), for Microsoft and Walmart:
  `bear, bull = max(bear, min(s)), min(bull, max(s))` with `s` the driver's yearly values, before the limits of growth;
- **the second best** (the lowest and the highest of the five years): `bear, bull = min(s), max(s)`, growth then held within its limits.
