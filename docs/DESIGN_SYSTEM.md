# Pawlift Design System

*The implemented token set (`tailwind.config.ts`) and component library (`src/components/ui/`).*

## Direction

A sophisticated, warm, editorial animal-welfare product: cream paper, ink text, one terracotta accent, restrained motion, serif display type paired with a precise sans. No purple AI gradients, no glassmorphism, no glow, no cartoon roundness.

## Colour tokens

| Token | Hex | Role |
| --- | --- | --- |
| `cream` | `#F6F1E8` | Primary background |
| `cream-soft` | `#FBF7EF` | Text on accent, subtle surfaces |
| `cream-deep` | `#EFE7D9` | Secondary surfaces, hovers |
| `cream-sunk` | `#E9DFCC` | Wells, progress tracks |
| `ink` | `#1C1915` | Primary text |
| `ink-soft` / `ink-muted` / `ink-faint` | `#4C463C` / `#78705F` / `#A79D8A` | Secondary → tertiary text |
| `accent` | `#9C3B2E` | Primary actions, highlights, CTAs |
| `accent-deep` | `#7C2E23` | Hover/active |
| `accent-soft` / `accent-wash` | `#F2E2DD` / `#F8EFEA` | Tinted backgrounds |
| `success` | `#336B4E` | Genuine successful states only |
| `warn` | `#8A5A19` | Demonstration/simulation labels |
| `line` / `line-strong` | `#E2D9C8` / `#CFC3AB` | Borders |
| `paper` | `#FDFAF3` | Card surfaces |

## Typography

- **Sans** — Inter Variable: interface text, 15px base, relaxed leading.
- **Display serif** — Fraunces Variable: headlines (`text-display-xl/lg/md` with fluid clamp sizes) and **all financial numerals** (with `[font-variant-numeric:tabular-nums]`).
- Scale utility classes: `text-display-xl` (2.6–4.1rem), `text-display-lg` (2–2.9rem), `text-display-md` (1.5–2rem).
- Eyebrow labels: 11px, semibold, `tracking-[0.16em]`, accent colour.

## Spacing, layout, radii, shadows

- Spacing via Tailwind's 4px scale; section rhythm `py-16`, screen padding `px-4 sm:px-6 lg:px-8`.
- Containers: `max-w-shell` (72rem), `max-w-prose` (42rem) for reading measure, `max-w-wide` reserved.
- Radii deliberately small: `rounded-md` (6px) controls, `rounded-lg` cards, `rounded-full` only badges/pills.
- Shadows: `shadow-card` (resting), `shadow-lift` (floating panels), inset highlight on primary buttons.

## Breakpoints exercised

1440 / 1024 / 768 / 390 / 360 px. Nav collapses below `md`; ledger table swaps to a stacked list below `md`; hero and score layouts stack below `lg`; impact/stat grids reflow 4→2→1.

## Components (`src/components/ui/`)

| Component | Variants / notes |
| --- | --- |
| `Button` / `ButtonLink` | `primary` (accent solid), `secondary` (outlined), `ghost`, `subtle`, `danger-quiet`; sizes `sm/md/lg`; focus-visible ring in accent; disabled states real |
| `Badge` | `neutral/accent/success/warn/muted/outline` — powers status & simulation labels |
| `Card` | `paper / cream / quiet` tones |
| `SectionHeading` | eyebrow + display title + lede, left/center |
| `EmptyState` | dashed-border, icon, title, body, action slot — used by ledger, impact, share, 404 |
| `Spinner` | labelled, `role="status"` |
| `DisclosureNote` | warm warning strip for honesty notices |
| `DemoRibbon` | persistent "Demonstration data" badge |
| `Modal` | portal + focus trap + Escape + restore focus; `AnimatePresence` lives **inside** the portal (framer-motion cannot track portal children) |
| `toast.tsx` | provider + `useToast`; info/success/warning/error; `aria-live` region, auto-dismiss, dismissible |
| `DocumentTitle` | per-page document titles |

## States coverage

- **Loading** — scoring progress phases with labelled bar; card render placeholder; spinners.
- **Empty** — ledger (with first-entry CTA), impact stats, featured-animal slot, filtered lists, 404.
- **Failure** — toasts for uploads/camera/clipboard, error boundary, graceful demo-fallback on manifest failure, storage-warning surfacing.
- **Offline/local-only** — everything except fonts/own assets works without network after load; no runtime external requests.

## Motion

Framer Motion for page transitions (fade/slide ≤ 0.22s), score dial, diagnostic bars, toasts, modal. `prefers-reduced-motion` disables animations globally in `index.css`.

## Accessibility

Skip-to-content link, `role="tablist"` ledger filters, labelled dialogs (`aria-modal`, `aria-labelledby`), keyboard-operable uploader buttons, Escape handling in nav + modal, focus-visible outlines everywhere, `aria-hidden` on decorative icons, live regions for toasts and scoring progress, tabular numerals for all figures.
