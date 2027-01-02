"""The workbook of D-799. Layout rules taken from published practice (the FAST standard; Anthropic's published financial
skills): one formula per row copied across, inputs apart from calculations, no typed figure inside a formula's row, colour
by kind (typed blue, formula black, link to another sheet green), units and years in headers, checks on their own sheet.

The three cases are calculated side by side at all times, each in its own block, and a fourth block "In use" follows the switch
on Inputs; so nothing needs a macro. `values` holds the result of every formula cell ("Sheet!A1" -> value) as a spreadsheet
program calculated it, and is written as the cell's stored result for viewers that do not calculate."""
from __future__ import annotations

import re
from typing import Any

from . import methods, results as stored

CASES = ("use", "bear", "base", "bull")
TITLES = {"use": "In use (follows the switch)", "bear": "Bear", "base": "Base", "bull": "Bull"}
INPUT_COLUMN = {"bear": "I", "base": "J", "bull": "K", "use": "L"}  # the figure the model uses
SUGGESTED, OWN = {"bear": "C", "base": "D", "bull": "E"}, {"bear": "F", "base": "G", "bull": "H"}
SHEETS = ("Cover", "Summary", "Valuation", "Inputs", "Reported", "Restated", "Forecast", "WACC", "DCF", "Economic profit", "Multiples", "Sensitivity",
          "Checks", "Sources and notes")
FOLLOWS = {"days": "={price_day}-{balance_day}", "relever_debt_weight": "={debt_weight}", "cost_of_debt": "={risk_free}+{debt_spread}",
           "growth_forever": "=MIN({risk_free},3)"}
MONEY, RATE, SHARE, RATIO, DAY, WHOLE = "#,##0;(#,##0);-", "0.00;(0.00)", "#,##0.00;(#,##0.00)", "0.0000;(0.0000)", "d mmm yyyy", "0"
FALL_YEARS, YEARS = 200, 10
YEAR_COLUMNS = [chr(ord("D") + i) for i in range(YEARS)]  # D..M: years 1..10; C is year 0
# Reported: the rows of the lines the valuation uses (one column a fiscal year), and the first row of the newest report's own lines
TOP_ROW = {"revenue": 4, "operating_income": 5, "net_operating_assets": 6, "long_term_investments": 7, "tax_rate_used": 8, "gain_inside": 9,
           "equity_method_investments": 10, "unlisted_equity_investments": 11, "investments_added": 12}
NEWEST_TOP = 15
WACC_COLUMN = {"use": "C", "bear": "D", "base": "E", "bull": "F"}
NOT_READ = "not read"  # never "not reported": the reading gives no figure under the names it knows, and the company may still report the line


def column_name(at: int) -> str:
    return chr(ord("A") + at) if at < 26 else "A" + chr(ord("A") + at - 26)


def as_made(cell: str, value: Any) -> str:
    """A formula part that is 1 once a typed cell no longer holds what the file was made with, else 0."""
    if value is None:
        worth = f'"{NOT_READ}"'
    elif hasattr(value, "year"):
        worth = f"DATE({value.year},{value.month},{value.day})"
    elif isinstance(value, str):
        worth = '"' + value.replace('"', '""') + '"'
    else:
        worth = repr(float(value))
    return f"({cell}<>{worth})"


def q(sheet: str) -> str:
    return f"'{sheet}'" if " " in sheet else sheet


class Book:
    def __init__(self, path: Any, values: dict[str, Any] | None) -> None:
        import xlsxwriter  # only here: the rules and the engine do without it

        # every text stays a text: one that begins with = + - or @, or looks like an address or a number, is never turned into anything else
        self.wb = xlsxwriter.Workbook(path, {"in_memory": True, "strings_to_formulas": False, "strings_to_urls": False, "strings_to_numbers": False})
        self.wb.set_calc_mode("auto")
        self.values = values or {}
        self.made: dict[tuple[Any, ...], Any] = {}
        self.formulas: list[str] = []

    def fmt(self, number: str | None = None, colour: str = "#000000", **more: Any) -> Any:
        key = (number, colour, tuple(sorted(more.items())))
        if key not in self.made:
            spec = {"font_name": "Calibri", "font_size": 10, "font_color": colour, "valign": "top", **more}
            if number:
                spec["num_format"] = number
            self.made[key] = self.wb.add_format(spec)
        return self.made[key]

    def sheet(self, name: str, title: str, unit: str, widths: tuple[float, ...], freeze: tuple[int, int] = (3, 2), landscape: bool = True) -> Any:
        ws = self.wb.add_worksheet(name)
        ws.hide_gridlines(2)
        for at, width in enumerate(widths):
            ws.set_column(at, at, width)
        ws.write_string("A1", title, self.fmt(bold=True, font_size=14))
        ws.write_string("A2", unit, self.fmt(italic=True, colour="#595959"))
        ws.freeze_panes(*freeze)
        ws.set_landscape() if landscape else ws.set_portrait()
        ws.set_paper(9)
        ws.fit_to_pages(1, 0)
        ws.repeat_rows(0, freeze[0] - 1)
        ws.set_margins(0.5, 0.5, 0.6, 0.6)
        ws.set_footer("&L&A&RPage &P of &N")
        return ws

    def f(self, ws: Any, cell: str, formula: str, number: str = MONEY, **more: Any) -> None:
        colour = "#007A33" if "!" in formula else "#000000"
        self.formulas.append(f"{ws.name}!{cell}")
        ws.write_formula(cell, formula, self.fmt(number, colour, **more), self.values.get(f"{ws.name}!{cell}", 0))

    def typed(self, ws: Any, cell: str, value: Any, number: str | None = MONEY) -> None:
        if value is None:
            ws.write_string(cell, NOT_READ, self.fmt(italic=True, colour="#7F7F7F", align="right"))
        elif hasattr(value, "year"):
            ws.write_datetime(cell, value, self.fmt(DAY, "#0000FF", align="right"))
        elif isinstance(value, str):
            ws.write_string(cell, value, self.fmt(None, "#0000FF"))
        else:
            ws.write_number(cell, value, self.fmt(number, "#0000FF"))

    def text(self, ws: Any, cell: str, words: str, **more: Any) -> None:
        ws.write_string(cell, str(words), self.fmt(**more))

    def note(self, ws: Any, row: int, words: str, last: str = "I", height: int = 30) -> None:
        ws.merge_range(f"A{row}:{last}{row}", str(words), self.fmt(italic=True, colour="#595959", text_wrap=True))
        ws.set_row(row - 1, height)

    def head(self, ws: Any, row: int, cells: dict[str, Any]) -> None:
        for column, words in cells.items():
            (ws.write_string if isinstance(words, str) else ws.write)(f"{column}{row}", words, self.fmt(bold=True, bottom=1, align="left" if column == "A" or words in ("Unit", "State", "Reason", "Source", "Date", "Weak", "Note") else "right", text_wrap=True))


def build(path: Any, data: dict[str, Any], values: dict[str, Any] | None = None, results: dict[str, Any] | None = None) -> list[str]:
    """Writes the model; gives the names of its formula cells. `path`: a file, or a place in memory. With `results` the formulas are
    calculated here (results.py), stored with their cells and put into it."""
    b = Book(path, values)
    b.wb.set_properties({"title": f"{data['company']}: valuation model", "subject": "Discounted cash flow with live formulas", "author": "", "company": "",
                         "comments": "No macros, no links to other files, no hidden sheets."})
    rows = {one["id"]: 7 + at for at, one in enumerate(data["inputs"])}
    years = data["years"]
    past = [chr(ord("C") + i) for i in range(len(years))]
    last = past[-1]

    def given(rid: str, case: str) -> str:
        return f"Inputs!${INPUT_COLUMN[case]}${rows[rid]}"

    wrap = {"text_wrap": True}
    # ------------------------------------------------------------------------------------------------ Cover
    ws = b.sheet("Cover", f"{data['company']} ({data['ticker']}): valuation model", "US dollars; amounts in millions unless a line says otherwise",
                 (44, 16, 16, 16, 16, 4), freeze=(2, 0), landscape=False)
    b.text(ws, "A4", "Company"), b.text(ws, "B4", data["company"], bold=True, align="left")  # a long name runs on over the empty cells
    kept_one = data.get("kept")
    # price and day from one place: Base's on Inputs, as on Summary and Valuation; of a kept valuation those Summary keeps
    price, price_day = ("Summary!$B$8", "Summary!$D$8") if kept_one else (given("price", "base"), given("price_day", "base"))
    b.text(ws, "A5", "Valuation as of"), b.f(ws, "B5", f"={given('today', 'base')}", DAY, align="right")
    b.text(ws, "A6", "Share price, $"), b.f(ws, "B6", f"={price}", SHARE, align="right")
    b.text(ws, "A7", "Day of the price"), b.f(ws, "B7", f"={price_day}", DAY, align="right")
    b.head(ws, 9, {"A": "Value of one share, $", "B": "Bear", "C": "Base", "D": "Bull", "E": "Price"})
    if kept_one:  # a kept valuation: every figure is of its own day, and the values are those the site kept
        on = f"{kept_one['on'].day} {kept_one['on']:%B %Y}"
        b.text(ws, "A3", f"The valuation kept on {on}, with the price, the filings and the assumptions of that day.", italic=True, colour="#595959")
        b.text(ws, "A10", f"The site's values, as kept on {on}, $", bold=True)
        for column, case in zip("BCD", ("bear", "base", "bull")):
            b.typed(ws, f"{column}10", data["engine"][case], SHARE)
    else:
        b.text(ws, "A10", "Discounted cash flow, at the day of the price")
        for column, at in zip("BCD", "DEF"):
            b.f(ws, f"{column}10", f"=DCF!{at}54", SHARE, bold=True)
    b.f(ws, "E10", "=$B$6", SHARE)
    b.text(ws, "A11", "Difference to the price, %")
    for column, case in zip("BCD", ("bear", "base", "bull")):
        if not kept_one or data["engine"][case] is not None:
            b.f(ws, f"{column}11", f"=({column}10/$B$6-1)*100", RATE)
    b.text(ws, "A12", "Case in use now (the switch on Inputs)"), b.f(ws, "B12", "=Inputs!C4", None, align="right"), b.f(ws, "C12", "=DCF!C54", SHARE, bold=True)
    b.text(ws, "A13", "All checks"), b.f(ws, "B13", "=Checks!C4", None, align="left")  # from the left: the sentence runs on over the empty cells
    if kept_one:
        b.text(ws, "A14", "What this file's formulas give now, $")
        for column, at in zip("BCD", "DEF"):
            b.f(ws, f"{column}14", f"=DCF!{at}54", SHARE)
        ws.merge_range("A15:F15", kept_one["today"], b.fmt(None, "#595959" if kept_one["same"] else "#C00000", bold=not kept_one["same"], text_wrap=True))
        ws.set_row(14, 15 if kept_one["same"] else 30)
    else:
        b.text(ws, "A14", "The three cases are calculated side by side at all times; the switch only chooses which one the blocks \"In use\" show.", italic=True, colour="#595959")
    chart = b.wb.add_chart({"type": "column"})
    chart.add_series({"name": "Value of one share, $", "categories": "=Cover!$B$9:$E$9", "values": "=Cover!$B$10:$E$10", "fill": {"color": "#4472C4"},
                      "data_labels": {"value": True, "num_format": "#,##0"}})
    chart.set_title({"name": "Methods: discounted cash flow by case, and the price", "name_font": {"size": 10}})
    chart.set_legend({"none": True}), chart.set_y_axis({"num_format": "#,##0", "major_gridlines": {"visible": True, "line": {"color": "#D9D9D9"}}})
    chart.set_size({"width": 620, "height": 260})
    ws.insert_chart("A16", chart)
    b.head(ws, 31, {"A": "Contents", "B": ""})
    for at, name in enumerate(SHEETS[1:]):
        ws.write_url(f"A{32 + at}", f"internal:{q(name)}!A1", b.fmt(colour="#007A33", underline=1), string=name)
        b.text(ws, f"B{32 + at}", data["contents"].get(name, ""))
    b.text(ws, "A46", "Colours: blue = typed (an input or a reported fact); black = formula; green = link to another sheet. Negative figures stand in brackets.", italic=True, colour="#595959")
    # ------------------------------------------------------------------------------ Summary and Valuation: written last, they read the others
    summary_ws = b.sheet("Summary", f"{data['company']} ({data['ticker']}): every method beside the price", "US dollars for one share", (46, 15, 15, 15, 19, 20, 4), freeze=(2, 0))
    valuation_ws = b.sheet("Valuation", "Valuation: which method values what, and the football field", "US dollars for one share", (30, 13, 44, 13, 13, 13, 14, 14, 70), freeze=(5, 1))
    # ------------------------------------------------------------------------------------------------ Inputs
    ws = b.sheet("Inputs", "Inputs: every assumption in one place", "Percent lines are in percent (5.06 means 5.06%); money in US$ millions; shares in millions",
                 (46, 9, 12, 12, 12, 12, 12, 12, 12, 12, 12, 12, 7, 64, 80, 18), freeze=(6, 2))
    b.text(ws, "A4", "Case in use (the switch: Bear, Base or Bull)", bold=True), b.text(ws, "B4", "text")
    b.typed(ws, "C4", "Base")
    ws.data_validation("C4", {"validate": "list", "source": ["Bear", "Base", "Bull"]})
    b.f(ws, "D4", '=MATCH(C4,{"Bear","Base","Bull"},0)', WHOLE)
    b.text(ws, "E4", "= its number. Column L takes the chosen case; every sheet has a block \"In use\" built on column L, and blocks Bear, Base, Bull built on I, J, K.", italic=True, colour="#595959")
    for column, words in (("C", "Suggested"), ("F", "Your own figure"), ("I", "Used by the model")):
        b.text(ws, f"{column}5", words, bold=True)
    b.head(ws, 6, {"A": "Input", "B": "Unit", "C": "Bear", "D": "Base", "E": "Bull", "F": "Bear", "G": "Base", "H": "Bull", "I": "Bear", "J": "Base", "K": "Bull",
                   "L": "In use", "M": "Weak", "N": "Reason", "O": "Source", "P": "Date"})
    apart: dict[str, list[str]] = {case: ["1"] if case in (data.get("changed") or ()) else [] for case in SUGGESTED}  # what was changed for one case alone
    kept: list[str] = []  # one part for each typed suggestion: is it still what the file was made with
    mine: dict[tuple[str, str], float] = data.get("own") or {}  # the owner's own figures the valuation was made with
    for one in data["inputs"]:
        r, number = rows[one["id"]], one.get("format", RATE)
        b.text(ws, f"A{r}", one["label"]), b.text(ws, f"B{r}", one["unit"])
        for case in ("bear", "base", "bull"):
            column, own, use = SUGGESTED[case], OWN[case], INPUT_COLUMN[case]
            shared = False
            if one["id"] in FOLLOWS and not one.get("typed"):
                b.f(ws, f"{column}{r}", FOLLOWS[one["id"]].format(**{k: f"{use}{v}" for k, v in rows.items()}), number)
            elif one.get("rules"):
                b.f(ws, f"{column}{r}", "=" + one["rules"][case], number)
            elif one.get("link"):
                b.f(ws, f"{column}{r}", "=" + one["link"].replace("{use}", use).replace("{at}", f"${WACC_COLUMN[case]}$"), number)
            elif "cases" in one:
                b.typed(ws, f"{column}{r}", one["cases"][case], number)
                kept.append(as_made(f"Inputs!{column}{r}", one["cases"][case]))
                apart[case].append(kept[-1])
            elif case == "bear":
                b.typed(ws, f"{column}{r}", one["value"], number)
                kept.append(as_made(f"Inputs!{column}{r}", one["value"]))
            else:
                shared = True
                b.f(ws, f"{column}{r}", f"=C{r}", number)
            worth = mine.get((one["id"], case))
            if worth is None or (shared and worth == mine.get((one["id"], "bear"))):  # one for all three stands under Bear and carries
                ws.write_blank(f"{own}{r}", None, b.fmt(number, "#0000FF", bg_color="#EEF3FB"))
            else:
                ws.write_number(f"{own}{r}", worth, b.fmt(number, "#0000FF", bg_color="#EEF3FB"))
                # one where the cell holds another figure or none: COUNTA below counts a filled cell once already
                kept.append(f"({as_made(f'Inputs!{own}{r}', worth)}+(Inputs!{own}{r}=\"\")-1)")
            b.f(ws, f"{use}{r}", f'=IF({own}{r}="",{"I" if shared else column}{r},{own}{r})', number)
            carries = "value" in one and not one.get("link") and not (one["id"] in FOLLOWS and not one.get("typed"))  # typed once under Bear, for all three
            if not carries:  # a figure under each of the three is one for all
                apart[case].append(f'({own}{r}<>"")*(COUNTA(F{r}:H{r})<3)')
            elif case != "bear":
                apart[case].append(f'({own}{r}<>"")')
        b.f(ws, f"L{r}", f"=CHOOSE($D$4,I{r},J{r},K{r})", number, bold=True)
        b.text(ws, f"M{r}", one.get("weak") or ""), b.text(ws, f"N{r}", one.get("why") or "", **wrap)
        b.text(ws, f"O{r}", one.get("source") or "", **wrap), b.text(ws, f"P{r}", one.get("date") or "", **wrap)
    end = 7 + len(data["inputs"]) + 1
    b.note(ws, end, "Suggested: blue is typed (an input or a reported fact), black and green are formulas from Reported and Restated or from other inputs. To set your own figure, type it in "
                    "the shaded column of the case; the model takes it. For a line that holds for all three cases (typed once under Bear), your own figure under Bear carries to Base and Bull "
                    "unless they have their own.", "N", 44)
    b.text(ws, f"A{end + 1}", "Figures you changed for one case alone")
    for case, column in OWN.items():
        b.f(ws, f"{column}{end + 1}", "=" + "+".join(apart[case]), WHOLE)
    changed = {case: f"Inputs!${column}${end + 1}" for case, column in OWN.items()}
    # ------------------------------------------------------------------------------------------------ Reported
    st = data.get("statements") or {"columns": [], "lines": {}}
    wide = [column_name(2 + n) for n in range(len(st["columns"]))]
    at_year = {one["fiscal_year"]: wide[n] for n, one in enumerate(st["columns"])}
    ws = b.sheet("Reported", "Reported: the figures of the annual reports", "US$ millions; fiscal years ended " + years[-1]["end"][5:],
                 (84, 11, *([12] * max(len(years), len(wide)))))
    b.head(ws, 3, {"A": "Lines the valuation uses", "B": "Unit", **{c: f"FY{y['fiscal_year']}" for c, y in zip(past, years)}})
    top, srow = NEWEST_TOP + 13, {}
    blocks = (
        ("Income statement", (("Revenue", "revenue", None), ("Cost of revenue", "cost_of_revenue", None), ("Gross profit", "gross", "={revenue}-{cost_of_revenue}"),
                              ("Research and development", "research_development", None),
                              ("Other operating costs, not named apart", "other_costs", "={revenue}-{cost_of_revenue}-{maybe:research_development}-{operating_income}"),
                              ("Operating income, as reported", "operating_income", None),
                              ("Other income less other expense, not named apart (interest is inside)", "other_income", "={pretax_income}-{operating_income}"),
                              ("Income before tax, as reported", "pretax_income", None), ("Income tax", "income_tax", None),
                              ("Net income = income before tax less tax", "net", "={pretax_income}-{income_tax}"), ("Net income, as reported", "net_income", None),
                              ("Other between the two, not named apart", "net_other", "={net_income}-({pretax_income}-{income_tax})"),
                              ("Of which: interest expense", "interest_expense", None), ("Of which: depreciation and amortisation", "depreciation_amortisation", None))),
        ("Balance sheet", (("Cash and short-term investments", "cash_and_investments", None), ("Inventory", "inventory", None),
                           ("Other current assets, not named apart", "other_current", "={current_assets}-{cash_and_investments}-{maybe:inventory}"),
                           ("Current assets, as reported", "current_assets", None), ("Long-term investments", "long_term_investments", None), ("Goodwill", "goodwill", None),
                           ("Other non-current assets, not named apart", "other_assets", "={total_assets}-{current_assets}-{maybe:long_term_investments}-{maybe:goodwill}"),
                           ("Total assets, as reported", "total_assets", None), ("Current liabilities, as reported", "current_liabilities", None),
                           ("Non-current liabilities, not named apart", "other_liabilities", "={total_liabilities}-{current_liabilities}"),
                           ("Total liabilities, as reported", "total_liabilities", None),
                           ("Redeemable interests, between liabilities and equity", "redeemable_interests", None),
                           ("Shareholders' equity, as reported", "equity", None), ("Non-controlling interests", "non_controlling_interests", None),
                           ("Liabilities, redeemable interests and the equity of all owners", "both", "={total_liabilities}+{maybe:redeemable_interests}+{equity}+{maybe:non_controlling_interests}"),
                           ("Check: total assets less liabilities and equity", "balance_check",
                            "={total_assets}-({total_liabilities}+{maybe:redeemable_interests}+{equity}+{maybe:non_controlling_interests})"),
                           ("Of which: borrowings with finance leases", "borrowings", None), ("Of which: operating lease liabilities", "operating_lease_liabilities", None))),
        ("Cash flow statement", (("Cash from operations", "operating_cash_flow", None), ("Cash from investing", "investing_cash_flow", None),
                                 ("Cash from financing", "financing_cash_flow", None), ("Effect of exchange rates", "exchange_rate_effect", None),
                                 ("Change in cash = the three flows and the exchange effect", "change", "={operating_cash_flow}+{investing_cash_flow}+{financing_cash_flow}+{maybe:exchange_rate_effect}"),
                                 ("Change in cash, as reported", "change_in_cash", None),
                                 ("Check: calculated less reported change", "flow_check", "={operating_cash_flow}+{investing_cash_flow}+{financing_cash_flow}+{maybe:exchange_rate_effect}-{change_in_cash}"),
                                 ("Cash at the end of the year, as reported", "cash_flow_cash", None),
                                 ("Check: opening cash + reported change less closing cash", "closing_check", "={before:cash_flow_cash}+{change_in_cash}-{cash_flow_cash}"),
                                 ("Of which: capital expenditure", "capital_expenditure", None), ("Of which: share-based pay", "share_based_pay", None),
                                 ("Of which: dividends paid", "dividends", None), ("Of which: shares bought back", "buybacks", None))))
    at = top
    for title, lines_of in blocks:
        for _label, key, _formula in lines_of:
            srow[key] = 0
    at = top
    for title, lines_of in blocks:
        if not wide:
            break
        b.head(ws, at, {"A": title, "B": "Unit", **{c: f"FY{one['fiscal_year']}" for c, one in zip(wide, st["columns"])}})
        b.text(ws, f"A{at + 1}", "Annual report filed on"), b.text(ws, f"B{at + 1}", "date")
        for c, one in zip(wide, st["columns"]):
            b.text(ws, f"{c}{at + 1}", one.get("filed") or "", align="right", colour="#0000FF")
        for n, (label, key, formula) in enumerate(lines_of):
            srow[key] = at + 2 + n
        for n, (label, key, formula) in enumerate(lines_of):
            r = at + 2 + n
            b.text(ws, f"A{r}", label, bold=formula is not None and "not named" not in label and "Check" not in label), b.text(ws, f"B{r}", "$m")
            for m, c in enumerate(wide):
                if formula is None:
                    worth = st["lines"].get(key, [None] * len(wide))[m]
                    if worth is None:
                        b.text(ws, f"{c}{r}", NOT_READ, italic=True, colour="#7F7F7F", align="right")
                    else:
                        b.typed(ws, f"{c}{r}", worth)
                    continue
                parts = [(before, name) for before, name in re.findall(r"\{(before:|maybe:)?(\w+)\}", formula) if before != "maybe:"]  # a "maybe" line counts nought where it is not read
                follows = m > 0 and st["columns"][m - 1]["fiscal_year"] == st["columns"][m]["fiscal_year"] - 1
                if any(st["lines"].get(name, [None] * len(wide))[m - 1 if before else m] is None or (before and not follows) for before, name in parts):
                    continue  # a part is not reported: the cell stays empty, and a check leaves the year out
                b.f(ws, f"{c}{r}", re.sub(r"\{(before:|maybe:)?(\w+)\}", lambda found: f"N({c}{srow[found.group(2)]})" if found.group(1) == "maybe:" else
                                          f"{wide[m - 1] if found.group(1) else c}{srow[found.group(2)]}", formula))
        # a later report may give one line of a year again (restated) and not the others: then the year's check does not tie, and the sheet says why
        checked = sorted({name for label, _key, formula in lines_of if formula and "Check" in label for _before, name in re.findall(r"\{(before:|maybe:)?(\w+)\}", formula)})
        apart = {}
        for m, c in enumerate(wide):
            days = {name: (st.get("filed") or {}).get(name, [None] * len(wide))[m] for name in checked}
            days = {name: day for name, day in days.items() if day}
            if days and (len({day for day in days.values()}) > 1 or len(days) < 3):  # given again together on one day, they belong together once more
                apart[c] = "; ".join(f"{name.replace('_', ' ')}: {day}" for name, day in days.items())
        if apart:
            r = at + 2 + len(lines_of)
            b.text(ws, f"A{r}", "Lines of the checks that a later report gave again with another amount, and the day it was filed: the year's other lines stand as first filed, "
                                "so its check may not tie", italic=True, colour="#595959", text_wrap=True)
            for c, words in apart.items():
                b.text(ws, f"{c}{r}", words, italic=True, colour="#595959", text_wrap=True, font_size=8)
            ws.set_row(r - 1, 58)
        at += len(lines_of) + 4
    def read(name: str, fiscal_year: int) -> float | None:
        """The statement's figure of that line and year; None where it is not read."""
        row = st["lines"].get(name)
        return None if row is None or fiscal_year not in at_year else row[list(at_year).index(fiscal_year)]

    invest = data.get("investments")  # (formula, words): how the rule's amount comes from the lines above it; None: typed
    lines = (("revenue", "Revenue"), ("operating_income", "Operating income, as reported"),
             ("net_operating_assets", "Net operating assets = total assets - cash and short-term investments - (total liabilities - borrowings)"),
             ("long_term_investments", "Long-term investments"), ("tax_rate_used", "Tax rate on profit = income tax / income before tax, or the statutory rate (Inputs says which)"),
             ("gain_inside", "Gain (loss) on disposals that stands inside operating income"), ("equity_method_investments", "Equity-method investments"),
             ("unlisted_equity_investments", "Unlisted equity investments"),
             ("investments_added", "Investments the bridge adds apart: " + (invest[1] if invest else "as the site's rules state them (typed)")))
    parts = ("total_assets", "cash_and_investments", "total_liabilities", "borrowings")
    for key, label in lines:
        r = TOP_ROW[key]
        b.text(ws, f"A{r}", label), b.text(ws, f"B{r}", "%" if key == "tax_rate_used" else "$m")
        for c, y in zip(past, years):
            fy, w = y["fiscal_year"], at_year.get(y["fiscal_year"])
            worth = y.get(key, y.get("long_term_investments") if key == "investments_added" else 0.0 if key == "gain_inside" else None)
            if key == "tax_rate_used":
                tax, pretax = read("income_tax", fy), read("pretax_income", fy)
                if w and worth is not None and tax is not None and pretax and abs(tax / pretax * 100 - worth) < 1e-9:
                    b.f(ws, f"{c}{r}", f"={w}{srow['income_tax']}/{w}{srow['pretax_income']}*100", RATE)
                else:
                    b.typed(ws, f"{c}{r}", worth, RATE)
            elif key == "net_operating_assets" and w and worth is not None and all(read(name, fy) is not None for name in parts) and abs(
                    read("total_assets", fy) - read("cash_and_investments", fy) - (read("total_liabilities", fy) - read("borrowings", fy)) - worth) < 1e-6:
                b.f(ws, f"{c}{r}", f"={w}{srow['total_assets']}-{w}{srow['cash_and_investments']}-({w}{srow['total_liabilities']}-{w}{srow['borrowings']})")
            elif key == "investments_added" and invest and worth is not None:
                if invest[0]:
                    b.f(ws, f"{c}{r}", "=" + invest[0].replace("{lti}", f"{c}{TOP_ROW['long_term_investments']}").replace("{equity}", f"{c}{TOP_ROW['equity_method_investments']}")
                        .replace("{unlisted}", f"{c}{TOP_ROW['unlisted_equity_investments']}"))
                else:
                    b.typed(ws, f"{c}{r}", 0.0)
            elif w and key in srow and worth is not None and read(key, fy) is not None and abs(read(key, fy) - worth) < 1e-6:
                b.f(ws, f"{c}{r}", f"={w}{srow[key]}")
            else:
                b.typed(ws, f"{c}{r}", worth)
    b.head(ws, NEWEST_TOP - 1, {"A": f"Newest annual report only (FY{years[-1]['fiscal_year']})", "B": "Unit", "C": "Amount"})
    for n, (label, unit, amount) in enumerate(data["newest"]):
        b.text(ws, f"A{NEWEST_TOP + n}", label), b.text(ws, f"B{NEWEST_TOP + n}", unit), b.typed(ws, f"C{NEWEST_TOP + n}", amount, SHARE if unit == "m shares" else MONEY)
    b.note(ws, NEWEST_TOP + 11, data["reported_note"], "I", 44)
    # ------------------------------------------------------------------------------------------------ Restated
    ws = b.sheet("Restated", "Restated: the operations apart from the financing", "US$ millions; fiscal years", (52, 11, *([12] * len(years))))
    b.head(ws, 3, {"A": "Line", "B": "Unit", **{c: f"FY{y['fiscal_year']}" for c, y in zip(past, years)}})
    labels = ("Revenue", "Revenue growth", "Operating income, without a gain on disposals inside it", "Operating margin", "Tax rate on profit", "NOPAT (operating profit after tax)",
              "Invested capital (net operating assets less the investments the bridge adds apart)", "Return on capital, on average capital", "Free cash flow (NOPAT less the rise in capital)",
              "Return on capital as the site's rules state it (typed)", "Revenue per dollar of average capital")
    units = ("$m", "%", "$m", "%", "%", "$m", "$m", "%", "$m", "%", "x")
    for at, (label, unit) in enumerate(zip(labels, units)):
        b.text(ws, f"A{4 + at}", label), b.text(ws, f"B{4 + at}", unit)
    def has(one: dict[str, Any] | None, *keys: str) -> bool:
        return one is not None and all(one.get(key) is not None for key in keys)

    def capital(one: dict[str, Any] | None) -> float | None:
        """Invested capital of the year, or None where a part is not read: its cell and every cell built on it then say so, and no error stands there."""
        if one is None or one.get("net_operating_assets") is None or one.get("investments_added", one.get("long_term_investments")) is None:
            return None
        return one["net_operating_assets"] - one.get("investments_added", one.get("long_term_investments"))

    t = TOP_ROW
    for at, c in enumerate(past):
        p, y, before = past[at - 1] if at else None, years[at], years[at - 1] if at else None
        both = capital(y) is not None and capital(before) is not None and capital(y) + capital(before) != 0
        cells = {4: (has(y, "revenue"), f"=Reported!{c}{t['revenue']}", MONEY),
                 5: (has(y, "revenue") and has(before, "revenue") and before["revenue"] != 0, f"=({c}4/{p}4-1)*100", RATE),
                 6: (has(y, "operating_income"), f"=Reported!{c}{t['operating_income']}-Reported!{c}{t['gain_inside']}", MONEY),
                 7: (has(y, "revenue", "operating_income") and y["revenue"] != 0, f"={c}6/{c}4*100", RATE),
                 8: (has(y, "tax_rate_used"), f"=Reported!{c}{t['tax_rate_used']}", RATE),
                 9: (has(y, "operating_income", "tax_rate_used"), f"={c}6*(1-{c}8/100)", MONEY),
                 10: (capital(y) is not None, f"=Reported!{c}{t['net_operating_assets']}-Reported!{c}{t['investments_added']}", MONEY),
                 11: (both and has(y, "operating_income", "tax_rate_used"), f"={c}9/(({p}10+{c}10)/2)*100", RATE),
                 12: (capital(y) is not None and capital(before) is not None and has(y, "operating_income", "tax_rate_used"), f"={c}9-({c}10-{p}10)", MONEY),
                 14: (both and has(y, "revenue"), f"={c}4/(({p}10+{c}10)/2)", RATIO)}
        for r, (there, formula, number) in cells.items():
            if there:
                b.f(ws, f"{c}{r}", formula, number)
            elif at or r not in (5, 11, 12, 14):  # the first year has no year before it: those cells stay empty
                b.text(ws, f"{c}{r}", NOT_READ, italic=True, colour="#7F7F7F", align="right")
        if years[at].get("return_on_capital") is not None:
            b.typed(ws, f"{c}13", years[at]["return_on_capital"], RATE)
    for n, line in enumerate(data["restated_note"]):
        b.note(ws, 16 + n, line, "I", 28)
    returns = f"Restated!${past[-5] if len(past) >= 5 else past[0]}${11 if data.get('returns_by_formula') else 13}:${last}${11 if data.get('returns_by_formula') else 13}"
    # ------------------------------------------------------------------------------------------------ Forecast
    ws = b.sheet("Forecast", "Forecast: ten years", f"US$ millions; year 0 = FY{years[-1]['fiscal_year']} as reported, years 1 to 10 forecast", (38, 8, *([12] * 11)))
    fiscal = years[-1]["fiscal_year"]
    b.head(ws, 3, {"A": "Year of the forecast", "B": "Unit", **{c: n for n, c in enumerate(["C", *YEAR_COLUMNS])}})
    fr: dict[str, dict[str, int]] = {}
    names = (("growth", "Revenue growth", "%", RATE), ("revenue", "Revenue", "$m", MONEY), ("margin", "Operating margin", "%", RATE),
             ("ebit", "Operating income (EBIT)", "$m", MONEY), ("loss_open", "Losses carried, opening", "$m", MONEY), ("taxed", "Taxed profit", "$m", MONEY),
             ("tax_rate", "Tax rate", "%", RATE), ("tax", "Tax", "$m", MONEY), ("nopat", "NOPAT", "$m", MONEY), ("s2c", "Revenue per dollar of new capital", "x", RATIO),
             ("reinvestment", "Reinvestment", "$m", MONEY), ("fcff", "Free cash flow to the firm", "$m", MONEY), ("capital", "Invested capital, closing", "$m", MONEY),
             ("loss_close", "Losses carried, closing", "$m", MONEY), ("roic", "Return on opening capital", "%", RATE))
    for at, case in enumerate(CASES):
        top = 5 + at * 18
        r = fr[case] = {name: top + 1 + n for n, (name, *_rest) in enumerate(names)}
        b.text(ws, f"A{top}", f"{TITLES[case]}: FY{fiscal + 1}E to FY{fiscal + 10}E", bold=True, bg_color="#F2F2F2")
        for name, label, unit, _number in names:
            b.text(ws, f"A{r[name]}", label), b.text(ws, f"B{r[name]}", unit)
        g, forever, m0, m = given("growth", case), given("growth_forever", case), given("margin_0", case), given("margin", case)
        b.f(ws, f"C{r['revenue']}", f"={given('revenue_0', case)}"), b.f(ws, f"C{r['margin']}", f"={m0}", RATE)
        b.f(ws, f"C{r['ebit']}", f"=C{r['revenue']}*C{r['margin']}/100"), b.f(ws, f"C{r['capital']}", f"={given('capital_0', case)}")
        b.typed(ws, f"C{r['loss_close']}", 0)
        for n, x in enumerate(YEAR_COLUMNS):
            p = "C" if n == 0 else YEAR_COLUMNS[n - 1]
            b.f(ws, f"{x}{r['growth']}", f"=IF({x}$3<=5,{g},{g}+({forever}-{g})*({x}$3-5)/5)", RATE)
            b.f(ws, f"{x}{r['revenue']}", f"={p}{r['revenue']}*(1+{x}{r['growth']}/100)")
            b.f(ws, f"{x}{r['margin']}", f"={m0}+({m}-{m0})*MIN({x}$3,5)/5", RATE)
            b.f(ws, f"{x}{r['ebit']}", f"={x}{r['revenue']}*{x}{r['margin']}/100")
            b.f(ws, f"{x}{r['loss_open']}", f"={p}{r['loss_close']}")
            b.f(ws, f"{x}{r['taxed']}", f"=IF({x}{r['ebit']}<0,0,{x}{r['ebit']}-MIN({x}{r['loss_open']},{x}{r['ebit']}))")
            b.f(ws, f"{x}{r['tax_rate']}", f"={given('tax_start', case)}+({given('tax_end', case)}-{given('tax_start', case)})*({x}$3-1)/9", RATE)
            b.f(ws, f"{x}{r['tax']}", f"={x}{r['taxed']}*{x}{r['tax_rate']}/100")
            b.f(ws, f"{x}{r['nopat']}", f"={x}{r['ebit']}-{x}{r['tax']}")
            b.f(ws, f"{x}{r['s2c']}", f"={given('sales_to_capital', case)}", RATIO)
            b.f(ws, f"{x}{r['reinvestment']}", f"=({x}{r['revenue']}-{p}{r['revenue']})/{x}{r['s2c']}")
            b.f(ws, f"{x}{r['fcff']}", f"={x}{r['nopat']}-{x}{r['reinvestment']}")
            b.f(ws, f"{x}{r['capital']}", f"={p}{r['capital']}+{x}{r['reinvestment']}")
            b.f(ws, f"{x}{r['loss_close']}", f"=IF({x}{r['ebit']}<0,{x}{r['loss_open']}-{x}{r['ebit']},{x}{r['loss_open']}-MIN({x}{r['loss_open']},{x}{r['ebit']}))")
            b.f(ws, f"{x}{r['roic']}", f"={x}{r['nopat']}/{p}{r['capital']}*100", RATE)
    b.text(ws, "A77", "Growth holds its level for five years, then moves in equal steps to the growth for ever in year 10. The margin reaches its target in year 5. "
                      "The tax rate moves in equal steps from this year's own to the lasting rate in year 10.", italic=True, colour="#595959")
    # ------------------------------------------------------------------------------------------------ WACC
    ws = b.sheet("WACC", "WACC: the cost of capital, step by step", "Percent lines in percent", (58, 8, 14, 14, 14, 14))
    b.head(ws, 3, {"A": "Step", "B": "Unit", **{c: TITLES[k].split(" (")[0] for c, k in zip("CDEF", CASES)}})
    steps = (("Risk-free rate", "%", "risk_free"), ("Beta without debt", "x", "beta_unlevered"), ("Tax rate for the cost of capital", "%", "tax_capital"),
             ("Debt weight for the beta", "%", "relever_debt_weight"), ("Beta with debt = beta x (1 + (1 - tax) x debt / equity)", "x", None),
             ("Equity risk premium", "%", "equity_premium"), ("Cost of equity = risk-free + beta x premium", "%", None),
             ("Spread of the debt over the risk-free rate", "%", "debt_spread"), ("Cost of debt before tax", "%", "cost_of_debt"),
             ("Weight of debt", "%", "debt_weight"), ("Weight of equity = 100 - weight of debt", "%", None),
             ("WACC = equity weight x cost of equity + debt weight x cost of debt x (1 - tax), or your own figure of Inputs", "%", None))
    for at, (label, unit, rid) in enumerate(steps):
        r = 4 + at
        b.text(ws, f"A{r}", label, bold=rid is None), b.text(ws, f"B{r}", unit)
        for c, case in zip("CDEF", CASES):
            direct = given("wacc_direct", case)
            formula = {4: f"={c}5*(1+(1-{c}6/100)*{c}7/(100-{c}7))", 6: f"={c}4+{c}8*{c}9", 10: f"=100-{c}13",
                       11: f"=IF(ISNUMBER({direct}),{direct},({c}14*{c}10+{c}13*{c}12*(1-{c}6/100))/100)"}.get(at) or f"={given(rid, case)}"
            b.f(ws, f"{c}{r}", formula, RATIO if unit == "x" else RATE, bold=at == 11)
    spreads = (data.get("spreads") or {}).get("rows") or []
    if spreads:
        others = [above for above, _rating, _spread in spreads if above is not None]
        table = sorted(((0.0 if others and min(others) > 0 else -1e99) if above is None else above, rating, spread) for above, rating, spread in spreads)
        first_row, end_row = 32, 31 + len(table)
        bounds, ratings, rates = (f"${column}${first_row}:${column}${end_row}" for column in "CDE")
        b.head(ws, 18, {"A": "The spread of the debt, from the reported figures", "B": "Unit", **{c: TITLES[k].split(" (")[0] for c, k in zip("CDEF", CASES)}})
        steps2 = (("Operating income of year 0, without a gain on disposals inside it", "$m", f"=Restated!${last}$6", MONEY),
                  ("Interest expense", "$m", f"=Reported!$C${NEWEST_TOP}", MONEY), ("Borrowings at the start of the year", "$m", f"=Reported!$C${NEWEST_TOP + 8}", MONEY),
                  ("Borrowings with finance leases", "$m", f"=Reported!$C${NEWEST_TOP + 1}", MONEY),
                  ("Interest cover = operating income / interest expense, where both are above zero", "x", '=IF(AND(N({c}19)>0,N({c}20)>0),{c}19/{c}20,"none")', SHARE),
                  ("Rating the cover gives in the table below", "text", f'=IF(ISNUMBER({{c}}23),LOOKUP({{c}}23,{bounds},{ratings}),"not used")', None),
                  ("Effective rate = interest expense / average borrowings (the stand-in where operating income is not above zero)", "%",
                   '=IF(AND(N({c}20)>0,ISNUMBER({c}21),N({c}21)+N({c}22)>0),{c}20/(({c}21+{c}22)/2)*100,"none")', RATE),
                  ("Rating whose spread is the floor", "text", "=$C$26", None), ("Spread of the floor rating", "%", f"=INDEX({rates},MATCH({{c}}26,{ratings},0))", RATE),
                  ("Spread of the debt: by the cover; without a cover the floor, or the effective rate less the risk-free rate where that is higher", "%",
                   f"=IF(N({{c}}22)=0,0,IF(ISNUMBER({{c}}23),LOOKUP({{c}}23,{bounds},{rates}),IF(OR(N({{c}}20)<=0,NOT(ISNUMBER({{c}}25))),{{c}}27,MAX({{c}}25-{{c}}4,{{c}}27))))", RATE))
        for n, (label, unit, formula, number) in enumerate(steps2):
            b.text(ws, f"A{19 + n}", label, bold=n == 9, text_wrap=True), b.text(ws, f"B{19 + n}", unit)
            for c in "CDEF":
                if n == 7 and c == "C":
                    b.typed(ws, "C26", data["spreads"]["floor"])
                else:
                    b.f(ws, f"{c}{19 + n}", formula.replace("{c}", c), number, align="right", bold=n == 9)
        b.head(ws, 31, {"A": f"Rating table ({data['spreads'].get('table') or 'source on Inputs'}; its source stands on Inputs beside the spread)", "C": "Cover at or above", "D": "Rating", "E": "Spread, %"})
        for n, (above, rating, spread) in enumerate(table):
            b.text(ws, f"A{first_row + n}", "The lowest row: every cover below the next" if n == 0 else ""), b.text(ws, f"B{first_row + n}", "x")
            b.typed(ws, f"C{first_row + n}", above, "0.00;(0.00)" if above > -1e90 else "0.0E+00"), ws.write_string(f"D{first_row + n}", rating, b.fmt(None, "#0000FF", align="right"))
            b.typed(ws, f"E{first_row + n}", spread, RATE)
    # ------------------------------------------------------------------------------------------------ DCF
    ws = b.sheet("DCF", "DCF: discounting, the terminal value with the slow fall, and the bridge to one share",
                 "US$ millions; cash flows arrive at the middle of each year", (78, 9, *([13] * 24)))
    b.head(ws, 3, {"A": "Year of the forecast", "B": "Unit", **{c: n for n, c in enumerate(["C", *YEAR_COLUMNS])}})
    dr: dict[str, int] = {}
    for at, case in enumerate(CASES):
        top = dr[case] = 5 + at * 5
        w = f"WACC!${'CDEF'[at]}$15"
        b.text(ws, f"A{top}", TITLES[case], bold=True, bg_color="#F2F2F2")
        for n, (label, unit) in enumerate((("Free cash flow to the firm", "$m"), ("Discount factor, middle of the year", "x"), ("Present value", "$m"))):
            b.text(ws, f"A{top + 1 + n}", label), b.text(ws, f"B{top + 1 + n}", unit)
        for x in YEAR_COLUMNS:
            b.f(ws, f"{x}{top + 1}", f"=Forecast!{x}{fr[case]['fcff']}")
            b.f(ws, f"{x}{top + 2}", f"=(1+{w}/100)^-({x}$3-0.5)", RATIO)
            b.f(ws, f"{x}{top + 3}", f"={x}{top + 1}*{x}{top + 2}")
    b.head(ws, 27, {"A": "Value, case by case", "B": "Unit", **{c: TITLES[k].split(" (")[0] for c, k in zip("CDEF", CASES)}})
    summary = ("Present value of the cash flows of years 1 to 10", "NOPAT of year 11 = EBIT of year 10 x (1 + growth for ever) x (1 - lasting tax rate)",
               "Middle of the company's own five yearly returns on capital", "Return on capital the forecast shows in year 10", "Limit of the rule",
               "Cost of capital (WACC)", "Growth for ever", "Does the return start above the cost and fall slowly (rule A)?",
               "Return on new capital in year 11 = the lowest of the three, or the cost of capital",
               "Terminal value: sum of 200 years, each present at the end of year 10", "Terminal value: all years after those, new capital earning its cost",
               "Terminal value at the end of year 10", "Present value of the terminal value", "Value of the operating assets", "Share of the terminal value in it",
               "+ Cash and short-term investments", "+ Long-term investments", "- Debt", "- Pension deficit", "- Preferred shares", "- Non-controlling interests",
               "Value of the equity", "Shares", "Value of one share on the balance-sheet day", "Cost of equity", "Days from the balance sheet to the price",
               "Value of one share on the day of the price", "Share price", "Difference to the price")
    sunits = ("$m", "$m", "%", "%", "%", "%", "%", "text", "%", "$m", "$m", "$m", "$m", "$m", "%", "$m", "$m", "$m", "$m", "$m", "$m", "$m", "m shares", "$", "%",
              "days", "$", "$", "%")
    for at, (label, unit) in enumerate(zip(summary, sunits)):
        b.text(ws, f"A{28 + at}", label, bold=at in (13, 21, 26)), b.text(ws, f"B{28 + at}", unit)
    first, lastk = 61, 60 + FALL_YEARS
    for at, case in enumerate(CASES):
        c, f10, top = "CDEF"[at], fr[case], dr[case]
        fade = [chr(ord("C") + at * 6 + n) if ord("C") + at * 6 + n <= ord("Z") else "A" + chr(ord("A") + at * 6 + n - 24) for n in range(6)]
        b.f(ws, f"{c}28", f"=SUM(D{top + 3}:M{top + 3})")
        b.f(ws, f"{c}29", f"=Forecast!M{f10['ebit']}*(1+{c}34/100)*(1-{given('tax_end', case)}/100)")
        b.f(ws, f"{c}30", f'=IF(COUNT({returns})=0,"none",MEDIAN({returns}))', RATE, align="right")
        b.f(ws, f"{c}31", f"=Forecast!M{f10['ebit']}*(1-Forecast!M{f10['tax_rate']}/100)/Forecast!L{f10['capital']}*100", RATE)
        b.f(ws, f"{c}32", f"={given('return_limit', case)}", RATE), b.f(ws, f"{c}33", f"=WACC!{c}15", RATE), b.f(ws, f"{c}34", f"={given('growth_forever', case)}", RATE)
        b.f(ws, f"{c}35", f'=IF(AND(COUNT({returns})>=5,{c}30>{c}33,{c}34>=0,MIN({c}30:{c}32)>{c}33),"Yes","No")', None, align="right")
        b.f(ws, f"{c}36", f'=IF({c}35="Yes",MIN({c}30:{c}32),{c}33)', RATE)
        b.f(ws, f"{c}37", f"=SUM({fade[4]}{first}:{fade[4]}{lastk})")
        b.f(ws, f"{c}38", f"={c}29*(1+{c}34/100)^{FALL_YEARS}/(1+{c}33/100)^{FALL_YEARS}/({c}33/100)")
        b.f(ws, f"{c}39", f"={c}37+{c}38"), b.f(ws, f"{c}40", f"={c}39*(1+{c}33/100)^-9.5"), b.f(ws, f"{c}41", f"={c}28+{c}40", bold=True)
        b.f(ws, f"{c}42", f"={c}40/{c}41*100", RATE)
        for n, rid in enumerate(("cash", "long_term_investments", "debt", "pension_deficit", "preferred_shares", "minority_interests")):
            b.f(ws, f"{c}{43 + n}", f"={given(rid, case)}")
        b.f(ws, f"{c}49", f"={c}41+{c}43+{c}44-{c}45-{c}46-{c}47-{c}48", bold=True), b.f(ws, f"{c}50", f"={given('share_count', case)}", SHARE)
        b.f(ws, f"{c}51", f"={c}49/{c}50", SHARE), b.f(ws, f"{c}52", f"=WACC!{c}10", RATE), b.f(ws, f"{c}53", f"={given('days', case)}", WHOLE)
        b.f(ws, f"{c}54", f"={c}51*(1+{c}52/100)^({c}53/365)", SHARE, bold=True), b.f(ws, f"{c}55", f"={given('price', case)}", SHARE)
        b.f(ws, f"{c}56", f"=({c}54/{c}55-1)*100", RATE)
        b.text(ws, f"{fade[0]}59", TITLES[case].split(" (")[0], bold=True, bg_color="#F2F2F2")
        b.head(ws, 60, dict(zip(fade, ("Return on new capital, %", "NOPAT, $m", "Reinvestment, $m", "Free cash flow, $m", "Present value at end of year 10, $m",
                                       "Value above cost of the year's investment, $m"))))
        for k in range(1, FALL_YEARS + 1):
            r = first - 1 + k
            b.f(ws, f"{fade[0]}{r}", f"={c}$33+({c}$36-{c}$33)*0.5^(($A{r}-1)/5)", RATE)
            b.f(ws, f"{fade[1]}{r}", f"={c}$29*(1+{c}$34/100)^($A{r}-1)")
            b.f(ws, f"{fade[2]}{r}", f"=IF({c}$34=0,0,{fade[1]}{r}*{c}$34/{fade[0]}{r})")
            b.f(ws, f"{fade[3]}{r}", f"={fade[1]}{r}-{fade[2]}{r}")
            b.f(ws, f"{fade[4]}{r}", f"={fade[3]}{r}/(1+{c}$33/100)^$A{r}")
            b.f(ws, f"{fade[5]}{r}", f"={fade[2]}{r}*({fade[0]}{r}-{c}$33)/{c}$33/(1+{c}$33/100)^$A{r}")
    b.text(ws, "A58", "Terminal value year by year: the part of the return above the cost of capital halves every 5 years; 200 years are summed one by one.", bold=True)
    b.text(ws, "A59", "Year after the forecast", bold=True)
    for k in range(1, FALL_YEARS + 1):
        ws.write_number(f"A{first - 1 + k}", k, b.fmt(WHOLE))
    b.text(ws, "H46", data.get("bridge_note", ""), italic=True, colour="#595959")
    # ------------------------------------------------------------------------------------------------ Economic profit
    name = "Economic profit"
    ws = b.sheet(name, "Economic profit: the check of the DCF", "US$ millions; the same timing as the DCF (middle of the year)", (62, 8, *([13] * 11)))
    b.head(ws, 3, {"A": "Year of the forecast", "B": "Unit", **{c: n for n, c in enumerate(["C", *YEAR_COLUMNS])}})
    for at, case in enumerate(CASES):
        top, c, f10 = 5 + at * 6, "CDEF"[at], fr[case]
        w = f"WACC!${c}$15"
        b.text(ws, f"A{top}", TITLES[case], bold=True, bg_color="#F2F2F2")
        for n, label in enumerate(("NOPAT", "Invested capital, opening", "Invested capital, closing", "Present value of the profit above the cost of capital")):
            b.text(ws, f"A{top + 1 + n}", label), b.text(ws, f"B{top + 1 + n}", "$m")
        for n, x in enumerate(YEAR_COLUMNS):
            p = "C" if n == 0 else YEAR_COLUMNS[n - 1]
            b.f(ws, f"{x}{top + 1}", f"=Forecast!{x}{f10['nopat']}"), b.f(ws, f"{x}{top + 2}", f"=Forecast!{p}{f10['capital']}")
            b.f(ws, f"{x}{top + 3}", f"=Forecast!{x}{f10['capital']}")
            b.f(ws, f"{x}{top + 4}", f"=({x}{top + 1}-((1+{w}/100)^0.5-1)*{x}{top + 2})*(1+{w}/100)^-({x}$3-0.5)-((1+{w}/100)^0.5-1)*{x}{top + 3}*(1+{w}/100)^-{x}$3")
        fade5 = chr(ord("C") + at * 6 + 5) if ord("C") + at * 6 + 5 <= ord("Z") else "A" + chr(ord("A") + at * 6 + 5 - 24)
        b.f(ws, f"{c}31", f"=Forecast!C{f10['capital']}"), b.f(ws, f"{c}32", f"=SUM(D{top + 4}:M{top + 4})")
        b.f(ws, f"{c}33", f"=(DCF!{c}29/(DCF!{c}33/100)+SUM(DCF!{fade5}{first}:{fade5}{lastk}))*(1+DCF!{c}33/100)^0.5")
        b.f(ws, f"{c}34", f"=({c}33-Forecast!M{f10['capital']})*(1+DCF!{c}33/100)^-10"), b.f(ws, f"{c}35", f"={c}31+{c}32+{c}34", bold=True)
        b.f(ws, f"{c}36", f"=DCF!{c}41"), b.f(ws, f"{c}37", f"={c}35-{c}36", SHARE)
    b.head(ws, 30, {"A": "Value of the operating assets by economic profit", "B": "Unit", **{c: TITLES[k].split(" (")[0] for c, k in zip("CDEF", CASES)}})
    for n, label in enumerate(("Capital in place at the start, at book value", "Present value of the profit above the cost, years 1 to 10",
                               "Value at the end of year 10 of all later profit (capital in place and new capital)", "Present value of that, less the capital then in place",
                               "Value of the operating assets by economic profit", "Value of the operating assets by the DCF", "Difference (zero when both agree)", "Value of one share by economic profit, on the day of the price",
                               "Value of one share by the DCF", "Difference, one share")):
        b.text(ws, f"A{31 + n}", label, bold=n in (4, 7)), b.text(ws, f"B{31 + n}", "$m" if n < 7 else "$")
    for c in "CDEF":
        b.f(ws, f"{c}38", f"=({c}35+DCF!{c}43+DCF!{c}44-DCF!{c}45-DCF!{c}46-DCF!{c}47-DCF!{c}48)/DCF!{c}50*(1+DCF!{c}52/100)^(DCF!{c}53/365)", SHARE, bold=True)
        b.f(ws, f"{c}39", f"=DCF!{c}54", SHARE), b.f(ws, f"{c}40", f"={c}38-{c}39", SHARE)
    # ------------------------------------------------------------------------------------------------ Multiples
    ws = b.sheet("Multiples", "Multiples: confirmed peers and the company's own past", "x = times; typed (blue): what the site has stored", (62, 13, *([14] * 10), 62), freeze=(2, 1))
    bridge = "DCF!$E$43+DCF!$E$44-DCF!$E$45-DCF!$E$46-DCF!$E$47-DCF!$E$48"
    cells = methods.multiples_sheet(b, ws, data, given("price", "base"), bridge, "DCF!$E$50")
    after = int(cells.pop("next")[0])
    newest_row = {label: NEWEST_TOP + n for n, (label, _unit, _amount) in enumerate(data["newest"])}
    if wide and all(srow.get(key) for key in ("revenue", "operating_income", "depreciation_amortisation", "net_income")) and "Shares on the cover of the annual report" in newest_row:
        w, base = wide[-1], after
        b.head(ws, base, {"A": f"The company's own multiples at the price, FY{st['columns'][-1]['fiscal_year']} figures", "B": "Unit", "C": "Amount"})
        cover_read = any(label == "Shares on the cover of the annual report" and amount is not None for label, _unit, amount in data["newest"])
        own = (("Share price", "$", f"={given('price', 'base')}", SHARE),
               ("Shares on the cover of the annual report", "m shares", f"=Reported!C{newest_row['Shares on the cover of the annual report']}", SHARE) if cover_read else
               ("Shares on the balance-sheet day, as the model counts them (the cover's count is not read)", "m shares", f"={given('share_count', 'base')}", SHARE),
               ("Market value of the shares = price x shares", "$m", f"=C{base + 1}*C{base + 2}", MONEY),
               ("+ Borrowings with finance leases", "$m", f"=Reported!C{newest_row['Borrowings with finance leases']}", MONEY),
               ("- Cash and short-term investments", "$m", f"=Reported!C{newest_row['Cash and short-term investments']}", MONEY),
               ("Enterprise value (EV), plain: market value + borrowings - cash", "$m", f"=C{base + 3}+C{base + 4}-C{base + 5}", MONEY),
               ("EV to sales", "x", f"=C{base + 6}/Reported!{w}{srow['revenue']}", SHARE),
               ("EV to EBITDA (operating income + depreciation and amortisation)", "x", f"=C{base + 6}/(Reported!{w}{srow['operating_income']}+Reported!{w}{srow['depreciation_amortisation']})", SHARE),
               ("EV to operating income", "x", f"=C{base + 6}/Reported!{w}{srow['operating_income']}", SHARE),
               ("Price to earnings = market value / net income", "x", f"=C{base + 3}/Reported!{w}{srow['net_income']}", SHARE))
        for n, (label, unit, formula, number) in enumerate(own):
            b.text(ws, f"A{base + 1 + n}", label), b.text(ws, f"B{base + 1 + n}", unit), b.f(ws, f"C{base + 1 + n}", formula, number)
        b.note(ws, base + 12, "This enterprise value is the plain one written above; the site's own measure (stage 1) may treat other lines and is not repeated here.", "E")
    # ------------------------------------------------------------------------------------------------ Sensitivity
    ws = b.sheet("Sensitivity", "Sensitivity: the value of one share, Base case", "US$ for one share", (46, 12, *([12] * 25)), freeze=(3, 0))
    if data.get("first_live"):
        ws.merge_range("A3:G3", "Both tables are live: each cell is a small valuation of its own, laid out below the tables. Base stands in table 1 in the middle row of the first column (growth for ever falls to the right), in table 2 in the middle.", b.fmt(bold=True, text_wrap=True))
    else:
        ws.merge_range("A3:G3", "Table 1 is NOT LIVE: its cells are typed results of the valuation engine for the inputs the file was made with and do not follow a changed input. "
                                "Table 2 is live.", b.fmt(bold=True, colour="#C00000", text_wrap=True))
    ws.set_row(2, 28)
    sens = data["sensitivity"]
    b.text(ws, "A5", "Table 1: cost of capital (down) by growth for ever (across), %", bold=True)
    for n, rate in enumerate([] if data.get("first_live") else sens["growth"]):
        b.typed(ws, f"{'CDEFG'[n]}6", rate, RATE)
    for m, cost in enumerate([] if data.get("first_live") else sens["cost"]):
        b.typed(ws, f"B{7 + m}", cost, RATE)
        for n, worth in enumerate(sens["rows"][m]):
            b.typed(ws, f"{'CDEFG'[n]}{7 + m}", worth, SHARE)
    if not data.get("first_live"):
        b.note(ws, 13, "Why table 1 is not live: its small valuations did not equal the engine's table when the file was made, so the engine's own figures stand here.", "G", 28)
    b.text(ws, "A16", "Table 2: revenue growth of years 1 to 5 (down) by operating margin from year 5 (across), %; LIVE", bold=True)
    b.note(ws, 17, "Each cell is a whole small valuation of its own, laid out below (one column a cell), on Base's other inputs. The middle cell is Base. "
                   "Losses of a year are carried against the profit of later years, as on Forecast.", "G", 28)
    j = lambda rid: given(rid, "base").replace("Inputs!", "Inputs!")  # noqa: E731 - Base, as the model uses it
    w, ke, forever = "WACC!$E$15", "WACC!$E$10", j("growth_forever")
    for n in range(5):
        b.f(ws, f"{'CDEFG'[n]}19", f"={j('margin')}+{2 * (n - 2)}", RATE, bold=True), b.f(ws, f"B{20 + n}", f"={j('growth')}+{2 * (n - 2)}", RATE, bold=True)
    base_w, k = w, f"DCF!$A${first}:$A${lastk}"

    def small(o: int, n: int, growth: str, margin: str, w: str, forever: str, out: str, apart: bool = False) -> None:
        """One small valuation in one column: Base's inputs with this growth, margin, cost of capital and growth for ever."""
        c = column_name(2 + n)
        b.f(ws, f"{c}{30 + o}", f"={growth}", RATE), b.f(ws, f"{c}{31 + o}", f"={margin}", RATE)
        g, m = f"{c}${30 + o}", f"{c}${31 + o}"
        for y in range(1, 11):
            before, year = j("revenue_0") if y == 1 else f"{c}{30 + o + y}", f"$B{31 + o + y}"
            revenue, ebit, opening = f"{c}{31 + o + y}", f"{c}{41 + o + y}", "" if y == 1 else f"{c}{50 + o + y}"
            b.f(ws, revenue, f"={before}*(1+IF({year}<=5,{g},{g}+({forever}-{g})*({year}-5)/5)/100)")
            b.f(ws, ebit, f"={revenue}*({j('margin_0')}+({m}-{j('margin_0')})*MIN({year},5)/5)/100")
            b.f(ws, f"{c}{51 + o + y}", f"=MAX(0,{opening}-{ebit})")  # losses carried, closing: what the year's profit has not used up
            b.f(ws, f"{c}{61 + o + y}", f"=({ebit}-MAX(0,{ebit}{'-' + opening if opening else ''})*({j('tax_start')}+({j('tax_end')}-{j('tax_start')})*({year}-1)/9)/100"
                                        f"-({revenue}-{before})/{j('sales_to_capital')})*(1+{w}/100)^-({year}-0.5)")
        b.f(ws, f"{c}{72 + o}", f"={c}{51 + o}*(1+{forever}/100)*(1-{j('tax_end')}/100)")
        last_year = f"{c}{51 + o}*(1-{j('tax_end')}/100)/({j('capital_0')}+({c}{40 + o}-{j('revenue_0')})/{j('sales_to_capital')})*100"
        lowest = f"MIN(DCF!$E$30,{last_year},{j('return_limit')})"
        b.f(ws, f"{c}{73 + o}", f"=IF(AND(COUNT({returns})>=5,DCF!$E$30>{w},{forever}>=0,{lowest}>{w}),{lowest},{w})", RATE)
        b.f(ws, f"{c}{74 + o}", f"=SUMPRODUCT({c}{72 + o}*(1+{forever}/100)^({k}-1)*(1-{forever}/({w}+({c}{73 + o}-{w})*0.5^(({k}-1)/5)))/(1+{w}/100)^{k})")
        b.f(ws, f"{c}{75 + o}", f"={c}{72 + o}*(1+{forever}/100)^{FALL_YEARS}/(1+{w}/100)^{FALL_YEARS}/({w}/100)")
        b.f(ws, f"{c}{76 + o}", f"=(SUM({c}{62 + o}:{c}{71 + o})+({c}{74 + o}+{c}{75 + o})*(1+{w}/100)^-9.5+{j('cash')}+{j('long_term_investments')}-{j('debt')}-{j('pension_deficit')}"
                                f"-{j('preferred_shares')}-{j('minority_interests')})/{j('share_count')}*(1+{ke}/100)^({j('days')}/365)", SHARE, bold=True)
        b.f(ws, out, f'=IF({forever}>={w},"left out",{c}{76 + o})' if apart else f"={c}{76 + o}", SHARE)

    def labels(o: int, title: str) -> None:
        b.text(ws, f"A{28 + o}", title, bold=True)
        for r, label in ((30, "Revenue growth, years 1 to 5, %"), (31, "Operating margin from year 5, %"), (72, "NOPAT of year 11"), (73, "Return on new capital in year 11, %"),
                         (74, "Terminal value: 200 years summed"), (75, "Terminal value: the years after those"), (76, "Value of one share on the day of the price, $")):
            b.text(ws, f"A{r + o}", label)
        for y in range(1, 11):
            for first_of, label in ((31, "Revenue"), (41, "Operating income (EBIT)"), (51, "Losses carried, closing"), (61, "Present value of the free cash flow")):
                b.text(ws, f"A{first_of + o + y}", f"{label}, year {y}"), ws.write_number(f"B{first_of + o + y}", y, b.fmt(WHOLE))

    labels(0, "The 25 small valuations of table 2 (US$ millions unless a line says otherwise)")
    for n in range(25):
        small(0, n, f"$B${20 + n // 5}", f"{'CDEFG'[n % 5]}$19", base_w, forever, f"{'CDEFG'[n % 5]}{20 + n // 5}")
    if data.get("first_live"):
        labels(52, "The 25 small valuations of table 1 (US$ millions unless a line says otherwise)")
        for n in range(5):
            b.f(ws, f"{'CDEFG'[n]}6", f"={forever}-{0.5 * n}", RATE, bold=True)
            b.f(ws, f"B{7 + n}", f"={base_w}" if n == 2 else f"=ROUND({base_w}+{0.5 * (n - 2)},2)", RATE, bold=True)
        for n in range(25):
            small(52, n, j("growth"), j("margin"), f"$B${7 + n // 5}", f"${'CDEFG'[n % 5]}$6", f"{'CDEFG'[n % 5]}{7 + n // 5}")
    field_range = any(one["id"] == "dcf_cost_and_growth" and one["low"] is not None for one in data["field"])
    if field_range:  # the nine valuations of the football field's second row, each figure moved and rounded as the calculation does it
        b.text(ws, "I5", "Table 3: cost of capital (down) by growth for ever (across), half a point down and up: the row of the football field", bold=True)
        labels(104, "The 9 small valuations of table 3 (US$ millions unless a line says otherwise)")
        for n in range(3):
            b.f(ws, f"{'JKL'[n]}6", f"={forever}" if n == 1 else f"=ROUND({forever}{'-+'[n // 2]}0.5,2)", RATE, bold=True)
            b.f(ws, f"I{7 + n}", f"={base_w}" if n == 1 else f"=ROUND({base_w}{'-+'[n // 2]}0.5,2)", RATE, bold=True)
        for n in range(9):
            small(104, n, j("growth"), j("margin"), f"$I${7 + n // 3}", f"${'JKL'[n % 3]}$6", f"{'JKL'[n % 3]}{7 + n // 3}", True)
        cells["dcf_cost_and_growth"] = ("MIN(Sensitivity!$J$7:$L$9)", "DCF!$E$54", "MAX(Sensitivity!$J$7:$L$9)")
    cells["dcf_cases"] = ("DCF!$D$54", "DCF!$E$54", "DCF!$F$54")
    cells["economic_profit"] = (f"'{name}'!$E$38",) * 3
    rows_all = methods.rows_of(data, cells)
    row_of_checks = methods.summary_sheet(b, summary_ws, data, rows_all, given("price", "base"), given("price_day", "base"), changed)
    where = methods.valuation_sheet(b, valuation_ws, data, rows_all, given("price", "base"), given("price_day", "base"))
    # ------------------------------------------------------------------------------------------------ Checks
    ws = b.sheet("Checks", "Checks: each says OK or shows the difference", "", (74, 8, 14, 18, 70, 14, 14), freeze=(5, 0))
    b.head(ws, 5, {"A": "Check", "B": "Unit", "C": "Result", "D": "The engine's figure", "E": "Note", "F": "Its low end", "G": "Its high end"})
    used_columns, made = [at_year[y["fiscal_year"]] for y in years if y["fiscal_year"] in at_year], set(b.formulas)

    def counted(key: str) -> int:
        return sum(1 for column in used_columns if f"Reported!{column}{srow.get(key)}" in made)

    def tied(key: str) -> str | None:
        if not counted(key):
            return None
        over = f"Reported!{used_columns[0]}{srow[key]}:{used_columns[-1]}{srow[key]}"
        return f'=IF(AND(MAX({over})<0.5,MIN({over})>-0.5),"OK",IF(MAX({over})>-MIN({over}),MAX({over}),MIN({over})))'

    checks: list[tuple[str, str, str | None, Any, str]] = [
        (f"{one[2]}: {one[1]} years", "$m", one[0], None, "The fiscal years the valuation uses; the figure is the largest difference of a year. Older years have the same check line on Reported. A difference can be real: a later report "
                                                        "gave one line of a year again (Reported names such years), or cash moved to assets held for sale.") for one in (
            (tied("balance_check"), counted("balance_check"), "Balance sheet: assets = liabilities + equity"),
            (tied("flow_check"), counted("flow_check"), "Cash flow: the three flows and the exchange effect = the reported change in cash"),
            (tied("closing_check"), counted("closing_check"), "Cash flow: opening cash + change = closing cash, where the year before is there"))]
    for c, case in zip("CDEF", CASES):
        checks.append((f"DCF = economic profit, {TITLES[case].split(' (')[0]}", "$m", f"=IF(ABS('{name}'!{c}37)<0.005,\"OK\",'{name}'!{c}37)", None, "Value of the operating assets, both ways"))
    for c, case in zip("DEF", ("bear", "base", "bull")):
        checks.append((f"The file = the engine, {TITLES[case]}", "$", f"=IF(ROUND(DCF!{c}54,2)=D{{r}},\"OK\",ROUND(DCF!{c}54,2)-D{{r}})", data["engine"][case],
                       "The engine's value for the inputs the file was made with; a changed input must show a difference here"))
    ends: dict[int, tuple[float, float]] = {}
    of_field = methods.checks_of(rows_all, where, kept_one and kept_one["field"])
    for one in of_field:  # the ends of a range that runs from Bear to Bull are its lowest and its highest case
        if not one["both"]:
            checks.append((one["label"], "$", None, one["middle"], "Only one of the two has a value here: the calculation has changed since the valuation was kept"))
            continue
        ends[len(checks)] = (one["low"], one["high"])
        over3 = f"Valuation!D{one['row']}:F{one['row']}"
        checks.append((one["label"], "$", f"=IF(AND(ROUND(MIN({over3}),2)=F{{r}},ROUND(Valuation!E{one['row']},2)=D{{r}},ROUND(MAX({over3}),2)=G{{r}}),\"OK\",ROUND(Valuation!E{one['row']},2)-D{{r}})",
                       one["middle"], "The low end, the middle and the high end as the site shows them; the result is the difference of the middles"))
    checks.append(("Sensitivity, table 2: the middle cell = Base", "$", "=IF(ABS(Sensitivity!E22-DCF!E54)<0.005,\"OK\",Sensitivity!E22-DCF!E54)", None, ""))
    if data.get("first_live"):
        checks.append(("Sensitivity, table 1: the cell at Base's own cost of capital and growth for ever = Base", "$", "=IF(ABS(Sensitivity!C9-DCF!E54)<0.005,\"OK\",Sensitivity!C9-DCF!E54)", None, ""))
    for sheet in ("Cover", "Summary", "Valuation", "Inputs", "Reported", "Restated", "Forecast", "WACC", "DCF", name, "Multiples", "Sensitivity"):
        # the Cover shows the result of all checks in row 13 and Summary in a row of its own: that row is left out of its own count
        own_row = {"Cover": 13, "Summary": row_of_checks}.get(sheet)
        count = "+".join(f"SUMPRODUCT(--ISERROR({q(sheet)}!{area}))" for area in ((f"A1:AZ{own_row - 1}", f"A{own_row + 1}:AZ300") if own_row else ("A1:AZ300",)))
        checks.append((f"No error cell on {sheet}", "cells", f"=IF({count}=0,\"OK\",{count})", None, ""))
    for n, (label, unit, formula, engine, note) in enumerate(checks):
        r = 6 + n
        b.text(ws, f"A{r}", label), b.text(ws, f"B{r}", unit), b.text(ws, f"E{r}", note, **wrap)
        if formula is None:
            b.text(ws, f"C{r}", "Not checked", colour="#C00000")
        else:
            b.f(ws, f"C{r}", formula.replace("{r}", str(r)), SHARE, align="right")
        if engine is not None:
            b.typed(ws, f"D{r}", engine, SHARE)
        for column, worth in zip("FG", ends.get(n, ())):
            b.typed(ws, f"{column}{r}", worth, SHARE)
    over = f"C6:C{5 + len(checks)}"
    ok, unchecked, every = f'COUNTIF({over},"OK")', f'COUNTIF({over},"Not checked")', f"ROWS({over})"  # a check that was not made is never counted as passed
    # A figure of the owner's own is no fault: the line then says so, and points below only where another check differs too.
    bear = 6 + next(n for n, one in enumerate(checks) if one[0].startswith("The file = the engine"))
    own = f"COUNTA(Inputs!F7:H{6 + len(data['inputs'])})" + "".join(f"+{part}" for part in kept)
    sites = 3 + len(of_field)  # the lines that compare the file with the site's figures: they stand together
    apart = f'({sites}-COUNTIF(C{bear}:C{bear + sites - 1},"OK"))'
    others = f"({every}-{ok}-{unchecked}-{apart})"
    named = f'IF(C{bear + 1}<>"OK","Base",IF(C{bear}="OK","Bull",IF(C{bear + 2}="OK","Bear","Bear and Bull")))'
    named = f'IF(COUNTIF(C{bear}:C{bear + 2},"OK")=3,"football field",{named})'
    b.text(ws, "A3", "Figures on Inputs changed by you"), b.f(ws, "C3", f"={own}", WHOLE)
    b.text(ws, "A4", "All checks")
    b.f(ws, "C4", f'=IF(AND(C3>0,{apart}>0),"Changed by you; the file no longer equals the site\'s "&{named}&"."&IF({others}>0," Look below: "&{others}&" of "&{every}&" differ",""),IF({ok}+{unchecked}<{every},"Look below: "&({every}-{ok}-{unchecked})&" of "&{every}&" differ",IF({unchecked}=0,"OK: all "&{every},{ok}&" of "&{every}&" OK, "&{unchecked}&" not checked")))',
        None, align="left", bold=True)
    # ------------------------------------------------------------------------------------------------ Sources
    ws = b.sheet("Sources and notes", "Sources and notes", "", (150,), freeze=(2, 0), landscape=False)
    for n, line in enumerate(data["notes"]):
        b.text(ws, f"A{4 + n}", line, bold=line.endswith(":"), **wrap)
    if results is not None:
        results.update(stored.store(b.wb))
    b.wb.close()
    return b.formulas
