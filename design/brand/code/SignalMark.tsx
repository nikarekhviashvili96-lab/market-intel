// Market Intel Signal mark. <SignalMark size={24} thinking={isLoading} section="georgia" />
// Needs signal-thinking.css loaded once (global stylesheet).
import * as React from "react";

const CELL = 7, GAP = 1.8, START = 3.7, RX = 1.4;
const RING: [number, number][] = [[1,2],[2,2],[2,1],[2,0],[1,0],[0,0],[0,1],[0,2]];
const SECTIONS = { overview: [1,2], "us-economy": [0,0], georgia: [0,1], news: [0,2], radar: [1,0], digest: [1,1] } as const;

export function SignalMark({ size = 24, thinking = false, section = "overview", label = "Market Intel" }:
  { size?: number; thinking?: boolean; section?: keyof typeof SECTIONS; label?: string }) {
  const [ar, ac] = thinking ? [1, 2] : SECTIONS[section];
  const cells = [];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
    const i = RING.findIndex(([rr, cc]) => rr === r && cc === c);
    const lit = r === ar && c === ac;
    cells.push(
      <rect key={`${r}${c}`} x={START + c * (CELL + GAP)} y={START + r * (CELL + GAP)} width={CELL} height={CELL} rx={RX}
        className={i >= 0 ? `ring${lit ? " home" : ""}` : "core"} fill={lit ? "#E0AC79" : "#555555"}
        style={i >= 0 ? ({ ["--i" as string]: i } as React.CSSProperties) : undefined} />
    );
  }
  return (
    <svg className={`mi-signal${thinking ? " is-thinking" : ""}`} viewBox="0 0 32 32" width={size} height={size}
      role="img" aria-label={thinking ? "Thinking" : label}>
      <rect x={0.5} y={0.5} width={31} height={31} rx={7} fill="#1C1C1C" stroke="#333333" />
      {cells}
    </svg>
  );
}
