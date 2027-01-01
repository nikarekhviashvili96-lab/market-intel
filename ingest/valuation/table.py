"""The whole valuation of one answer as a table of plain text, and the invented company of SPEC-0027 §4k.

`python -X utf8 -m ingest.valuation` prints it (`__main__.py`). Nothing here calculates: every figure is the
answer's own text.
"""
from __future__ import annotations

from typing import Any

from .model import CASES, Answer, Figures, InputValue, Peer, PeerFigures, Request, Settings, Shares
from .numbers import Num

EMPTY = "·"


def shown(node: Any) -> str:
    if node is None:
        return EMPTY
    return node.text if isinstance(node, Num) else str(node)


def grid(head: list[str], rows: list[list[Any]]) -> list[str]:
    """Columns of even width: the first to the left, the others to the right."""
    cells = [head] + [[shown(cell) for cell in row] for row in rows]
    widths = [max(len(row[i]) for row in cells) for i in range(len(head))]
    out = []
    for n, row in enumerate(cells):
        out.append("  ".join(cell.ljust(widths[i]) if i == 0 else cell.rjust(widths[i])
                             for i, cell in enumerate(row)).rstrip())
        if n == 0:
            out.append("  ".join("-" * width for width in widths))
    return out


def printed(answer: Answer) -> str:
    out: list[str] = []

    def part(title: str, lines: list[str]) -> None:
        out.extend(["", title.upper(), *lines])

    cases = {name: answer.cases[name] for name in CASES if name in answer.cases}
    names = list(cases)

    def across(label: str, read: Any) -> list[Any]:
        return [label] + [read(cases[name]) for name in names]

    def within(case: Any, read: Any) -> Any:
        try:
            return read(case)
        except (AttributeError, TypeError, KeyError):
            return None  # a case that was refused carries no such figure

    if answer.refusals:
        part("Refused", [f"{r.case}: {r.id}: {r.sentence}" for r in answer.refusals])
    if answer.notes or answer.warnings:
        part("Warnings", [f"{n.id}: {n.text}" for n in answer.notes]
             + [f"{w.case}: {w.sentence}" for w in answer.warnings])
    if not cases:
        return "\n".join(out).strip() + "\n"

    ids: list[str] = []
    for case in cases.values():
        ids.extend(rid for rid in (case.inputs or {}) if rid not in ids)
    rows = []
    for rid in ids:
        row: list[Any] = [rid]
        for name in names:
            line = (cases[name].inputs or {}).get(rid)
            row.extend([None, None, None] if line is None else [line.suggestion, line.used, line.origin])
        rows.append(row)
    part("Inputs", grid(["input"] + [f"{name} {what}" for name in names for what in ("suggested", "used", "from")],
                        rows))

    cost = [("beta", lambda c: c.cost_of_capital.beta), ("cost of equity %", lambda c: c.cost_of_capital.cost_of_equity),
            ("cost of debt %", lambda c: c.cost_of_capital.cost_of_debt),
            ("from the parts %", lambda c: c.cost_of_capital.wacc_parts),
            ("cost of capital in use %", lambda c: c.cost_of_capital.wacc),
            ("carried at %", lambda c: c.cost_of_capital.carried_at)]
    part("Cost of capital", grid(["", *names], [across(label, lambda c, read=read: within(c, read))
                                                for label, read in cost]))
    said = [f"{name}: {case.cost_of_capital.line}" for name, case in cases.items()
            if case.cost_of_capital is not None and case.cost_of_capital.line]
    out.extend(said)

    for name, case in cases.items():
        if not case.years:
            continue
        head = ["year", "growth %", "revenue", "margin %", "EBIT", "loss carried", "tax %", "tax", "NOPAT",
                "reinvested", "FCFF", "capital", "econ. profit", "factor", "PV year-end", "PV mid-year"]
        lines = [[y.year, y.growth, y.revenue, y.margin, y.ebit, y.loss_carried_opening, y.tax_rate, y.tax, y.nopat,
                  y.reinvestment, y.fcff, y.invested_capital, y.economic_profit, y.factor_year_end,
                  y.present_value_year_end, y.present_value_mid_year] for y in case.years]
        t = case.terminal
        if t is not None:
            lines.append(["after", None, None, None, None, t.losses_left, None, None, t.nopat, t.reinvestment, t.fcff,
                          None, None, None, t.present_value_year_end, t.present_value_mid_year])
        part(f"Forecast, {name}", grid(head, lines))

    summary = [("terminal value", lambda c: c.terminal.value), ("its share %", lambda c: c.terminal.share),
               ("operating assets, year-end", lambda c: c.operating.year_end),
               ("operating assets, mid-year", lambda c: c.operating.mid_year),
               ("operating assets in use", lambda c: c.operating.used),
               ("capital already invested", lambda c: c.economic_profit.capital_invested),
               ("returns above the cost", lambda c: c.economic_profit.returns_above_cost),
               ("by economic profit", lambda c: c.economic_profit.total),
               ("return on capital, last year %", lambda c: c.return_on_capital_last_year)]
    part("Value of the operating assets", grid(["", *names], [across(label, lambda c, read=read: within(c, read))
                                                              for label, read in summary]))

    steps: list[tuple[int, str]] = []
    for case in cases.values():
        steps.extend((line.step, line.id) for line in case.bridge if (line.step, line.id) not in steps)
    rows = []
    for step, rid in steps:
        row = [f"{step} {rid}"]
        for name in names:
            line = next((one for one in cases[name].bridge if (one.step, one.id) == (step, rid)), None)
            row.append(None if line is None else f"{line.sign} {shown(line.amount)}")
        rows.append(row)
    rows.extend([across("equity", lambda c: c.equity), across("shares", lambda c: c.shares),
                 across("per share, balance-sheet day", lambda c: c.per_share_balance_day),
                 across("days carried", lambda c: c.days_carried),
                 across("per share, day of the price", lambda c: c.per_share_price_day),
                 ["price"] + [answer.price for _ in names],
                 across("difference from the price %", lambda c: c.difference)])
    part("Bridge and value per share", grid(["", *names], rows))
    if answer.order is not None:
        out.append(f"{answer.order.scenario}: {answer.order.line}")

    effects = answer.effects
    if effects is not None:
        rows = [["at the suggestions", name, effects.at_suggestions.get(name), None, None] for name in names]
        rows.extend([f"{e.id} ({e.scope})", e.measured_on, e.value, e.dollars, e.percent] for e in effects.changes)
        rows.extend(["all together", name, e.value, e.dollars, e.percent] for name, e in effects.together.items())
        part("What each change did", grid(["change", "case", "per share", "dollars", "%"], rows))
        if effects.line:
            out.append(effects.line)

    as_if = answer.as_if
    if as_if is not None and (as_if.growth or as_if.margin):
        rows = [["Base as used", None, None, as_if.base]]
        for label, one in (("growth", as_if.growth), ("margin", as_if.margin)):
            if one is not None:
                rows.append([label, one.last, one.direction, "too far" if one.too_far else one.value])
        rows.append(["both", None, None, as_if.both])
        part("If the last year held", grid(["driver", "last year %", "against the rule", "per share"], rows))

    implied = answer.implied
    if implied is not None:
        part("What the price implies", [
            f"{implied.driver}: {implied.outcome}; " + ", ".join(shown(x) for x in implied.solutions),
            *([implied.sentence] if implied.sentence else [])])

    table = answer.sensitivity
    if table is not None:
        head = ["cost of capital % \\ growth for ever %"] + [shown(g) for g in table.growth_rates]
        rows = [[shown(cost)] + [shown(cell.value) + ("*" if cell.nearest_the_price else "") for cell in line]
                for cost, line in zip(table.costs_of_capital, table.rows)]
        part("Sensitivity (* nearest the price)", grid(head, rows))
        reasons = []
        for line in table.rows:
            reasons.extend(cell.reason for cell in line if cell.reason and cell.reason not in reasons)
        out.extend(reasons)

    peers = answer.peer_multiples
    if peers is not None:
        rows = [[line.multiple, len(line.peers), line.lower_quartile, line.median, line.upper_quartile, line.figure,
                 line.value_low, line.value, line.value_high, line.reason] for line in peers.lines.values()]
        part("Peer multiples", grid(["multiple", "peers", "lower", "median", "upper", "own figure", "per share low",
                                     "per share", "per share high", "not shown"], rows))
        out.extend(f"{line.multiple}: " + ", ".join(f"{name} {shown(worth)}" for name, worth in line.peers)
                   for line in peers.lines.values() if line.peers)
        out.extend(f"{line.multiple}, left out: " + ", ".join(f"{name} ({why})" for name, why in line.left_out)
                   for line in peers.lines.values() if line.left_out)
        out.extend(f"{line.multiple}: {line.why or line.why_not}" for line in peers.lines.values()
                   if line.why or line.why_not)
        out.append(peers.quartile_rule)
        out.extend(f"{r.id}: {r.sentence}" for r in peers.refusals)
        out.append(peers.note)
    return "\n".join(out).strip() + "\n"


def invented() -> Request:
    """The invented company of §4k's second hand example, with two values of the owner's own, a price of 25
    dollars 120 days after the balance-sheet day, and four invented peers. The return on new capital is held at 12%,
    as the example holds it."""
    shared = {
        "risk_free": "4", "equity_premium": "5", "beta_unlevered": "1", "tax_capital": "20", "debt_weight": "20",
        "debt_spread": "2.25", "tax_start": "25", "tax_end": "25", "cash": "200", "long_term_investments": "0",
        "debt": "500", "pension_deficit": "0", "preferred_shares": "0", "minority_interests": "50",
    }
    growth = {"bear": "5", "base": "10", "bull": "15"}
    values = [InputValue(rid, worth) for rid, worth in shared.items()]
    for name in CASES:
        for rid, worth in (("growth", growth[name]), ("margin", "20"), ("sales_to_capital", "2.0")):
            values.append(InputValue(rid, worth, case=name))
    values.append(InputValue("debt_weight", "30", whose="mine"))
    values.append(InputValue("margin", "22", whose="mine", case="bull"))
    figures = Figures(
        revenue="1000", operating_margin="20", invested_capital="500", balance_day="2026-01-01", price="25",
        price_day="2026-05-01", last_growth="10",
        shares=Shares(cover="100", cover_day="2026-01-20", diluted_average="100", basic_average="100"))
    peers = PeerFigures(
        peers=(Peer("Peer A", "9.5", "2.1", "16"), Peer("Peer B", "11", "2.6", "19"), Peer("Peer C", "12.5", "3", "22"),
               Peer("Peer D", "14", "3.4", None)),
        ebitda="240", revenue="1000", net_income="140", net_debt="300", non_controlling_interests="50",
        redeemable_interests="0", preferred_shares="0", share_count="100")
    return Request(figures, tuple(values), Settings(years=3, growth_years=3, money_digits=3, return_new_capital="12", growth_held=3),
                   None, peers)
