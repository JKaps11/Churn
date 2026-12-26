# ui-chaos-qa

An open-source, bring-your-own-agent skill pack for property-based and chaos UI QA. Instead of shipping a rigid testing framework or wrapping LLM APIs, `ui-chaos-qa` pairs an agentic workflow (`SKILL.md`) with optional deterministic Playwright scripts so any coding agent (Claude Code, Gemini CLI, Codex, etc.) can stress-test real UIs using your existing inference.

---

## Core Philosophy: Progressive Determinism

Most AI QA tools fail in one of two opposite ways:
1. **Purely agentic loops** burn tokens clicking buttons one tool call at a time, run slowly, and are hard to reproduce.
2. **Prematurely deterministic frameworks** lock you into rigid action schemas and narrow assertions before you even know which failure modes actually happen in real apps—shrinking test scope to fit the abstraction.

`ui-chaos-qa` starts **high-scope and agentic**, then selectively crystallizes repetitive or token-expensive steps into deterministic code **only when doing so improves efficiency and predictability without reducing what can be tested**.

### The Determinism Ladder

| Stage | What’s Deterministic | What Stays Agentic | Goal |
| :--- | :--- | :--- | :--- |
| **1. Unconstrained Baseline** | Consistent artifact folder structure. | Reading code, choosing attack vectors, driving Playwright (live or ad-hoc), and judging visuals. | Maximum scope—discover real failure modes without premature abstractions. |
| **2. Plumbing Determinism** | Artifact capture (video, Playwright trace, console/network logs, run metadata). | How the UI is exercised and what counts as a defect. | Make runs inspectable and replayable with zero scope loss. |
| **3. Efficiency Determinism** | Frame deduplication, contact-sheet stitching, trace slicing. | Test generation and visual judgment. | Cut token waste and speed up review once bottlenecks are observed. |
| **4. Proven Abstractions** | Seeded action loops, geometry audits (overflow/clipping/overlap), sequence shrinking. | Edge-case discovery, intent-vs-bug judgment, and root-cause mapping. | Harden only the checks and runners proven to generalize across real runs. |

---

## Workflow & Feedback Flow

```mermaid
flowchart TD
    A[Target Route / PR Diff] --> B[Phase 1: Static Code Analysis<br/>Agent builds Visual Contract]
    B --> C{Choose Execution Mode<br/>Preserve High Scope}

    C -->|Complex / Novel Flow| D1[Agentic Playwright<br/>Live MCP or Ad-Hoc Script]
    C -->|Repeatable State Space| D2[Optional Deterministic Runner<br/>scripts/run-chaos.mjs + seed]

    D1 --> E[Artifacts Captured<br/>Frames, Video, Trace, Console Logs]
    D2 --> E

    E --> F[Optional Deterministic Triage<br/>geometry-audit.mjs / Frame Dedup]
    F --> G[Phase 4: Code-Grounded Visual Review<br/>Agent compares frames vs. Visual Contract]
    G --> H[Confirmed Bug Report<br/>Repro + Frame + Implicated Component]

    E -.->|Spot repeated boilerplate<br/>or token waste| I[Promote to Optional Script<br/>Move up Determinism Ladder]
    I -.-> D2
```

---

## How New Deterministic Scripts Earn Their Place

A piece of the workflow should only be promoted from agentic judgment to a deterministic script when it passes three checks:
1. **Zero scope loss:** It does not prevent the agent from testing gestures, multi-step flows, or unexpected UI states.
2. **Observed friction:** Real runs showed the agent repeatedly rewriting the same boilerplate or burning tokens on redundant work (like reviewing identical screenshots).
3. **Opt-in by default:** Every script in `scripts/` remains an optional accelerator the agent can bypass whenever a workflow demands a custom approach.

---

## Repository Structure

```text
ui-chaos-qa/
├── SKILL.md                          # Agentic-first QA workflow
├── references/
│   └── visual-invariants.md          # High-signal defect taxonomy (anti-nitpick guide)
├── scripts/                          # Optional deterministic accelerators
│   ├── run-chaos.mjs                 # Seeded Playwright runner + trace/video/frame capture
│   └── geometry-audit.mjs            # Browser-side overflow, clipping, and overlap checks
└── templates/
    └── chaos-spec.template.mjs       # Optional scaffold for seeded action specs
```

---

## Quickstart

### Prerequisites
- Node.js 18+
- Playwright (`npm install -D playwright` and `npx playwright install chromium`)
- Any coding agent with vision support (Claude Code, Gemini CLI, Codex, etc.)

### Install as a Skill
Copy or symlink this repository into your agent's skills directory (for example `.agents/skills/ui-chaos-qa` or `.claude/skills/ui-chaos-qa`), then prompt your agent:

> "Run `ui-chaos-qa` against `/checkout` on `http://localhost:3000` and focus on the recent diff."

The agent will read the code, decide whether to explore ad-hoc or use the seeded runner, capture evidence under `.ui-chaos/`, and report confirmed visual or behavioral defects grounded in your source code.
