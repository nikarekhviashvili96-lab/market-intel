# The made-up memo of an invented company, "Northvale Tools": every number in it comes from here.
PRICE = 84.00


def value(g, m, wacc=.082, s2c=2.0, rev0=8000.0, tax=.22, g_end=.03, net_debt=1500.0, shares=200.0, m0=.170):
    rev, pv, rows = rev0, 0.0, []
    for t in range(1, 11):
        gt = g if t <= 5 else g + (g_end - g) * (t - 5) / 5
        mt = m0 + (m - m0) * min(t, 5) / 5
        new = rev * (1 + gt)
        flow = new * mt * (1 - tax) - (new - rev) / s2c
        pv += flow / (1 + wacc) ** (t - .5)
        rev = new
        rows.append((t, gt, rev, mt, flow))
    last = rev * (1 + g_end) * m * (1 - tax) * (1 - g_end / wacc)
    end = last / (wacc - g_end) / (1 + wacc) ** 9.5
    firm = pv + end
    return (firm - net_debt) / shares, end / firm, firm, rows


def solve(f, low, high):
    for _ in range(80):
        mid = (low + high) / 2
        low, high = (mid, high) if f(mid) < PRICE else (low, mid)
    return low


def by_rule(series):
    """SPEC-0027 section 4b, five values: Bear the second lowest, Base the median, Bull the second highest."""
    low = sorted(series)
    return low[1], low[2], low[3]


REVENUE = [6295, 6585, 7125, 7260, 7450, 8000]  # 2020 to 2025
MARGIN = [.156, .141, .162, .178, .170]  # 2021 to 2025
GROWTH = [b / a - 1 for a, b in zip(REVENUE, REVENUE[1:])]

if __name__ == "__main__":
    cases = dict(zip(("Bear", "Base", "Bull"), zip(by_rule(GROWTH), by_rule(MARGIN)))) | {"Analyst": (.060, .170)}
    for name, (g, m) in cases.items():
        v, share, firm, rows = value(g, m)
        print(name, f"growth {g:.1%} margin {m:.1%}", round(v, 2), f"{(v / PRICE - 1) * 100:+.1f}%", "end", round(share * 100))
    g, m = cases["Base"]
    base = value(g, m)[0]
    print("interesting at", round(base * .75, 2), "| band", round(PRICE * .9, 2), round(PRICE * 1.1, 2))
    print("implied growth", round(solve(lambda x: value(x, m)[0], 0, .4) * 100, 1), "implied margin", round(solve(lambda x: value(g, x)[0], .05, .6) * 100, 1))
    print("growth", [round(x * 100, 1) for x in GROWTH], "a year", round(((REVENUE[-1] / REVENUE[0]) ** .2 - 1) * 100, 1))
    ebit = REVENUE[-1] * MARGIN[-1]
    print("debt to EBITDA, depreciation 300:", round(1500 / (ebit + 300), 1), "| firm to operating income", round((PRICE * 200 + 1500) / ebit, 1))
    at = lambda v: round(30 + (v - 42) * 7.2, 1)  # noqa: E731  the place in the chart, 42 to 142 dollars
    print("chart", {n: at(value(*c)[0]) for n, c in cases.items()}, "price", at(PRICE), "interesting", at(base * .75))
