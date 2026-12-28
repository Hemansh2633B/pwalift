# Model drop-in directory (Phase 2)

This directory intentionally contains **no trained model artifacts**. The Pawlift web app
detects the model at runtime; when the artifact is absent it shows an honest
"Model not connected" state and falls back to rule-based photo diagnostics that are
always clearly labelled as a demonstration.

## How to connect the trained model (Phase 2)

1. Export the trained model from the Kaggle notebook to ONNX, e.g.
   `public/models/pawlift-fundability.onnx`.
2. Create `public/models/manifest.json` describing the model. The app validates
   every field before use:

```json
{
  "format": "onnx",
  "file": "/models/pawlift-fundability.onnx",
  "version": "1.0.0",
  "sha256": "<real SHA-256 of the ONNX file>",
  "input": {
    "name": "input",
    "width": 224,
    "height": 224,
    "layout": "NCHW",
    "norm": { "mean": [0.485, 0.456, 0.406], "std": [0.229, 0.224, 0.225] }
  },
  "output": { "name": null, "index": 0, "scale": 1, "offset": 0 },
  "notes": ["Trained on PetFinder.my Pawpularity competition data."]
}
```

3. Rebuild. `resolveScoringService()` (src/services/scoring/index.ts) picks the ONNX
   scorer automatically when the manifest loads, and the About page will display the
   model version and SHA-256 from the manifest.

Nothing else in the application needs to change: all consumers depend only on the
`FundabilityScorer` interface (src/services/scoring/types.ts).
