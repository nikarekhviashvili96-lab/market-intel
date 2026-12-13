// Market Intel Signal mark (SPEC-0016 REQ-1614): <SignalMark size={24} thinking={isLoading} section="georgia" />.
// From design/brand/code/SignalMark.tsx with the brief's fix: the lit cell carries its own class "lit" whatever its
// position, so the Digest marker (the centre cell) is amber. The styles are in globals.css (.mi-signal ...).
import * as React from "react";

const CELL = 7;
const GAP = 1.8;
const START = 3.7;
const RX = 1.4;
/** The 8 outer cells in clockwise order from the home cell: the thinking animation runs round them. */
const RING: [number, number][] = [[1, 2], [2, 2], [2, 1], [2, 0], [1, 0], [0, 0], [0, 1], [0, 2]];
/** Row and column (from 0) of the lit cell for each Markets section. */
export const SIGNAL_SECTIONS = {
  overview: [1, 2],
  "us-economy": [0, 0],
  georgia: [0, 1],
  news: [0, 2],
  radar: [1, 0],
  digest: [1, 1],
} as const;
export type SignalSection = keyof typeof SIGNAL_SECTIONS;

export function SignalMark({
  size = 24,
  thinking = false,
  section = "overview",
  label = "Market Intel",
  className,
}: {
  size?: number;
  thinking?: boolean;
  section?: SignalSection;
  label?: string;
  className?: string;
}) {
  const [litRow, litCol] = thinking ? SIGNAL_SECTIONS.overview : SIGNAL_SECTIONS[section];
  const cells = [];
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      const i = RING.findIndex(([rr, cc]) => rr === r && cc === c);
      const classes = ["cell", i >= 0 ? "ring" : "core", r === litRow && c === litCol ? "lit" : ""].filter(Boolean).join(" ");
      cells.push(
        <rect
          key={`${r}${c}`}
          x={START + c * (CELL + GAP)}
          y={START + r * (CELL + GAP)}
          width={CELL}
          height={CELL}
          rx={RX}
          className={classes}
          style={i >= 0 ? ({ ["--i" as string]: i } as React.CSSProperties) : undefined}
        />,
      );
    }
  }
  return (
    <svg
      className={`mi-signal${thinking ? " is-thinking" : ""}${className ? ` ${className}` : ""}`}
      viewBox="0 0 32 32"
      width={size}
      height={size}
      role="img"
      aria-label={thinking ? "Thinking" : label}
    >
      <rect x={0.5} y={0.5} width={31} height={31} rx={7} fill="#1C1C1C" stroke="#333333" />
      {cells}
    </svg>
  );
}
