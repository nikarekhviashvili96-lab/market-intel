"use client";

// SPEC-0007 panel 6: what an expense ratio costs against a 0.03 % fund at 5 / 10 / 15 / 20 years, on today's value.
import { useState } from "react";
import { money, wholeMoney } from "@/lib/money-format";
import { CHEAP_FEE, feeImpact } from "@/lib/wm/simulate";
import { Field, inputClass } from "../ui";

const parse = (s: string) => {
  const n = Number(s.replace("%", "").trim());
  return Number.isFinite(n) ? n / 100 : NaN;
};

export default function FeeImpact({ start }: { start: number }) {
  const [fee, setFee] = useState("0.50");
  const [ret, setRet] = useState("7");
  const f = parse(fee);
  const r = parse(ret);
  const valid = f >= 0 && f < 0.1 && r > -0.5 && r < 0.5;
  const rows = valid ? feeImpact(start, r, f) : [];
  return (
    <div className="flex flex-col gap-4" data-testid="fee-impact">
      <div className="grid max-w-md grid-cols-2 gap-3">
        <Field label="Expense ratio, % a year">
          <input className={inputClass} inputMode="decimal" value={fee} onChange={(e) => setFee(e.target.value)} aria-invalid={!valid} />
        </Field>
        <Field label="Expected return, % a year">
          <input className={inputClass} inputMode="decimal" value={ret} onChange={(e) => setRet(e.target.value)} aria-invalid={!valid} />
        </Field>
      </div>
      {valid ? (
        <div className="overflow-x-auto">
          <table className="w-full text-xs tabular-nums sm:text-sm">
            <thead className="text-xs text-muted-foreground">
              <tr className="border-b">
                <th scope="col" className="py-2 text-left font-medium">Years</th>
                <th scope="col" className="py-2 pl-3 text-right font-medium">At {fee.trim()}%</th>
                <th scope="col" className="py-2 pl-3 text-right font-medium">At {(CHEAP_FEE * 100).toFixed(2)}%</th>
                <th scope="col" className="py-2 pl-3 text-right font-medium">Fee cost</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.years} className="border-b last:border-0">
                  <th scope="row" className="py-1.5 text-left font-normal">{row.years}</th>
                  <td className="py-1.5 pl-3 text-right">{wholeMoney(row.withFee)}</td>
                  <td className="py-1.5 pl-3 text-right">{wholeMoney(row.cheap)}</td>
                  <td className="py-1.5 pl-3 text-right font-semibold">{wholeMoney(row.cost)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-sm text-[var(--down-text)]">An expense ratio from 0 to 10 % and a return between −50 % and 50 %.</p>
      )}
      <p className="text-xs text-muted-foreground">
        From today&apos;s value {money(start)}, no contributions; each year the return is earned and the fee is taken:
        value = start × ((1 + return) × (1 − fee))^years.
      </p>
    </div>
  );
}
