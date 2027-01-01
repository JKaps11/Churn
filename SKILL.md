---
name: churn
description: Agentic-first, code-grounded UI chaos QA powered by Bombadil autonomous exploration, DOM-state trace slicing, and vision LLM review. Use when stress-testing complex UI workflows, verifying post-refactor visual stability, or hunting edge-case layout and state bugs.
---

# Churn

Stress-test a scoped UI workflow with **maximum scope first**, using **Bombadil** for fast $0-token autonomous exploration and **DOM-state slicing** so your visual review focuses only on structurally distinct or high-risk frames—grounded against the source code.

See `docs/agent-flow.md` for the full living flow diagram and Scope Input Contract.

---

## Phase 1: Preflight & Scope Intake
Parse the user's request against the Scope Input Contract:
- **Required:** `target` (URL/route) and `scope` (feature, components, or `git diff`).
- **Runtime:** The scripts are TypeScript run directly by Node, so check `node --version` is 22.18 or newer.
- **Defaults:** Stay on the target origin (avoid destructive actions on non-local environments), mobile (`390x844`) or desktop (`1280x800`) viewport, `time_limit: 30s`.
- **Build:** Test a production build when you can. A dev server adds its own controls (such as the Next.js developer tools button), and Bombadil clicks those too.
- Only ask a clarifying question if you are genuinely blocked (missing reachable URL or required auth credentials).

## Phase 2: Static Code Analysis & Visual Contract
Before launching a browser, read the scoped components, state stores, and recent `git diff` (if applicable). Write down a concise **Visual Contract**:
1. **State & bounds rules:** Disabled conditions, min/max limits, mutually exclusive states (e.g., sheet vs. modal, loading vs. empty).
2. **Intentional visual behaviors:** Expected `truncate` / `line-clamp` ellipsis, responsive hiding, or skeleton loaders so you do not report intentional styling as bugs.
3. **DOM state dimensions to track:** The 4–8 lightweight DOM signals (route, open modal/sheet, list count bucket, error banner, disabled flags) that distinguish visually meaningful states.

## Phase 3: Autonomous Exploration
Save all artifacts under `.churn/<run-name>/`.

### Option A: Bombadil (Default Deterministic Explorer)
1. Copy `templates/bombadil-spec.template.ts` to `.churn/<run-name>/spec.ts`.
2. Customize the `uiState` `extract()` function with the DOM signals from your Visual Contract (and add any obvious temporal `always()` / `eventually()` invariants or `--allow-url` guardrails). Keep the `.named("uiState")` call and do not `export` the cell: Bombadil rejects exported extractor cells, and the slicer finds the state by that name. Only count elements that are actually rendered, and mask volatile text such as prices or timestamps, or every state looks unique.
   Then read the scoped code for controls that send something out of the app or end the session (feedback, invites, payments, log out) and add them to `BLOCKED_CONTROLS`.
3. Run Bombadil headlessly:
   ```bash
   mkdir -p .churn/<run-name>
   export CHROME=<path to chrome-headless-shell>
   npx bombadil browser test \
     --chrome-variant headless-shell \
     --time-limit 30s \
     --width 390 --height 844 \
     --output-path .churn/<run-name>/trace.bin \
     <target-url> \
     .churn/<run-name>/spec.ts
   ```
   Use `headless-shell`: it draws one frame for each step, so each screenshot is full size and matches its DOM state. Full Chromium crops the screenshots and can lag one step behind. Bombadil does not find the binary by itself, so set `CHROME`: look for `chrome-headless-shell` in the Playwright browser folder (`~/.cache/ms-playwright`, or `$PLAYWRIGHT_BROWSERS_PATH`), or install it with `npx playwright install chromium-headless-shell`. If you must use full Chromium, replace the variant with `--headless`, and do not trust a screenshot that contradicts its DOM state until the next frame confirms it.
   *(Pass `--cookie` or `--header` for authenticated routes, and `--allow-url` to constrain navigation boundaries. `--output-path` must be a fresh file in an existing directory. Exit code `2` means a property was violated; `1` means the run stalled or the spec failed to load. If Chromium does not start in a container (`timed out while waiting for chrome/chromium`), add `--no-sandbox`, but only for an app you trust.)*
4. Slice the trace by extracted DOM state so you only inspect unique states and violations:
   ```bash
   node scripts/slice-bombadil-trace.ts \
     --trace .churn/<run-name>/trace.bin \
     --out .churn/<run-name>/sliced
   ```
   This exports screenshots via `bombadil trace --json --screenshots` and writes `review-manifest.json` pairing each unique state's representative screenshot with its extracted DOM JSON. Each distinct violation (property + DOM state) gets its own frame, and repeats are counted in `occurrences`. If your extractor has another name, pass `--key-extractors <name>[,<name>]`. If `runError` in the manifest is not `null`, Bombadil stopped early: fix the cause and run again before you review. With `headless-shell`, `previous begin frame still pending` is a Bombadil fault and not a fault in the app: run again, and after two such stops use full Chromium.

### Option B: Ad-Hoc Playwright (Escape Hatch)
If Bombadil is unavailable or the workflow requires custom orchestration that does not fit Bombadil cleanly (multi-tab coordination, custom drag choreography, native wrappers), write a targeted ad-hoc Playwright script or inspect live via Playwright MCP. You may import `scripts/geometry-audit.ts` (`runGeometryAudit(page)`) for free overflow/clipping/overlap checks.

## Phase 4: Code + DOM Grounded Visual Review
Read `references/visual-invariants.md`, then inspect `.churn/<run-name>/sliced/review-manifest.json` and the selected screenshots.

For each selected frame, compare **three things together**:
1. **The rendered pixels** (screenshot)
2. **The extracted DOM state** (`domState` in the manifest)
3. **Your Phase 2 Visual Contract** (source code)

Specifically hunt for:
- Layout/clipping/overlap bugs and broken assets.
- **DOM-to-Visual contradictions** (e.g., DOM says `disabled: true` or `errorBanner: true`, but pixels do not reflect it or clip it).
- **Contract violations** (e.g., contradictory states shown simultaneously).

## Phase 5: Repro Report & Harness Note
If Bombadil caught a property violation on a long trace, optionally run `npx bombadil browser shrink --headless --trace .churn/<run-name>/trace.bin <target-url> .churn/<run-name>/spec.ts` to minimize it.

Output a concise report containing **only confirmed defects**:
- **Repro:** Exact `bombadil browser test --reproduce ...` command (or step sequence) and state index.
- **Category:** `Bombadil Violation`, `DOM-vs-Visual Contradiction`, `Geometry / Layout`, or `Visual Defect`.
- **Evidence:** Screenshot filename + extracted DOM state + what contradicted the Visual Contract.
- **Likely Root Cause:** Implicated component file and line range.

If you hit repetitive boilerplate or wasted context on noisy frames during the run, add a 1–2 line **Harness Opportunity** note at the end describing what could be promoted into a deterministic script next.
