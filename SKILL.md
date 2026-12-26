---
name: ui-chaos-qa
description: Agentic-first UI chaos QA combining static code analysis, flexible Playwright stress-testing, optional deterministic scripts, and code-grounded visual review. Use when verifying complex UI flows, post-refactor stability, or state-heavy components.
---

# UI Chaos QA

Stress-test a UI workflow with **maximum scope first**, using deterministic scripts as **optional accelerators**—never as constraints that limit what you can test.

## Core Principle
Your primary job is to find real visual, layout, and state-transition bugs that standard happy-path tests miss.
- **Keep scope wide:** Do not restrict yourself to simple button clicks if the workflow involves drags, keyboard navigation, rapid toggles, resize events, back/forward navigation, auth states, or messy inputs.
- **Use scripts when they help, bypass them when they box you in:** Reach for `scripts/run-chaos.mjs` and `scripts/geometry-audit.mjs` to save tokens and gain seed reproducibility when a workflow fits them cleanly. Write an ad-hoc Playwright script or drive the browser directly whenever the workflow needs something more expressive.

---

## Phase 1: Static Code Analysis & Visual Contract
Before launching a browser, inspect the target route, relevant components, and recent `git diff` (if applicable). Summarize a short **Visual Contract**:
1. **State & bounds rules:** Disabled conditions, min/max limits, mutually exclusive states (e.g., modal vs. sheet, loading vs. empty).
2. **Intentional visual behaviors:** Expected `truncate` / `line-clamp` ellipsis, responsive hiding, or skeleton loaders so you do not flag intentional styling as bugs.
3. **High-risk hypotheses:** The weird sequences, edge-case inputs, or viewport sizes most likely to break this specific UI.

---

## Phase 2: Stress-Test & Capture Artifacts
Choose the execution strategy that best covers your Phase 1 hypotheses and save all evidence to `.ui-chaos/<run-name>/`:

### Option A: Agentic / Ad-Hoc Playwright (Best for novel or complex flows)
Write a targeted Playwright script (or explore live via Playwright MCP if you need to discover selectors/states first) that tests your hypotheses across viewports, messy inputs, and chaotic interaction sequences. Ensure the run captures:
- Screenshots at meaningful state changes (`frames/`).
- Console errors and uncaught `pageerror` events.
- Full video (`video/`) and Playwright `trace.zip` when debugging complex timing issues.

### Option B: Seeded Chaos Runner (Optional Accelerator)
When the workflow cleanly maps to repeatable, eligible actions and you want fast, 100% seed-reproducible coverage at zero token cost:
1. Copy `templates/chaos-spec.template.mjs` to `.ui-chaos/spec.mjs` and populate `targetUrl`, `viewport`, `actions`, and optional `checkInvariants`.
2. Run:
   ```bash
   node scripts/run-chaos.mjs \
     --spec .ui-chaos/spec.mjs \
     --seed 42 \
     --steps 40 \
     --out .ui-chaos/run-42
   ```

You can also import `scripts/geometry-audit.mjs` (`runGeometryAudit(page)`) inside any ad-hoc Playwright script to get free overflow, broken-image, clipping, and overlap checks.

---

## Phase 3: Code-Grounded Visual Review
Read `references/visual-invariants.md`, then review the captured `frames/` and error logs against your Phase 1 **Visual Contract**.
- Distinguish **confirmed defects** from intentional CSS behavior or harmless test-data quirks.
- If a defect appears in a frame, trace it back to the exact step, DOM state, and component source file.

---

## Phase 4: Repro Report
Output a concise report containing **only confirmed defects**:
- **Repro:** Exact command, seed, or step sequence to reproduce.
- **Category:** `Runtime Error`, `Geometry`, `Visual Defect`, or `Contract Violation`.
- **Evidence:** Frame filename + what broke compared to the Phase 1 Visual Contract.
- **Likely Root Cause:** Implicated component file and line range.

### Optional Harness Note
If you hit repetitive Playwright boilerplate or burned unnecessary context inspecting redundant frames during the run, add a 1–2 line **Harness Opportunity** note at the bottom describing what could be promoted into an optional deterministic script next.
