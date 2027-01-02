"""Every sentence the engine can say, in one place, so that the owner can read them all.

PART ONE holds the sentences whose words SPEC-0027 fixes. PART TWO holds the sentences the specification asks for
without giving their words: they were written by the builder and wait for the owner's eye. A word in braces is a
slot filled by code; no sentence comes from an AI model.
"""
from __future__ import annotations

# ============================================================================== PART ONE: the specification's words
# §4a
FINANCIAL = ("A bank's debt is its raw material, not its financing, so a cost of all capital has no meaning here; "
             "it comes with the banks' method.")
# §4m, the table: hard refusals
NOT_AN_INPUT = "{id} is not an input."
REVENUE_FALL = "Revenue cannot fall by 100% or more in a year."
SALES_TO_CAPITAL = "Sales to capital must be above zero."
COST_ABOVE_ZERO = "The cost of capital must be above zero."
BETA_BELOW_ZERO = "A beta below zero is not accepted: it would say the shares rise when the market falls, for ever."
RELEVER = "The debt weight for beta must be below 100%: with no equity left, beta has no value."
WEIGHTS = "The weights of debt and equity add up to {sum}%, not 100%."
GROWTH_FOREVER = ("Growth for ever of {g}% is at or above the cost of capital of {w}%: the value would be without "
                  "limit. Lower the growth or raise the cost of capital.")
RETURN_ZERO = ("With a return on new capital of 0% the investment that growth needs has no value: set a return, or "
               "a growth for ever of 0%.")
SHARES_ABOVE_ZERO = "The number of shares must be above zero."
# §4m, the table: warnings with their own words
MARGIN_WHOLE = "Operating profit would be the whole of revenue or more."
BORROW_BELOW = "The company would borrow below the risk-free rate."
RETURN_BELOW_GROWTH = ("A return of {r}% does not pay for growth of {g}%: the firm would invest more than it earns, "
                       "for ever.")
# §4m, rules 2 and 4, and "What each change did"
DIRECT_LINE = ("The cost of capital is set directly at {x}%. The parts below do not make it; they would give {y}%. "
               "Their cost of equity, {k}%, still carries the value from the balance-sheet day to the day of the price, "
               "as it does when the cost of capital is not set directly.")
SET_APART = ("Beta is given the debt of a company with {a}% debt; the cost of capital is weighted with {b}% debt. "
             "You set them apart.")
EFFECTS_LINE = "The single effects need not add up to the total: the assumptions work on each other."
# §4f, step 12 (the specification gives the words and asks for "both counts and their days", added after the colon)
SPLIT = ("the number of shares changed by a factor of {n} after the balance-sheet day (a split, or a very large "
         "issue): {a} on {a_day}, {b} on {b_day}")
# §4f step 3, §4g, REQ-2714
NOT_COUNTED_INVESTMENTS = "long-term investments are not counted"
NO_PRICE = "no stored price"
MISSING = "{name} is missing"
# §4e: when the three values do not come out in the order Bear, Base, Bull
ORDER_LOSS = "More revenue at a loss costs cash, so faster growth lowers the value here"
ORDER_RETURN = "Each new dollar of capital earns {x}% against a cost of {y}%, so faster growth lowers the value here"
ORDER_NEITHER = ("The values follow the assumptions above; the forecast under Assumptions shows year by year where "
                 "they part.")
# §4g, what the price implies (revenue growth; the specification gives no form for the margin). Every rate is the average over the years
IMPLIED_ONE = ("At {price} dollars the price needs revenue to grow {x}% a year for {n} years, to {k} times today's, the other assumptions "
               "unchanged; Base gives {base}% a year, {base_k} times.")
IMPLIED_NONE = "No growth within the limits explains this price."
# no full stop is in the form, as in the two others: the page sets it
IMPLIED_UNKNOWN_BETWEEN = "{count} paths of growth give today's price with the other assumptions at Base: {list} a year over {n} years"
# after any of the forms, where the years typed leave the search no end it can reach (`MOST_STEPS`)
IMPLIED_UP_TO = " With these years typed, only paths up to an average of {high}% a year were tried."
IMPLIED_SEVERAL = ("{count} paths of growth give today's price with the other assumptions at Base: {list} a year over {n} years. Between "
                   "them our value is {side} the price")
# §4m, the table, `growth`: what stands beside its slider, and the second sentence of its reason
GROWTH_LINE = "{years} \u00b7 years 1 to {m} on average: {d}%"
GROWTH_WHY = "Each year growth keeps seven tenths of its distance to the growth for ever ({g}%)."
# REQ-2758, §4b: the one line for a steady company. It changes no value
STEADY = ("Growth here has been steady: the five yearly rates lie at most 10 points apart, and the start is at least 3%. If growth kept "
          "nine tenths of its distance to the growth for ever each year, in place of seven, Base would be {v} in place of {w}; a test "
          "did not prove the slower fading better, so Base stays as it is.")
# §4i, "Why they differ", against peer multiples; the number of forecast years is filled in, ten in a real valuation
PEERS_WHY = ("The peers' multiple values this year's profit; the DCF values {n} years of forecast. At the peers' "
             "median multiple the price of this company would imply revenue growth of {x}% a year over {n} years (Base: {y}%).")
PEERS_WHY_NONE = ("The peers' multiple values this year's profit; the DCF values {n} years of forecast. No growth within the limits "
                  "explains the peers' multiple.")
# REQ-2735: what the range from Bear to Bull is worth, beside the three values
RANGE_OWN_PAST = "The range from Bear to Bull comes from the company's own past, and in most cases it has been too narrow."
RANGE_STAND_IN = ("Part of this range comes from the industry or the market, not from the company's own past. "
                  "Ranges made from companies' own past have been too narrow in most cases.")
RANGE_MINE = "Part of this range is your own figures. Ranges made from companies' own past have been too narrow in most cases."
# §4g, REQ-2734: the second line under the sensitivity table. It is no rule and enters no value
MARGIN_HALF = ("With a margin half way to the newest year: {m}% in place of {b}%, Base would be {v} dollars a share ({d}% against "
               "Base). Not our rule: in a test it was nearer for the first years only.")
MARGIN_HALF_NONE = "With a margin half way to the newest year: not available ({why})."
MARGIN_HALF_SAME = "With a margin half way to the newest year: {m}%, the same as Base's; nothing changes."
MARGIN_HALF_NO_BASE = "Base has no value"
# §4m, the table, `return_new_capital`: the field's sentence, case by case (§4d, rule A). {n} is the last forecast year: 10
RETURN_AT_COST = "New investment earns exactly its cost: growth after year {n} adds no value."
RETURN_FALLS = ("Starts at {r}%, the lowest of this company's own middle return of five years ({m}%), the forecast's year {n} "
                "({y}%) and the limit of 30%; the part above the cost of capital ({w}%) halves every 5 years. The 5 years and "
                "the 30% are judgements.")
RETURN_FEW = ("New investment earns exactly its cost: this company has {n} yearly return{s} of its own, and the slow fall "
              "asks for five.")

# ================================================= PART TWO: written by the builder, for the owner to read and change
# the cost of capital set directly while a part is missing: the specification's line without "they would give"
DIRECT_LINE_NO_PARTS = ("The cost of capital is set directly at {x}%. The parts below do not make it, and one of them is "
                        "missing, so there is no cost of equity: the value is carried from the balance-sheet day to the "
                        "day of the price at this same {x}%.")
# §4g: why the line of the margin half way is not available, where the specification gives no words
MARGIN_HALF_NO_OWN = "this company's own margins give no middle, so a stand-in is used"
MARGIN_HALF_NO_RESULT = "the calculation has no result with this margin"
# §4d, rule A: the field's sentence where the specification names the case and not its words
RETURN_FALLS_NO_YEAR = ("Starts at {r}%, the lower of this company's own middle return of five years ({m}%) and the limit of 30%; "
                        "year {n} of the forecast opens with capital at or below zero and shows no return, so it is left out. The "
                        "part above the cost of capital ({w}%) halves every 5 years. The 5 years and the 30% are judgements.")
RETURN_FALLS_LATER = " Year {a} earns {x}%, year {b} {z}%."
RETURN_MIDDLE_NOT_ABOVE = ("New investment earns exactly its cost: the middle of this company's five yearly returns, {m}%, is "
                           "not above the cost of capital of {w}%, and the slow fall asks for that.")
RETURN_GROWTH_BELOW_ZERO = ("New investment earns exactly its cost: with growth for ever below zero the firm takes capital "
                            "out, and the slow fall is about new investment.")
RETURN_LIMIT_NOT_ABOVE = ("New investment earns exactly its cost: the limit of 30% is not above the cost of capital of {w}%, and a "
                          "return never starts below its cost and rises.")
RETURN_YEAR_NOT_ABOVE = ("New investment earns exactly its cost: year {n} of the forecast earns {y}%, no more than the cost of "
                         "capital of {w}%, and a return never starts below its cost and rises.")
# an input set combination for which no formula has a result and no sentence of the specification fits
NO_RESULT = "The calculation has no result for these inputs."
# §4f step 12: "a warning shows both counts and their days"
SHARES_CHANGED = ("The number of shares on the cover changed by more than 5% after the balance-sheet day: {a} on "
                  "{a_day}, {b} on {b_day}.")
# §4m rule 5: "a request with both and no such mark uses cost_of_debt and says so"
BOTH_DEBT_COSTS = ("Both the cost of debt and its spread are set and neither is marked as in use: the cost of debt "
                   "is used.")
# §4d and §4j: "losses still carried after year 10"
LOSSES_LEFT = "Losses of {amount} are still carried after the last forecast year; the terminal year does not use them."
# the owner's answer of 2026-12-30 to the builder's point 16: a last forecast year at a loss
TERMINAL_ON_LOSS = ("The terminal value rests on a loss: operating income of the last forecast year is {amount}, and "
                    "the formula carries it on for ever.")
# §4f step 12 with a rate at or below -100%: the power has no result
NOT_CARRIED = "The value is not carried to the day of the price: the rate is at or below \u2212100% a year."
# §4f step 6: "not taken off, with a warning"
NOT_COUNTED_PENSION = "pension and other retirement deficits are not taken off"
# §4m, the table's last column: "outside it a warning"
OUTSIDE_RANGE = "{name} of {value} is outside the sensible range of {low} to {high}."
# §4m: "below 0 the warning names the line"; "a weight below 0 is warned of"
LINE_BELOW_ZERO = "{name} is below zero: {value}."
WEIGHT_BELOW_ZERO = "The weight of {which} is below zero: {value}%."
# §4c and §4m: "within one percentage point of it, a warning"
NEAR_COST = "Growth for ever of {g}% is within one percentage point of the cost of capital of {w}%."
# §4d and §4j: the terminal value above 75% of the value of the operating assets, "with the number"
TERMINAL_SHARE = "The terminal value is {share}% of the value of the operating assets."
# §4j: operating margin of year 0 below zero
MARGIN_BELOW_ZERO = "The operating margin of year 0 is {margin}%: below zero."
# §4m rule 6: "when tax_capital and tax_end differ, one line says so with both"
TAX_RATES_DIFFER = ("The tax rate in the cost of capital is {a}%; the tax rate on operating profit in the last "
                    "forecast year and after is {b}%.")
# §4g, the sensitivity table: "a cell that breaks a limit of §4d is empty with its reason" uses GROWTH_FOREVER and
# COST_ABOVE_ZERO of part one.

# §4g with a price that has no day, or a day before the balance-sheet day: nothing is carried back silently
PRICE_WITHOUT_DAY = "The price has no day: the value is not carried to it, and no difference from the price is shown."
PRICE_DAY_BEFORE = ("The day of the price, {price_day}, is before the balance-sheet day, {balance_day}: the value is "
                    "not carried back to it, and no difference from the price is shown.")
# §4h: "the basic count is used, with a warning"; and a report whose diluted number is below its basic number
NO_DILUTION = ("The diluted and basic numbers of shares could not both be read: the count on the cover is used "
               "without the effect of options and awards.")
DILUTED_BELOW_BASIC = "The diluted number of shares, {diluted}, is below the basic number, {basic}: the count is made smaller by it."

# §4g with more than two solutions: the specification's form says "between them", which is true of two only
IMPLIED_MANY = ("{count} paths of growth give today's price with the other assumptions at Base: {list} a year over {n} years. Between "
                "the first two our value is {side} the price")
# an answer made with the hand examples' own setting of the return on new capital says so (review, 2026-12-30)
HAND_EXAMPLE_RETURN = ("The suggested return on new capital is held at {r}% by the setting of the hand examples, not "
                       "by the rule.")
# §4j: "the return on invested capital of year 10 more than twice the company's five-year median"
RETURN_TWICE_MEDIAN = ("The return on invested capital of the last forecast year, {x}%, is more than twice the "
                       "company's own median of {m}%{years}.")
RETURN_MEDIAN_YEARS = " over {n} years"
RETURN_MEDIAN_ONE_YEAR = " of one year"

# §4i, peer multiples. The first two are the specification's words (AC-2718, §4i); the others are the builder's.
PEERS_FEWER = "fewer than three peers"
PEERS_PREFERRED_MISSING = "the amount of the preferred shares is missing"
PEERS_NOT_ABOVE_ZERO = "The company's own {name} is not above zero: a multiple of it gives no value."
PEERS_NOTE = ("Independent of the forecast. From enterprise value to one share this check takes off the lines the "
              "enterprise value was built with (net debt, non-controlling and redeemable interests, preferred "
              "shares) and divides by the newest number of shares at the stored close; the forecast's value has "
              "its own bridge, counts dilution and is carried to the day of the price.")
# how the two quartiles and the median are read (the builder's rule, confirmed 2026-12-30)
PEERS_QUARTILES = ("The peers' multiples are put in order; the median and the two quartiles are read at the "
                   "half and the two quarters of the way from the lowest to the highest, on a straight line between "
                   "the two neighbouring multiples.")
# why a confirmed peer is not in a multiple's median
PEER_LEFT_NOT_ABOVE_ZERO = "multiple at or below zero"
PEER_LEFT_NONE_STORED = "no multiple stored"
# why a shown multiple has no sentence of "Why they differ"
PEERS_WHY_NO_FORECAST = "the forecast gives no value at the day of the price to compare with"
PEERS_WHY_SEVERAL = "more than one path of growth gives the peers' value with the other assumptions at Base"
PEERS_WHY_NOT_ASKED = "the searches were not asked for"
PEER_NAMES = {"ebitda": "EBITDA", "revenue": "revenue", "net_income": "net income", "net_debt": "net debt",
              "non_controlling_interests": "the amount of the non-controlling interests",
              "redeemable_interests": "the amount of the redeemable interests", "share_count": "the number of shares"}

# ---- beside the three values (owner, 2026-12-30): what Base would be if new capital kept its return, the
# assumptions behind a distance of more than 25% from the price, and a last year's sales to capital far from the
# median. They say what an assumption is and what it does to the value, never which of the two figures is right.
# {r} is the engine's return of the last forecast year on the capital at that year's START; the lab's forecast shows the same year on
# its average capital, a little lower for a growing company. The sentence names its own basis, so the two figures do not contradict.
KEEPS_RETURN = ("If new capital after year {n} kept earning the {r}% that year {n} earns on the capital at its start instead of {used}, "
                "Base would be {v} ({d}).")
KEEPS_USED = {"rule": "its cost of {m}%", "mine": "the {m}% you set", "fall": "starting at {m}% and falling to its cost",
              "setting": "the {m}% of the hand examples' setting"}
KEEPS_NO_BASE = "Base has no value per share, so there is nothing to compare this figure with."
KEEPS_FINANCIAL = "A bank or an insurer is not valued by this method, so this figure is not made."
KEEPS_NO_CAPITAL = "Year {n} of Base opens with invested capital at or below zero, so it shows no return to carry on."
KEEPS_NOT_ABOVE_ZERO = "Capital earns {r}% in year {n} of Base: not above zero, so this figure is not made."
KEEPS_BELOW_GROWTH = ("Capital earns {r}% in year {n} of Base, at or below the growth for ever of {g}%: such a "
                      "return does not pay for that growth, so this figure is not made.")
GAP_HEAD = "Why Base stands {x}% {side} the price"
GAP_HOW = ("Each assumption is changed alone, the others as Base uses them. The one that closes most of the distance "
           "stands first.")
GAP_HOW_NONE = "None of the assumptions measured, changed alone, brings the value nearer the price."
GAP_LINE = ("{name}: Base uses {a}{unit}; with {b}{unit}, {what}, the value would be {v} dollars a share, {d} "
            "dollars {more}{past}.")
GAP_PAST = ", past the price"
# the same line where Base's return is only a start (§4d, rule A)
GAP_WHAT_FALL = ("what capital earns in year {n} of Base, held for ever; Base's {a}% is only where its return starts, "
                 "before it falls to its cost")
GAP_LINE_FALL = ("{name}: Base starts at {a}{unit} and lets the part above its cost halve every 5 years; with {b}{unit} held "
                 "for ever, {what}, the value would be {v} dollars a share, {d} dollars {more}{past}.")
GAP_TYPED = "Years you typed are left as they are."
GAP_NAMES = {"return_new_capital": "The return on new capital after year {n}", "wacc_direct": "The cost of capital",
             "growth": "Revenue growth at the start", "margin": "The operating margin reached",
             "sales_to_capital": "Sales to capital"}
GAP_WHAT = {"return_new_capital": "what capital earns in year {n} of Base",
            "wacc_direct": "one point {lower}, set directly",
            "growth": "the last fiscal year's own growth",
            "margin": "the last fiscal year's own margin, in every year from now on",
            "sales_to_capital": "the last fiscal year's own figure"}
GAP_TOGETHER = "All of these together: {v} a share."
GAP_OVERLAP = "The single effects overlap, because the assumptions work on each other: they do not add up."
GAP_REACH = "{name} of about {x}% alone would give the price of ${p}; Base uses {b}%."
# growth is named by the average of its path over all forecast years: a start by itself is a number nobody can judge (§4g)
GAP_REACH_GROWTH = ("Revenue growth of about {x}% a year on average over {n} years alone would give the price of ${p}; Base gives "
                    "{b}%.")
GAP_REACH_NAMES = {"wacc_direct": "A cost of capital", "margin": "An operating margin reached",
                   "growth": "Average revenue growth over {n} years"}
GAP_REACH_NONE = ("Searched one at a time, every other assumption as in Base, none of these gives the price of ${p}: "
                  "{ranges}. Nothing outside these ranges was searched.")
GAP_REACH_RANGE = "{name} between {low}% and {high}%"
GAP_REACH_POINTS = " (three points either side of Base's)"
SALES_FAR = ("Last year's sales to capital of {l} is the {end} of this company's five years, {x}% {side} their "
             "median of {m}, which the rule takes; if {l} stood in every forecast year, Base would be {v} instead "
             "of {w} \u2014 an \u201cas if\u201d figure, not a forecast.")

# The name of each input inside a sentence of part two (§4m's table, "Name on the page", shortened).
NAMES = {
    "growth": "Revenue growth", "margin": "The operating margin reached", "sales_to_capital": "Sales to capital",
    "wacc_direct": "The cost of capital", "risk_free": "The risk-free rate", "beta_unlevered": "Beta without debt",
    "relever_debt_weight": "The debt weight for beta", "equity_premium": "The equity risk premium",
    "debt_spread": "The spread of the cost of debt", "cost_of_debt": "The cost of debt",
    "tax_capital": "The tax rate in the cost of capital", "debt_weight": "The weight of debt",
    "equity_weight": "The weight of equity", "tax_start": "The tax rate on operating profit of year 1",
    "tax_end": "The tax rate on operating profit of the last year", "growth_forever": "Growth for ever",
    "return_new_capital": "The return on new capital", "cash": "Cash and short-term investments",
    "long_term_investments": "Long-term investments", "debt": "Borrowings",
    "pension_deficit": "Pension and other retirement deficits", "preferred_shares": "Preferred shares",
    "minority_interests": "Non-controlling interests", "share_count": "The number of shares",
}

# ------------------------------------------------------------------------------- the valuation lab (lab.py)
LAB_RETURN_BASIS_SAID = ("Operating profit after tax of the year, over the mean of the invested capital at the start and at the "
                     "end of that year.")

LAB_NO_VALUE = "Base has no value of one share."
LAB_NO_CAPITAL = "The mean of the invested capital at the start and at the end of the year is not above zero."
LAB_NO_SUGGESTION = "The rules give no value of this input for that case."
LAB_TYPED = "Years of this input are typed for Base, so its slider is not what Base uses."
LAB_SAME = "Base uses this value already."
LAB_NO_PEERS = "No confirmed peers are given."
LAB_NOT_STORED = {
    "ev_to_ebit": "No EV/EBIT of the peers is stored: the site stores EV/EBITDA, EV/Sales and P/E.",
    "own_multiples": "The company's own multiples of the last five years are not in the calculation's reach: it is "
                     "handed the newest close only, not the closes of earlier years.",
    "price_range_52_weeks": "The closes of the last 52 weeks are not in the calculation's reach: it is handed the "
                            "newest close only.",
    "analyst_targets": "No analysts' targets are stored.",
}
# The table of the cost of capital against growth for ever, the bar made of it and "one input at a time" count as the slider of the
# cost of capital does (the owner, 2026-12-31): one rule, so nothing is said about a difference.
LAB_HOW = {
    "dcf_cases": "The value of one share in the Bear, Base and Bull cases; the middle is Base.",
    "dcf_cost_and_growth": "Base again with the cost of capital and growth for ever each moved by half a point up and down: the "
                           "lowest and the highest of the nine valuations; the middle is Base. Each is what the slider of the "
                           "cost of capital gives at that cost: the return on new capital after the last forecast year "
                           "follows the cost of capital unless you set that return yourself.",
    "economic_profit": "Capital in place plus the present value of the returns above its cost, the years after the forecast "
                       "included, with the same timing of the cash flows as the discounted cash flows. Under the same "
                       "assumptions the two must be equal; the difference between them is shown.",
    "peers_quartiles": "The company's own figure times the confirmed peers' multiple: lower quartile, median, upper quartile.",
    "own_multiples": "The company's own multiples of the last five years.",
    "orientation": "For orientation only: no valuation.",
    "peers_ends": "The company's own figure times the confirmed peers' multiple: with fewer than four peers, the lowest, the "
                  "median and the highest.",
}
LAB_PEER_BASIS = ("The peers' multiples as stage 1 stores them and the company's own figures of the same period; from enterprise "
              "value to one share by the lines and the share count stage 1 used at the stored close, not by the bridge and the "
              "count of the discounted cash flows.")
