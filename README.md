# churn

An open-source, bring-your-own-agent skill pack for **code-grounded visual and property-based UI QA**—controlled chaos that agitates your UI until hidden defects separate out from the noise.

Instead of building a monolithic testing framework or wrapping LLM APIs, `churn` lets your agent read the code, list what can go wrong, and prove or clear each suspect in a browser with short scripts that record screenshots and DOM state. A random exploration with **[Bombadil](https://github.com/antithesishq/bombadil)** (Antithesis's autonomous UI property tester) is optional. You bring your own coding agent and inference (Claude Code, Gemini CLI, Codex, etc.).

---

## Core Philosophy: Progressive Determinism

Most AI QA setups break down in one of two ways:
1. **Purely agentic browser loops** burn tokens clicking one tool call at a time, run slowly, and are hard to reproduce.
2. **Prematurely deterministic frameworks** force rigid schemas before you know which failure modes actually appear in real apps—shrinking what can be tested.

`churn` starts **high-scope and agentic**: the agent decides from your source code what to test. `scripts/directed-test.ts` does the fixed part: it waits until the page is still, records each step, and limits the page time. Measurements moved the random exploration from the default flow to an option (see [`PROGRESS.md`](PROGRESS.md)). The ladder below shows how agentic steps become scripts.

### The Determinism Ladder

| Stage | What’s Deterministic | What Stays Agentic | Goal |
| :--- | :--- | :--- | :--- |
| **1. Unconstrained Baseline** | Consistent `.churn/` artifact layout. | Reading code, defining the Visual Contract, exploring UI, judging visual defects. | Maximum scope—catch real failure modes without premature abstractions. |
| **2. Autonomous Exploration** | **Bombadil** (`bombadil browser test`) handles clicking, typing, DOM-mutation waiting, screenshots, replay (`--reproduce`), and shrinking. | Scoping the run, writing minimal `extract()` state signatures, and judging visuals. | Fast, $0-token, reproducible chaos exploration. |
| **3. DOM-State Visual Slicing** | `scripts/slice-bombadil-trace.ts` collapses hundreds of trace states into 1 representative frame per unique DOM state (plus all violations). | Comparing each unique frame + DOM JSON against the static Visual Contract. | Eliminate token waste on redundant screenshots and catch DOM-to-visual contradictions. |
| **4. Proven Abstractions** | Custom Bombadil temporal properties (`always`, `eventually`) and targeted geometry checks promoted from real bugs. | Novel edge-case discovery, intent-vs-bug judgment, and root-cause mapping. | Harden only the rules proven to generalize across real runs. |

---

## Architecture Overview

See [`docs/agent-flow.md`](docs/agent-flow.md) for the full living workflow diagram and Scope Input Contract.

```mermaid
flowchart TD
    IN[Scope Inputs<br/>target URL, scope / PR diff, guardrails] --> S1[1. Static Analysis - Agentic<br/>Read code -> Visual Contract +<br/>list of suspects]
    S1 --> S5[2. Directed Tests - Agentic<br/>Short scripts on scripts/directed-test.ts<br/>prove or clear each suspect]
    S1 -.->|optional| S2[Random Exploration - Deterministic<br/>bombadil browser test]
    S2 -.-> S3[State-Scoped Triage - Deterministic<br/>scripts/slice-bombadil-trace.ts]
    S3 -.-> S4[Frame Review - Agentic]
    S4 -.-> S5
    S5 --> S6[3. Confirmed Bug Report<br/>script and step + screenshot + DOM state +<br/>implicated component]
```

---

## Repository Structure

```text
churn/
├── SKILL.md                             # Agentic-first QA workflow
├── docs/
│   └── agent-flow.md                    # Living step-by-step agent flow + Scope Input Contract
├── references/
│   └── visual-invariants.md             # High-signal defect taxonomy (anti-nitpick guide)
├── scripts/
│   ├── slice-bombadil-trace.ts         # Exports Bombadil trace & deduplicates frames by DOM state
│   ├── directed-test.ts                # Opens the app for a short script; records each step, limits page time
│   └── geometry-audit.ts               # Optional browser-side geometry check for ad-hoc Playwright runs
├── templates/
│   └── bombadil-spec.template.ts        # Minimal Bombadil spec with VLM-scoping extract()
├── evals/
│   └── sandbox/                         # Local zero-dep target app for evals (`npm run sandbox`)
└── tests/
    ├── fixtures/                        # Real Bombadil trace exports
    └── *.test.ts                        # `npm test` (set CHROME to include the browser tests)
```

---

## Quickstart

### Prerequisites
- Node.js 22.18+ (runs the `.ts` scripts directly; no build step)
- A `chrome-headless-shell` binary (`npx playwright install chromium-headless-shell`)
- Optional, for the random exploration: [Bombadil](https://antithesishq.github.io/bombadil/browser/2.1-installation.html) (`npm install --save-dev @antithesishq/bombadil` or native binary on macOS/Linux)
- Any coding agent with vision support (Claude Code, Gemini CLI, Codex, etc.)

### Install as a Skill
Copy or symlink this repository into your agent's skills directory (e.g. `.agents/skills/churn` or `.claude/skills/churn`), run `npm install` in it, then prompt your agent:

> "Run `churn` against `http://localhost:3000/feed` focusing on my current `git diff`."

The agent will read the code, build a Visual Contract and a list of suspects, test them with short scripts, and report only the defects that a screenshot, the DOM state or a browser error shows.
