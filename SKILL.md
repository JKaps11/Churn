---
name: churn
description: Code-grounded UI QA. Reads the code to list suspects, then proves or clears each one in a browser with short scripts that record screenshots and DOM state. Optional random exploration with Bombadil. Use when stress-testing complex UI workflows, verifying post-refactor visual stability, or hunting edge-case layout and state bugs.
---

# Churn

Test a scoped UI workflow with its source code as the guide. Read the code, list each **suspect**, and prove or clear it in a browser with a short script that records screenshots and DOM state. Report only what the evidence shows.

A random exploration with **Bombadil** is optional. It costs more, but it does steps that nobody thinks of.

See `docs/agent-flow.md` for the full living flow diagram and Scope Input Contract.

---

## Phase 1: Preflight & Scope Intake
Parse the user's request against the Scope Input Contract:
- **Required:** `target` (URL/route) and `scope` (feature, components, or `git diff`).
- **Runtime:** The scripts are TypeScript run directly by Node, so check `node --version` is 22.18 or newer.
- **Defaults:** Stay on the target origin (avoid destructive actions on non-local environments), mobile (`390x844`) or desktop (`1280x800`) viewport, and `directed_limit: 90s` of page time for the directed tests.
- **Mode:** `execution_mode: directed` is the default: skip Phases 3 and 4, and go from Phase 2 to Phase 5. `execution_mode: bombadil` does all phases, with `time_limit: 30s` for the exploration and `directed_limit: 60s`. Use it only when the user asks for it.
- **Artifacts:** Save all artifacts under `.churn/<run-name>/`.
- **Browser:** Set `CHROME` to a `chrome-headless-shell` binary. Look for it in the Playwright browser folder (`~/.cache/ms-playwright`, or `$PLAYWRIGHT_BROWSERS_PATH`), or install it with `npx playwright install chromium-headless-shell`. If Chromium does not start in a container, set `CHURN_NO_SANDBOX=1`, but only for an app you trust.
- **Build:** Test a production build when you can. A dev server adds its own controls (such as the Next.js developer tools button), and Bombadil clicks those too.
- Only ask a clarifying question if you are genuinely blocked (missing reachable URL or required auth credentials).

## Phase 2: Static Code Analysis, Visual Contract & Suspects
Before launching a browser, read the scoped components, state stores, and recent `git diff` (if applicable). Write down a concise **Visual Contract**:
1. **State & bounds rules:** Disabled conditions, min/max limits, mutually exclusive states (e.g., sheet vs. modal, loading vs. empty).
2. **Intentional visual behaviors:** Expected `truncate` / `line-clamp` ellipsis, responsive hiding, or skeleton loaders so you do not report intentional styling as bugs.
3. **DOM state dimensions to track:** The 4–8 lightweight DOM signals (route, open modal/sheet, list count bucket, error banner, disabled flags) that distinguish visually meaningful states.

While you read, write `.churn/<run-name>/suspects.md`. It has two lists:
- **Suspects:** each place where the code can do something other than what its user, its name or its comment expects. For each one, write the file and line, the steps that would show it, and the observation that would prove it or clear it. Write it down even if you are not sure: a test is cheaper than a long argument about the code.
- **Coverage:** each control, menu, dialog, form and view that the scope can show.

## Phase 3: Autonomous Exploration (only with `execution_mode: bombadil`)

### Option A: Bombadil
1. Copy `templates/bombadil-spec.template.ts` to `.churn/<run-name>/spec.ts`.
2. Customize the `uiState` `extract()` function with the DOM signals from your Visual Contract (and add any obvious temporal `always()` / `eventually()` invariants or `--allow-url` guardrails). Keep the `.named("uiState")` call and do not `export` the cell: Bombadil rejects exported extractor cells, and the slicer finds the state by that name. Only count elements that are actually rendered, and mask volatile text such as prices or timestamps, or every state looks unique.
   Then read the scoped code for controls that send something out of the app or end the session (feedback, invites, payments, log out) and add them to `BLOCKED_CONTROLS`.
3. Run Bombadil headlessly:
   ```bash
   mkdir -p .churn/<run-name>
   npx bombadil browser test \
     --chrome-variant headless-shell \
     --time-limit 30s \
     --width 390 --height 844 \
     --output-path .churn/<run-name>/trace.bin \
     <target-url> \
     .churn/<run-name>/spec.ts
   ```
   Use `headless-shell`: it draws one frame for each step, so each screenshot is full size and matches its DOM state. Full Chromium crops the screenshots and can lag one step behind. Bombadil takes the binary from `CHROME`. If you must use full Chromium, replace the variant with `--headless`, and do not trust a screenshot that contradicts its DOM state until the next frame confirms it.
   *(Pass `--cookie` or `--header` for authenticated routes, and `--allow-url` to constrain navigation boundaries. `--output-path` must be a fresh file in an existing directory. Exit code `2` means a property was violated; `1` means the run stalled or the spec failed to load. If Chromium does not start in a container (`timed out while waiting for chrome/chromium`), add `--no-sandbox`, but only for an app you trust.)*
4. Slice the trace by extracted DOM state so you only inspect unique states and violations:
   ```bash
   node scripts/slice-bombadil-trace.ts \
     --trace .churn/<run-name>/trace.bin \
     --out .churn/<run-name>/sliced
   ```
   This exports screenshots via `bombadil trace --json --screenshots` and writes `review-manifest.json` pairing each unique state's representative screenshot with its extracted DOM JSON. Each distinct violation (property + DOM state) gets its own frame, and repeats are counted in `occurrences`. If your extractor has another name, pass `--key-extractors <name>[,<name>]`. If `runError` in the manifest is not `null`, Bombadil stopped early: fix the cause and run again before you review. With `headless-shell`, `previous begin frame still pending` is a Bombadil fault and not a fault in the app: run again, and after two such stops use full Chromium.

### Option B: Ad-Hoc Playwright (Escape Hatch)
If Bombadil is unavailable or the workflow requires custom orchestration that does not fit Bombadil cleanly (multi-tab coordination, custom drag choreography, native wrappers), write a targeted ad-hoc script with `scripts/directed-test.ts` (see Phase 5) or inspect live via Playwright MCP. You may import `scripts/geometry-audit.ts` (`runGeometryAudit(page)`) for free overflow/clipping/overlap checks.

## Phase 4: Code + DOM Grounded Visual Review (only with `execution_mode: bombadil`)
Read `references/visual-invariants.md`, then inspect `.churn/<run-name>/sliced/review-manifest.json` and the selected screenshots.

For each selected frame, compare **three things together**:
1. **The rendered pixels** (screenshot)
2. **The extracted DOM state** (`domState` in the manifest)
3. **Your Phase 2 Visual Contract** (source code)

Specifically hunt for:
- Layout/clipping/overlap bugs and broken assets.
- **DOM-to-Visual contradictions** (e.g., DOM says `disabled: true` or `errorBanner: true`, but pixels do not reflect it or clip it).
- **Contract violations** (e.g., contradictory states shown simultaneously).

## Phase 5: Directed Tests
1. **Choose what to test, and in which order.** The page time ends before a long list does, so sort the suspects before you write a script:
   1. Suspects where the code already shows the wrong result and only a sequence of steps can prove it, and suspects that lose or change a user's work. No other test finds these by accident.
   2. Other suspects about a wrong state, value or message.
   3. Suspects about looks. Many of them show in the screenshots of the steps above, so look there before you write a separate test.
   4. Coverage items.

   After an exploration, leave out what the trace already proved or cleared, and add the frames from Phase 4 that you were not sure about.
2. **Write short scripts** in `.churn/<run-name>/directed/`, and run each one with `node`:
   ```ts
   import { openDirectedTest } from '../../../scripts/directed-test.ts';

   const { page, step, close } = await openDirectedTest({
     url: '<target-url>',
     runDir: '.churn/<run-name>',
     name: '01-menu',
     // Runs in the page after each step. Return the DOM facts that your suspects are about.
     observe: () => ({ menu: document.querySelector('[role=menu]')?.textContent }),
   });
   await step('open the menu', () => page.getByRole('button', { name: 'More' }).click());
   await close();
   ```
   `page` is a Playwright page. Each `step` waits until the page is still, then saves a screenshot, the observed state, and new errors in `directed/<name>/`, and prints what changed.
3. **Use the page time well.** All scripts of a run share `limitSeconds` (default 90; if your `directed_limit` is different, pass it in each script). The clock starts when the page has loaded its data. When half of the time is used, compare `suspects.md` with what you tested, and do the first untested suspects of the list next. Test several suspects in one script, and split long flows, because a script stops at its first failed step: the steps after it would only wait for a screen that is not there. The message gives the reason and the names of the controls on the page. Correct the selector, remove the steps that are done, and run the script again. Put setup clicks together in one step. If the failure itself can be the answer of the test, pass `{ mayFail: true }` as the third argument of `step`.
4. **Look at the screenshot** of each screen that you see for the first time, and review it with `references/visual-invariants.md` and your Visual Contract. Look for clipped, overlapping or broken elements, for pixels that do not agree with the DOM state, and for states that must not occur together. The DOM facts do not show what the pixels do.
5. **Mark each suspect** in `suspects.md` as proved, cleared or not tested. A failed step is most often a wrong selector, not a defect.

## Phase 6: Repro Report & Harness Note
If Bombadil caught a property violation on a long trace, optionally run `npx bombadil browser shrink --headless --trace .churn/<run-name>/trace.bin <target-url> .churn/<run-name>/spec.ts` to minimize it.

Output a concise report containing **only confirmed defects**, and list the suspects that you could not test separately:
- **Repro:** The directed script and step, or the exact `bombadil browser test --reproduce ...` command and state index.
- **Category:** `Bombadil Violation`, `DOM-vs-Visual Contradiction`, `Geometry / Layout`, or `Visual Defect`.
- **Evidence:** Screenshot filename + extracted DOM state + what contradicted the Visual Contract.
- **Likely Root Cause:** Implicated component file and line range.

If you hit repetitive boilerplate or wasted context on noisy frames during the run, add a 1–2 line **Harness Opportunity** note at the end describing what could be promoted into a deterministic script next.
