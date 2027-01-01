# Churn progress

This repository is public. Record scores and Churn defects only. Do not record names, screenshots, code or bug details from a private target app.

This file is the working log for the evaluation plan in [#3](https://github.com/JKaps11/Churn/issues/3).

## The loop

One round changes one thing in Churn.

1. **Score.** Run Churn on the exam. A new agent does the review, and it does not see the answer key.
2. **Diagnose.** For each missed bug, name the step that lost it: reach, slice or review.
3. **Change.** Fix the step that lost the most bugs. Make one change.
4. **Score again.** Keep the change only if the score improves. If not, revert it and log it.
5. **Hunt.** Run the new version on one page of the unmodified app. Reproduce each finding before you count it.
6. **Log.** Add one row to the scoreboard.

## The exam

- 10 known bugs in a pinned commit of a real app: old bugs put back, and some planted bugs. They cover the three groups in #2: runtime or logic, pure visual, and DOM against visual.
- 3 decoys: correct behavior that looks like a bug. A report of a decoy is a false alarm.
- 7 practice bugs, scored each round. 3 held-out bugs, scored each third round, to show if Churn only learned the practice bugs.
- 3 runs for each score, because exploration is random. A new database for each run. Report the mean and the spread.
- The time limit, the viewport and the review model stay the same between rounds.
- The answer key stays outside each folder that the reviewer can read, and the planted code has no telltale comments.
- A report counts only if it names the right component **and** the right symptom.

## Where a bug gets lost

| Step | Question | If the answer is no |
| :--- | :--- | :--- |
| Reach | Did a trace state show the bug? | Improve the exploration spec |
| Slice | Did the slicer keep that frame? | Improve the state signature or the slicer |
| Review | Did the reviewer report it? | Improve the Visual Contract or the review instructions |

## Scoreboard

| Round | Date | Change | Practice found (of 7) | Held-out found (of 3) | False alarms | Frames reviewed | Tokens | Real bugs confirmed | Kept? |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | 2026-12-31 | Baseline score | 7, 7, 7 | 2, 3, 2 | 1, 0, 1 | 80, 65, 101 | 402k, 541k, 384k | 7 | n/a |

Each cell gives the three runs. Tokens are the total that the harness reported for the reviewers of both pages.

## Round 1: what the baseline shows

- **The exam is too easy.** The practice score is at the maximum, so it cannot show an improvement. The next exam needs harder bugs.
- **The score is not Churn's alone.** The reviewers repaired Churn during the runs: they wrote their own extractors, filters and wait rules. A control run without Churn is necessary to show what Churn adds.
- **The pictures gave little of the evidence.** In four of the six page runs, all app screenshots showed only a part of the page. The reviewers used the DOM state and the source code instead.
- **The real result is the 7 real bugs.** They were not planted, and each one reproduces in the unmodified app. Three of them were reproduced only with a slowed server.
- The held-out bugs were also scored in this round, to get a baseline.

## Round 0: make Churn run on a real app

One 60-second run on one page, before and after the fixes. There was no exam and no review, so these numbers show reach only.

| | Before | After |
| :--- | :--- | :--- |
| Run length | Stopped after 2 s | Full 60 s |
| Trace states | 15 | 128 |
| Unique states | 1 | 9 |
| Clicks on the app | 0 | 49 |

## Churn defects

| # | Found in round | Defect | Status |
| :--- | :--- | :--- | :--- |
| 1 | 0 | The run stops with `no actions available` while the app still loads | Partly fixed: `waitForApp` covers a blank page, but 2 of 6 runs in round 1 stopped while a dialog closed |
| 2 | 0 | On a Next.js dev server, Bombadil clicks the developer tools button and not the app | Documented: test a production build |
| 3 | 0 | The slicer fails on the end record of a trace. The fixture did not show this, because it was exported with `--state 0..160` | Fixed, with tests |
| 4 | 0 | `SKILL.md` does not mention `--no-sandbox`, which some containers need for Chromium to start | Fixed |
| 5 | 0 | `npm test` fails on Node 22 | Fixed in #6, which is not on `master` yet |
| 6 | 0 | Bombadil can press buttons that send something out of the app, such as a bug report form | Fixed: `BLOCKED_CONTROLS` in the template |
| 7 | 0 | Bombadil reloads often, and 59 of 128 states had no app control on the screen | Open |
| 8 | 1 | With full Chromium, screenshots are 780x437 although the page is 1280x800 | Open: first candidate for round 2. `--chrome-variant headless-shell` gave 1280x800 in a test |
| 9 | 1 | A screenshot can be one step behind the DOM state, so the slicer pairs the wrong picture and state (6 of 6 runs) | Open |
| 10 | 1 | One violation that stays active fills the 25-frame limit and hides other unique states (4 of 6 runs) | Open |
| 11 | 1 | The default actions resize the viewport, which overrides `--width` and `--height` (4 of 6 runs) | Open |
| 12 | 1 | There is no warning when a selector in the spec never matches (2 of 6 runs) | Open |

## How the issues fit

| Issue | Part in this work |
| :--- | :--- |
| [#1](https://github.com/JKaps11/Churn/issues/1) Real-world targets | The private target app is the first one |
| [#2](https://github.com/JKaps11/Churn/issues/2) Comparison with Playwright MCP and plain Bombadil | Run at milestones, not each round: after the baseline, and when the score stops improving |
| [#3](https://github.com/JKaps11/Churn/issues/3) Evaluation plan | The rules above come from it. Its public sandbox app comes later, for results that can be published |
