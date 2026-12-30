"use client";

// A row of a table that opens to the rows it is made of. The rows come with the page; opening asks nothing of anybody.
import { useState } from "react";

/** `cells`: the row's other cells; `parts`: the rows under it. */
export default function OpenRow({ name, cells, parts, row, head }: { name: string; cells: React.ReactNode; parts: React.ReactNode; /** The look of the row and of its name's cell. */ row: string; head: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <tr role="row" className={row} data-row={name}>
        <th role="rowheader" scope="row" className={head}>
          <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="inline-flex min-h-11 items-center gap-2 text-left font-medium hover:underline hover:decoration-ctl-border hover:underline-offset-4 sm:min-h-9">
            {name}
            <span aria-hidden="true" className={`inline-block w-3 text-center text-ink-2 ${open ? "rotate-90" : ""}`}>›</span>
          </button>
        </th>
        {cells}
      </tr>
      {open ? parts : null}
    </>
  );
}
