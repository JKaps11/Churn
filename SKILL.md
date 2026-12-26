---
name: ui-chaos-qa
description: Run seeded, property-based UI chaos tests with Playwright, deterministic geometry audits, and code-grounded visual review. Use when verifying complex UI flows, post-refactor visual stability, or state-heavy components.
---

# UI Chaos QA

Test a scoped UI workflow by separating **deterministic execution** (Playwright + seeded JS) from **visual judgment** (your vision pass grounded in static code analysis).

## Phase 1: Static Analysis & Visual Contract
Before opening a browser, read the target route, components, and recent `git diff` (if applicable). Write down a short **Visual Contract**:
1. **Valid bounds & states:** Disabled conditions, min/max values, modal/sheet exclusivity rules.
2. **Intentional visual behaviors:** Expected text truncation (`truncate`, `line-clamp`), responsive collapses, or loading placeholders (so you do not flag them as bugs later).
3. **Eligible actions:** The exact user interactions to test (buttons, inputs, toggles, navigation) and when each action is eligible (`isEligible`).

## Phase 2: Generate the Chaos Spec
Copy `templates/chaos-spec.template.mjs` to a temporary file (e.g., `.ui-chaos/spec.mjs`) and fill in:
- `targetUrl` and `viewports` (default: desktop + mobile).
- `actions`: Each action needs a descriptive `name`, an `isEligible(page)` check, and a `perform(page, random)` function.
- `invariants`: Optional DOM assertions that must hold after every step.

If you are unsure of selectors, inspect the live page once (or read component `data-testid` / ARIA roles) before finalizing the spec.

## Phase 3: Run Deterministically ($0 Tokens)
Execute the runner with an explicit seed so every failure is 100% replayable:

```bash
node scripts/run-chaos.mjs \
  --spec .ui-chaos/spec.mjs \
  --seed 42 \
  --steps 40 \
  --out .ui-chaos/run-42
```

This outputs:
- `report.json` — Action log, console/page errors, and deterministic geometry violations.
- `frames/` — Deduplicated PNG screenshots captured only when the visual state actually changed.
- `video/` & `trace.zip` — Full recording and Playwright trace for human debugging.

## Phase 4: Visual Judgment & Repro Report
Read `references/visual-invariants.md`, then inspect `report.json` and the deduplicated PNGs in `frames/` against your Phase 1 **Visual Contract**.

Output a concise report containing ONLY confirmed defects:
- **Seed & Step:** Exact command and step number to reproduce.
- **Category:** `Console/Runtime`, `Geometry`, `Visual Defect`, or `Contract Violation`.
- **Evidence:** Frame filename + what broke vs. what the code contract specifies.
- **Likely Root Cause:** Implicated component file and line range.
