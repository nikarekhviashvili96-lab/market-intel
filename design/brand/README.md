# Market Intel brand: Signal (v1.0, Dec 11 2026)

Locked: **Tight Signal** mark (3 x 3 grid, one amber cell) with the name in **Schibsted Grotesk SemiBold**.
Canvas: https://claude.ai/artifact/AeZpZP7LyjJu6X5yZW93ZD (rows "Signal brand").
Style source for the app: ../warm-desk/DESIGN.md.

## Files
| File | Use |
|---|---|
| `svg/mark.svg` | Mark alone (32 x 32 viewBox). Header, avatars, anywhere square. |
| `svg/logo-horizontal-on-dark.svg`, `-on-light.svg` | Mark + name, text outlined (no font needed). App header, docs, slides. |
| `svg/logo-stacked-on-dark.svg`, `-on-light.svg` | Mark + name on two lines, for square spaces. |
| `svg/section-*.svg` | Section markers: the amber cell moves to mark each section. |
| `svg/mark-thinking.svg` | Self-contained animated mark (CSS inside). |
| `code/signal-thinking.css` + `code/signal-thinking.html` | Thinking animation for plain HTML. |
| `code/SignalMark.tsx` | React component: `<SignalMark size={24} thinking={loading} section="georgia" />`. Load the CSS once. |
| `favicon.ico`, `png/favicon-16/32/48/64.png` | Browser favicons (rounded tile, transparent corners). |
| `png/apple-touch-icon.png` (180), `png/icon-192.png`, `png/icon-512.png` | App icons, full-bleed square (the OS rounds the corners). |
| `png/icon-512-maskable.png` | PWA maskable icon (grid inside the safe zone). |

## Drop-in for the app `<head>`
```html
<link rel="icon" href="/favicon.ico" sizes="48x48">
<link rel="icon" href="/brand/mark.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/brand/apple-touch-icon.png">
```
Web manifest icons: `icon-192.png` and `icon-512.png` (purpose "any"), `icon-512-maskable.png` (purpose "maskable").

## Geometry
- viewBox 32 x 32. Tile: rect 0.5,0.5 31 x 31, radius 7, fill `#1C1C1C`, 1px stroke `#333333`.
- Cells: 7 x 7, gap 1.8, radius 1.4, grid starts at 3.7. Grey `#555555`, signal `#E0AC79`.
- Home cell: row 2, column 3 (right middle).
- Section markers (row, column from 0): Overview (1,2) = home, US Economy (0,0), Georgia (0,1), News (0,2), Radar (1,0), Digest (1,1).

## Colours
| Role | Hex |
|---|---|
| Tile | `#1C1C1C` |
| Tile edge | `#333333` |
| Grid | `#555555` |
| Signal amber | `#E0AC79` |
| Name on dark | `#E6E6E6` (second line `#ABABAB`) |
| Name on light | `#1F1F22` (second line `#55555A`) |

The mark keeps its dark tile on both themes; only the name changes colour.

## Clear space and minimum size
- Clear space on every side: one grid cell (7/32 of the mark height).
- Minimum: mark 16 px; horizontal logo 20 px tall; stacked logo 32 px tall.

## Thinking animation
- While the app works, add `is-thinking` to the `.mi-signal` svg. The amber cell runs clockwise round the 8 outer cells, one step every 150 ms (1.2 s a lap), with a short trail. Remove the class and it settles back in the home cell.
- `prefers-reduced-motion: reduce`: no travel; the home cell breathes slowly (opacity 1 to 0.45, 1.6 s).
- For long jobs you can slow it: set `animation-duration: 2.4s` and step 300 ms.
- Give it `aria-label="Thinking"` (the component does), and keep a text status nearby for screen readers.

## Don't
- Recolour the amber cell or the tile; add glows, gradients or shadows; rotate or skew the mark.
- Move the amber cell in the logo itself (moving it is reserved for section markers and the animation).
- Put the mark on a busy photo; use the dark tile on a plain surface.

Fonts: Schibsted Grotesk (logo, UI), Newsreader (light-theme headings), Red Hat Mono (dark theme). All on Google Fonts, open licence.
