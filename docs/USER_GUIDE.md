# Pawlift User Guide

*A walkthrough for visitors, judges and shelter staff. Everything below describes the application as it works today (Phase 2).*

## First, the honest framing

Pawlift is a **competition prototype**. Photographs are processed entirely on your device. Every fundraising amount is **simulated** — clearly labelled, never presented as money received. Shelters, animals and the sponsor are fictional demonstrations. When you see "Demonstration" labels, that is the product being truthful, not unfinished work.

## For visitors & judges

### 1. Score a photo (`/score`)
1. Drag a photo in, pick a file, use your camera, or click one of the two sample photos.
2. Rules: JPEG/PNG/WebP, up to 8 MB. Your photo is resized locally and **never uploaded** — the page states this in those words.
3. Press **Run analysis**. A few moments later you get:
   - a 0–100 fundability estimate with its source labelled (demonstration heuristic until the trained model connects),
   - six measured diagnostics (focus, exposure, contrast, subject prominence, resolution, colour balance) — real measurements of your photo,
   - concrete suggestions ("move toward a window", "focus on the eyes"…).
4. Press **Create share card** to continue.

### 2. Share the result (`/share/PWL-XXXXXX`)
- The card is rendered on your device as a 1080×1350 PNG — **Download PNG**, **Share…** (native share where the browser supports it), or **Copy link**.
- Edit the fundraising message (≤180 chars); the card re-renders.
- **Simulate a boost** ($2 / $5 / $10): creates a pending ledger entry routed to the top-ranked shelter under a published formula, then flips to *simulated*. It is not real money and is never shown as such.
- **Simulate a sponsor share** ($5): draws down the fictional sponsor's demo budget. When the budget is empty, further shares are *rejected* — and the rejection stays visible in the ledger.
- Note: share links resolve on **your** device (cards are stored locally by design); other devices see an honest explanation.

### 3. Follow the money (`/ledger`)
Every simulated action lands here: amount (marked *simulated*), destination, payer, status (**Pending → Simulated**, or **Rejected** with a reason), timestamps and filters. Totals are derived only from actions performed on your device — nothing is manufactured.

### 4. Shelter desk (`/shelter`)
- Overview, the weekly **featured animal** (exactly one at a time — use *Set as featured*), the transparent animal and shelter rankings with each component's weight, per-shelter fundraising history, recent events and the sponsor budget.
- **Animal records**: *Add animal* opens the editor (name, species, age in months, shelter, need score, fundability demo value, optional breed/bio). Every row also has an *Edit* button. Validation errors show inline and the dialog stays open; writes go through the same service layer in both offline (local) and connected (backend) modes. New records use a shared placeholder portrait — there is no photo upload.
- All rankings are labelled demonstration results until the prioritization model connects. `fundabilityDemo` is an engagement proxy you type in for the demonstration — never a real adoptability prediction.

### 5. Trust but verify (`/about`)
The methodology page documents what is real (on-device measurements), what is estimated (fundability score), what is simulated (all money), what is fictional (shelters/animals), and what is missing (trained model, payments, notebook link) — including the published scoring weights and the abuse-control limits.

## For developers

```bash
npm install
npm run server:dev   # terminal 1 — API + SQLite on :8787
npm run dev          # terminal 2 — web app on :5173 (proxies /api)
npm test             # 108+ tests
npm run build && npm start   # production single-service run on :8787
```

Deployment (Docker/Fly/Render, env vars, CSP): `docs/DEPLOYMENT.md`. API: `docs/API.md`. Database: `docs/DATABASE.md`.

## Troubleshooting

| Symptom | Meaning | What to do |
| --- | --- | --- |
| "Rate limit reached — try again in Xs" | The device hit a demo abuse-control limit | Wait the stated time; the ledger was **not** modified |
| "Sponsor share rejected — budget exhausted" | The $20 demo budget ran out | Reset demonstration data (footer) or simulate a boost instead |
| Share card "not found" on another device | Cards are intentionally device-local | Open the link on the creating device |
| "Model not connected" banner | No trained artifact in this deployment | Expected — scores are labelled demonstration heuristics |
| Ledger empty after refresh in static-only hosting | Local storage cleared or blocked | Check browser settings; use the ledger's "Simulate a demo boost" to reseed activity |
