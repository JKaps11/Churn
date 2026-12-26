# Real Bombadil trace: sandbox cart

A real `bombadil trace --json` export, so slicer tests run against Bombadil's actual schema instead of a guessed one (#4).

| | |
| :--- | :--- |
| Bombadil | 0.9.0 (`@antithesishq/bombadil`, linux-x64) |
| Target | `evals/sandbox/` at the commit that added this fixture |
| Spec | [`spec.ts`](spec.ts), a copy of `templates/bombadil-spec.template.ts` at that commit |
| States | 0–159 of a 525-state run (gzip keeps the 800 KB of JSONL at about 40 KB) |
| Screenshots | Only the 6 frames the slicer selects, not all 160 |

Contents of the slice: 6 unique `uiState` values, plus `noHorizontalOverflow` violated in 4 states across 2 distinct DOM states (indices 153, 154, ...). The cart's summary card gets a fixed 480px width once any quantity reaches 4, which is wider than the 390px viewport.

## Regenerate

```bash
node evals/sandbox/server.mjs &
npx bombadil browser test --headless --time-limit 20s --width 390 --height 844 \
  --output-path .churn/spike/trace.bin http://127.0.0.1:4173 templates/bombadil-spec.template.ts
npx bombadil trace .churn/spike/trace.bin --json --state 0..160 | gzip -9 -n > tests/fixtures/bombadil-0.9-sandbox-cart/trace.jsonl.gz
```

Exploration is random, so a new run gives different indices and counts. Update the expectations in `tests/slice-bombadil-trace.test.mjs` to match.
