# Churn Agent Flow (Living Document)

This document tracks the exact steps the `churn` QA agent takes when given a scope, explicitly tagging each step as **`Agentic`**, **`Deterministic`**, or **`Optional Script`**.

> **Maintenance Rule:** Whenever a repeated agentic step is crystallized into a deterministic script in `scripts/`, update its node label here in the same PR.

---

## 1. Scope Input Contract

Only `target` and `scope` are required. Everything else has safe defaults so the agent never stalls on missing boilerplate.

| Input | Required? | Purpose | Default if Omitted |
| :--- | :--- | :--- | :--- |
| **`target`** | Yes | Starting URL / route (e.g., `http://localhost:3000/feed`). | Infer from local dev config or ask once if unreachable. |
| **`scope`** | Yes | Feature, component directory, or `git diff` to focus on. | Uncommitted `git diff` or the target route's components. |
| **`guardrails`** | No | Off-limits URLs or destructive actions (e.g., payments, account deletion). | Stay on origin (`--allow-url` if needed); avoid destructive prod actions. |
| **`auth / setup`** | No | Cookies (`--cookie`), headers (`--header`), or local seed steps. | Unauthenticated / local dev session. |
| **`viewports`** | No | Viewport dimensions to test. | Mobile (`390x844`) and/or Desktop (`1280x800`). |
| **`time_limit`** | No | Time cap for the optional Bombadil exploration. | `30s` per viewport. |
| **`directed_limit`** | No | Page time for all directed tests together. | `90s`, or `60s` after an exploration. |
| **`execution_mode`** | No | `directed` (only directed tests), `bombadil` (random exploration first) or `ad-hoc` Playwright. | `directed`. Use `bombadil` only when the user asks for it, and `ad-hoc` when a flow requires custom Playwright orchestration. |

---

## 2. Current Agent Flow

```mermaid
flowchart TD
    IN[Scope Inputs<br/>target, scope, guardrails, auth, viewports, time_limit] --> PRE[1. Preflight & Intake - Agentic<br/>Apply defaults, confirm target URL reachable,<br/>ask ONLY if blocked by missing target/auth]

    PRE --> STATIC[2. Static Code Analysis - Agentic<br/>Read scoped components / git diff<br/>Output: Visual Contract + Suspects + Coverage list]

    STATIC --> MODE{3. Choose Exploration Engine - Agentic}

    MODE -->|bombadil: random exploration first| B1[3a. Author Minimal Bombadil Spec - Agentic<br/>Copy templates/bombadil-spec.template.ts<br/>Add lightweight extract DOM state signature]
    B1 --> B2[3b. Autonomous Exploration - Deterministic<br/>bombadil browser test --headless --time-limit<br/>Saves .churn/run/trace.bin]
    B2 --> B3[4a. DOM-State Trace Slicing - Deterministic<br/>node scripts/slice-bombadil-trace.ts<br/>1 unique frame per DOM state + all violations]

    MODE -->|directed: the default| DIRECTED

    MODE -->|Custom / Non-Bombadil Flow| P1[3c. Ad-Hoc Playwright Exploration - Agentic<br/>Drive Playwright / MCP directly for novel flows<br/>Optional: scripts/geometry-audit.ts]
    P1 --> P2[4b. Capture Artifacts - Optional Script<br/>Save frames, console/page errors, trace]

    B3 --> REVIEW[5. Code + DOM Grounded Visual Review - Agentic<br/>Inspect manifest frames + extracted DOM JSON<br/>against Visual Contract & visual-invariants.md]
    P2 --> REVIEW

    REVIEW --> DIRECTED[5a. Directed Tests - Agentic<br/>Short scripts on scripts/directed-test.ts prove or clear<br/>each open suspect, unclear frame and unreached screen]

    DIRECTED --> SHRINK{Violation Found in Bombadil?}
    SHRINK -->|Yes, optional| S1[6a. Minimize Trace - Optional Script<br/>bombadil browser shrink --headless --trace]
    SHRINK -->|No / Visual-only| REPORT
    S1 --> REPORT[6. Confirmed Bug Report - Agentic<br/>Repro command / state index, frame,<br/>DOM-vs-Visual contradiction, component file]

    REPORT --> NOTE[7. Harness Opportunity - Agentic<br/>Log repeated boilerplate or token waste<br/>as candidate to promote up Determinism Ladder]
```

---

## 3. Why DOM-State Slicing Exists (Step 4a)

Pixel-diffing alone is noisy (blinking cursors, timestamps, hover transitions), and sending every Bombadil frame to a vision model burns tokens. By extracting a compact logical state object in Bombadil's `extract()`—route, open overlay/modal, list emptiness bucket, error/loading flags—`scripts/slice-bombadil-trace.ts` collapses hundreds of transitions down to **one representative screenshot per distinct UI state** (plus every state with a property violation) and hands both the **screenshot and its extracted DOM JSON** to the vision model.
