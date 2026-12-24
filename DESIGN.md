# Car Experience — Design System (`DESIGN.md`)

> Synthesized from `Leonxlnx/taste-skill`, `addyosmani/agent-skills` (`frontend-ui-engineering`), `nextlevelbuilder/ui-ux-pro-max-skill`, and `VoltAgent/awesome-design-md` (`bmw/DESIGN.md`).

## 1. Visual Theme & Atmosphere
- **Archetype:** Editorial Automotive Showroom & Precision Driving Cockpit.
- **Mood:** Calm, disciplined, high-contrast dark obsidian instruments paired with warm champagne metallic accents and authentic photography.
- **Zero "AI Slop" Rule:** Never introduce purple/indigo/cyan neon gradients, generic glowing badges, emoji clutter, or repetitive uniform 2×2 / 3-up drop-shadow card grids.

## 2. Color Palette & Semantic Roles
| Token | Hex / Value | Role |
|---|---|---|
| `--canvas` | `#090c12` | Deep matte obsidian background |
| `--surface-obsidian-strong` | `rgba(10, 14, 21, 0.94)` | Modals, editorial panels, primary overlays |
| `--surface-elevated` | `#141922` | Inset reading panels, active rows |
| `--border-hairline` | `rgba(255, 255, 255, 0.11)` | Primary structural dividers (`1px`) |
| `--border-strong` | `rgba(255, 255, 255, 0.20)` | Interactive outlines & focused containers |
| `--text-primary` | `#f2f4f7` | High-contrast primary copy (ratio > 12:1) |
| `--text-secondary` | `#a8b2c0` | Supporting descriptions & secondary labels (ratio > 6:1) |
| `--text-muted` | `#768293` | Metadata & subtle captions |
| `--accent` | `#dfd3bc` | Single brand accent (warm champagne) for primary CTAs & active markers |
| `--accent-strong` | `#c9b590` | Accent hover / left editorial rule |
| `--emerald` | `#6fd9b2` | Passed state / positive check only |
| `--crimson` | `#ea6f6f` | Disqualification / warning / red signal only |

## 3. Typography Hierarchy
- **Display Serif (`--font-display`):** `'Cormorant Garamond', Georgia, serif` — reserved for hero titles and modal chapter headings.
- **UI Sans (`--font-sans`):** `'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, sans-serif` — body text (`14px`, line-height `1.55–1.6`), navigation, and plain-language instructions.
- **Instrument Mono (`--font-mono`):** `'JetBrains Mono', monospace` — numeric telemetry (`km/h`, `100/100`, steering degrees, timer) with `font-variant-numeric: tabular-nums`.

## 4. Layout, Geometry & Elevation
- **Corner Radii:** Sharp architectural hierarchy — `4px` on buttons/inputs/apertures, `6px–8px` on sheets/modals/alerts, `999px` only on compact capsule pills.
- **Structure Over Boxes:** Group content using `1px` horizontal hairlines (`border-top` / `divide-y`), clear typographic columns, and negative space rather than enclosing every item in a dark card.
- **Icons:** Crisp `1.5px`-stroke monochrome inline SVGs — never mix colored system emojis into formal UI chrome.

## 5. Accessibility & Performance Guardrails
- Minimum `44×44px` interactive hit targets for primary actions and checkboxes.
- Visible `:focus-visible` `2px` `--accent` outline on every interactive element.
- Animations stay purposeful (`180ms–320ms`) and immediately respect `@media (prefers-reduced-motion: reduce)`.
- Photographic assets are compressed (`< 200 KB`) and sized cleanly to prevent Cumulative Layout Shift (`CLS < 0.05`).
