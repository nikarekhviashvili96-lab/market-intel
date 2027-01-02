"use client";

// "Save as Excel", beside "Save as PDF" and in its form (2027-01-02): the server makes the file, the browser saves it under the name the server
// gave. A press while one is being made does nothing. Where there is no file, the reason stands under the button in words, until the next press.
import { useState } from "react";
import { askExcel, type ExcelOf } from "@/lib/companies/excel-ask";

const stop = (text: string) => (/[.!?]$/.test(text) ? text : `${text}.`);

function save(file: Blob, name: string) {
  const address = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = address;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(address), 60_000); // a phone may ask first and read the file later
}

export default function SaveExcelButton({ of }: { of: ExcelOf }) {
  const [making, setMaking] = useState(false);
  const [failed, setFailed] = useState<{ of: string; why: string } | null>(null);
  const what = JSON.stringify(of); // a reason belongs to the figures it was given for
  async function press() {
    if (making) return;
    setFailed(null);
    setMaking(true);
    const made = await askExcel(of);
    setMaking(false);
    if (made.ok) save(made.file, made.name);
    else setFailed({ of: what, why: made.why });
  }
  return (
    <>
      <button
        type="button"
        onClick={press}
        aria-disabled={making}
        className="inline-flex min-h-11 items-center rounded-ctl border border-ctl-border bg-ctl px-4 text-sm font-medium text-foreground hover:bg-ctl-hover aria-disabled:cursor-progress print:hidden sm:min-h-9"
        data-testid="save-excel"
        data-kept={of.kept ?? undefined}
      >
        {making ? "Making the file\u2026" : "Save as Excel"}
      </button>
      <span role="status" className="sr-only">
        {making ? "The Excel file is being made." : ""}
      </span>
      {failed?.of === what ? (
        <p role="alert" className="type-body order-last basis-full break-words text-down-text print:hidden" data-testid="save-excel-failed">
          No Excel file was made: {stop(failed.why)}
        </p>
      ) : null}
    </>
  );
}
