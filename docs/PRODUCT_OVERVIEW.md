# Pawlift — Product Overview

*Phase 1 implementation (version `0.1.0-phase1`). This document describes what is built, not aspirations.*

## The product in one sentence

Pawlift converts a photograph of an animal into measured photo-fundability insights, and wraps that insight in a transparent, fully simulated fundraising workflow for animal shelters.

## The core journey (as implemented)

1. **Arrive** — the home page states the product plainly: *"Every photo can help a paw move forward."*
2. **Upload or photograph** — `/score` accepts drag-and-drop, the file picker, or live camera capture (getUserMedia with an `input[capture]` fallback). Files are validated (JPEG/PNG/WebP, ≤ 8 MB) and downscaled to a ≤ 1280 px working copy on-device.
3. **Analyze locally** — the scoring service runs entirely in the browser tab. No upload occurs; the interface says so in those words.
4. **Read honest insights** — a 0–100 fundability estimate with its engine labelled, six measured diagnostics (focus, exposure, contrast, subject prominence, resolution, colour balance), and concrete improvement suggestions. Without the trained model, everything is labelled as a demonstration heuristic.
5. **Create a share card** — `/share/:id` renders a 1080×1350 PNG locally from the downscaled copy. The user can download it, use the Web Share API where supported, copy a link, and edit the fundraising message.
6. **Simulate support** — boost tiers ($2 / $5 / $10) and a sponsor-backed share ($5 from a fictional demonstration sponsor) create pending ledger entries that resolve after a short demo-processor delay. Sponsor shares draw down a fixed budget; exhausted budget produces a *visible rejection*.
7. **Inspect the ledger** — `/ledger` shows totals and every entry with destination, amount, payer, status (pending / simulated / rejected) and filters.
8. **Run the shelter desk** — `/shelter` exposes the transparent shelter and animal rankings with their published component weights, the featured-animal campaign selection (exactly one at a time), fundraising history, recent events, and the demonstration sponsor budget.
9. **Verify the methodology** — `/about` documents all ten required sections, showing "Not connected" for model version/SHA-256 rather than fabricating metadata.

## Product principles

- **ML-powered fundraising product** — every screen exists to serve one measurable question (how fundable is this photo?) and one transparent answer (where does support go?).
- **On-device by default** — photos never leave the browser for inference or storage.
- **Simulation with receipts** — simulated money is always labelled, and even rejections are recorded and visible.
- **Scientific honesty** — the Pawpularity-derived score is framed as an engagement proxy; no accuracy/RMSE/correlation numbers exist anywhere in the product because none have been measured.
- **Demonstration data, clearly marked** — shelters, animals and the sponsor are fictional; the UI carries persistent "demonstration data" ribbons.

## What Phase 1 deliberately does not do

- No payment processing, transfers, or real sponsor payouts.
- No trained-model inference (adapter ready; artifact absent).
- No user accounts, authentication, or server-side storage.
- No scraping or querying of PetFinder.my — the dataset story starts with competition starter data in Phase 2.

## Next phase entry points

- Drop a model artifact + manifest into `public/models/` → the ONNX scorer activates automatically (hash-verified before execution).
- ~~Implement the `DemoDataService` interface against a backend~~ **Done (Phase 2.1):** `RemoteDemoDataService` + Express/SQLite backend with device rate limits, idempotency and perceptual-hash duplicate detection — the client auto-detects the backend and falls back to local mode offline.
- Replace `ranking.ts` heuristics with Model B outputs while keeping the published-weights explanation pattern (client/server parity is test-enforced).
