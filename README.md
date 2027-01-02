# churn

An open-source, bring-your-own-agent skill pack for **code-grounded visual and property-based UI QA**—controlled chaos that agitates your UI until hidden defects separate out from the noise.

Instead of building a monolithic testing framework or wrapping LLM APIs, `churn` layers an agentic **static-analysis + vision-review** workflow on top of **[Bombadil](https://github.com/antithesishq/bombadil)** (Antithesis's autonomous UI property tester) and optional lightweight Node scripts. You bring your own coding agent and inference (Claude Code, Gemini CLI, Codex, etc.).

---

## Core Philosophy: Progressive Determinism

Most AI QA setups break down in one of two ways:
1. **Purely agentic browser loops** burn tokens clicking one tool call at a time, run slowly, and are hard to reproduce.
2. **Prematurely deterministic frameworks** force rigid schemas before you know which failure modes actually appear in real apps—shrinking what can be tested.

`churn` starts **high-scope and agentic**, delegates autonomous browser exploration to Bombadil at Rust speed ($0 tokens), and uses **extracted DOM state** to scope the vision LLM's review so it only inspects structurally distinct or high-risk frames—grounded against your source code.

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
    IN[Scope Inputs<br/>target URL, scope / PR diff, guardrails] --> S1[1. Static Analysis - Agentic<br/>Read code -> Visual Contract +<br/>minimal Bombadil extract spec]
    S1 --> S2[2. Autonomous Exploration - Deterministic<br/>bombadil browser test --headless<br/>Rust speed, $0 tokens]
    S2 --> S3[3. State-Scoped Triage - Deterministic<br/>scripts/slice-bombadil-trace.ts<br/>Deduplicate frames by extracted DOM state]
    S3 --> S4[4. Code + State Grounded Review - Agentic<br/>VLM inspects unique frames + DOM JSON<br/>against Visual Contract]
    S4 --> S5[5. Directed Tests - Agentic<br/>Short scripts prove or clear each suspect<br/>that the exploration left open]
    S5 --> S6[6. Confirmed Bug Report<br/>Bombadil --reproduce command or script + frame +<br/>implicated component]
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
- [Bombadil](https://antithesishq.github.io/bombadil/browser/2.1-installation.html) (`npm install --save-dev @antithesishq/bombadil` or native binary on macOS/Linux)
- Any coding agent with vision support (Claude Code, Gemini CLI, Codex, etc.)

### Install as a Skill
Copy or symlink this repository into your agent's skills directory (e.g. `.agents/skills/churn` or `.claude/skills/churn`), then prompt your agent:

> "Run `churn` against `http://localhost:3000/feed` focusing on my current `git diff`."

The agent will read the code, build a Visual Contract, run Bombadil with a lightweight DOM-state extractor, slice the trace down to unique logical states, review the resulting screenshots against your source code, and test the suspects that are still open with short scripts.
