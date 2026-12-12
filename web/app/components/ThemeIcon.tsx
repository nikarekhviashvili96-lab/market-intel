// The Radar themes' icons (SPEC-0013 REQ-1304): small line drawings in the theme's colour, always beside the theme's
// name (the colour and the icon are never the only way to tell a theme). Decorative: hidden from screen readers.
import type { ThemeIcon as IconName } from "@/lib/radar-theme";

const PATHS: Record<IconName, string> = {
  // a rising line on an axis: rates and the economy
  rate: "M3 20h18M5 16l4-5 4 3 6-8",
  // a shield: capital and stability
  shield: "M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6l7-3z",
  // a ring with four bands: resolution
  lifebuoy: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zm0 5a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM5.6 5.6l3.6 3.6m5.6 5.6l3.6 3.6m0-12.8l-3.6 3.6m-5.6 5.6l-3.6 3.6",
  // a coin with a slash: crypto
  coin: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM10 8h3a2 2 0 0 1 0 4h-3m0 0h3.5a2 2 0 0 1 0 4H10m0-8v8m1-10v2m0 8v2",
  // a four-point spark: AI
  spark: "M12 3l1.8 5.4L19 10l-5.2 1.6L12 17l-1.8-5.4L5 10l5.2-1.6L12 3zM19 16l.8 2.2L22 19l-2.2.8L19 22l-.8-2.2L16 19l2.2-.8L19 16z",
  // a leaf: climate
  leaf: "M5 19c0-8 5-13 15-14-1 10-6 15-14 15M5 19l7-7",
  // a card: payments
  card: "M3 6h18v12H3zM3 10h18M7 15h4",
  // an eye: supervision
  eye: "M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12zm10-3a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
  dot: "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
};

export default function ThemeIcon({ icon, color, size = 16 }: { icon: IconName; color: string; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke={color}
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="shrink-0"
    >
      <path d={PATHS[icon]} />
    </svg>
  );
}
