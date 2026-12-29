# Pawlift Web Features — Implementation Reference

*Screen-by-screen behaviour of the Phase 1 build. All money references are simulated.*

## Global shell

- Sticky nav: brand mark, desktop links (Score a photo / Ledger / Shelter desk / About), persistent "Demo prototype" pill, mobile hamburger panel (Escape closes, route change closes, focus moves into panel).
- Page transitions via `AnimatePresence mode="wait"`; scroll restored per route.
- Footer: product summary, nav, integrity claims, source link, **Reset demonstration data** action behind a confirm modal, AI-portrait disclosure.
- Unknown routes render an honest 404 with working CTAs.

## 1. Home (`/`)

- Hero with the required headline/supporting copy, primary CTA "Score a photo", secondary CTA "See where support goes", on-device processing note, generated editorial portrait with a "fictional demonstration animal" caption.
- How it works — the three required steps.
- Featured animals — top three from the live animal ranking (demonstration priority positions), each with photo, name, species, shelter, need/fundability demo values, and a "Demonstration data" ribbon.
- Transparency — on-device processing; engagement estimates ≠ donations; simulated events explanation.
- Impact — statistics derived **only** from ledger actions (total simulated allocations, completed demo actions, animals supported, last activity) with an honest empty state on fresh install.

## 2. Photo scoring (`/score`)

- Uploader: drag-and-drop (with visual drag state), file picker, camera capture (getUserMedia modal with `input[capture="environment"]` fallback and permission-error messaging), "Start over" reset.
- Validation: JPEG/PNG/WebP, ≤ 8 MB, non-empty; failures surface as error toasts; accessible file input; samples (dim-cat / warm-dog) for judge use.
- Prepared preview shows dimensions of the analysis copy and states the original stays on-device.
- Progress: labelled phases (preparing → measuring → composing → done) with progress bar and `aria-live`.
- Result panel: score dial (0–100), engine + model metadata (version, truncated SHA-256, source), processing duration, model-not-connected banner with the exact reason, confidence panel (explicitly "not available in demonstration mode"), six measured diagnostics with verdict bars + weights, suggestion cards with severities, and "Create share card".
- Disclosure: "Your photograph is processed on this device. It is not uploaded for model inference." + demo-engine note.

## 3. Share card (`/share/:shareId`)

- Local PNG render (1080×1350) with brand mark, photo, animal name (if known), labelled score line, shelter line, italic message, sponsor line (when sponsor-backed), card id + simulation footer.
- Download PNG, native Web Share (file where `canShare` supports it, else link; graceful "not supported" toast), Copy link (clipboard-denial fallback shows the URL).
- Message editor (≤180 chars) that re-renders the card.
- Destination explainer: transparent default routing to the top-ranked shelter + formula; demo-score disclosure when applicable.
- Simulate boost tiers ($2/$5/$10) — pending → simulated entries linked to the card.
- Simulate sponsor share ($5) — draws down the budget; exhausted budget ⇒ visible rejection recorded in the ledger.
- **Server metadata registration** (backend mode): the card's id/score/message register with the API — never the photo; the owner's view shows the live confirmation count and sponsor attribution.
- Unknown id ⇒ honest lookup flow: in backend mode the server record (score, sponsor, confirmations) is shown with an explicit "photo stays on the owner's device" note; a bare not-found state appears only when the server has no record either.

## 4. Ledger (`/ledger`)

- Stat row: total simulated allocations, completed demo actions, pending, rejected.
- Filters (All / Owner boosts / Sponsor shares / Rejected) as `role="tab"` buttons; "Simulate a $2.00 demo boost" button creates the first entry directly from the screen.
- Desktop table (date, type + card link, destination + animal, amount labelled *simulated*, payer/action + rejection reason, status) and mobile stacked list.
- Status vocabulary section explaining pending / simulated / rejected in plain terms; empty states distinguish "no entries yet" from "filter has no matches".

## 5. Shelter desk (`/shelter`)

- Overview cards: animals in care, featured animal (name or "Not set"), sponsor budget remaining, simulated support.
- "Demonstration results" disclosure: heuristics, not Model B.
- Weekly campaign: featured-animal spotlight panel + animal ranking table (photo, name, species, age, need, fundability demo, priority, per-row *Edit* and "Set as featured" → confirm modal). Exactly one featured at a time; the featured row is highlighted and its button becomes "Current pick" (disabled).
- **Animal editor**: *Add animal* + per-row *Edit* open a validated modal form (name, species, age, shelter, need/fundability values, breed, bio) writing through the service layer in both modes; new records use the placeholder portrait — no photo upload.
- Transparent shelter ranking: rank, score, city/focus/intake note, and the four published components with weights.
- Fundraising history per shelter (amounts, entry counts, share bars) derived from the ledger; recent-events list; sponsor budget card with remaining/total and progress bar.

## 6. About (`/about`)

Ten sections with in-page chip navigation: what Pawlift does; how the model works (with the live published weight table); role of Pawpularity data (engagement-proxy framing); shelter ranking; synthetic donation disclosure; abuse prevention; on-device inference; model version & SHA-256 (**"Not connected"** state backed by the real runtime metadata, or manifest values when connected); competition notebook placeholder; repository link. An "Integrity snapshot" sidebar summarizes real/estimate/simulated/fictional/missing.

## Demonstration data architecture

- Typed seeds: 3 fictional shelters, 6 fictional animals (AI portraits), 1 fictional sponsor ($20 demo budget), empty ledger/cards, no featured animal.
- Persistence: `pwalift.demo.state.v1` in localStorage; survives refreshes; corrupt data resets with a warning; quota errors prune cards and surface a warning.
- Reset: footer action wipes and reseeds (confirm modal + toast).

## Quality gates (implemented)

- 61 tests / 13 files green; `tsc` strict clean; production build clean.
- No dead buttons: every control navigates, acts, or explains unavailability (camera denial, clipboard denial, Web Share unsupported, model not connected).
- No fake live data: impact numbers come from the ledger only; empty on fresh install.
- Responsive at 1440/1024/768/390/360; keyboard + screen-reader affordances throughout.
