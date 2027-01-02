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

- 10 known bugs in a pinned commit of a real app. Exam v1 (round 1) was too easy. Exam v2 (from round 2) has harder bugs: the cause is often outside the reviewed folder, or the bug needs special data or a sequence of steps. Scores of different exams cannot be compared.
- The bugs are old bugs put back, and planted bugs. They cover the three groups in #2: runtime or logic, pure visual, and DOM against visual.
- Decoys (3 in v1, 5 in v2): correct behavior that looks like a bug. A report of a decoy is a false alarm.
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

| Round | Exam | Change | Practice found (of 7) | Held-out found (of 3) | False alarms | Real bugs found in each run | Output tokens | Kept? |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | v1 | Baseline score | 7, 7, 7 | 2, 3, 2 | 1, 0, 1 | 2 to 4 | 88k, 73k, 87k | n/a |
| 2 | v2 | Full-size screenshots, and no navigation while the app loads | 6, 5, 5 | 1, 1, 1 | 0, 1, 0 | 6, 8, 7 | 109k, 115k, 96k | Yes, see below |
| 2 | v2 | Control: the same reviewer **without Churn** | 6, 7, 6 | 3, 2, 2 | 0, 0, 0 | 12, 16, 15 | 68k, 75k, 73k | n/a |
| 3 | v2 | Directed tests of suspects from the code; 30 s exploration and 60 s directed tests | 7, 7, 6 | 2, 2, 2 | 0, 0, 0 | 15, 16, 11 | 94k, 94k, 95k | Yes, see below |
| 4 | v2 | No exploration: 90 s of directed tests | 6, 6, 7 | 3, 3, 3 | 0, 0, 0 | 10, 14, 15 | 76k, 80k, 81k | As an option, not as the default |
| 5 | v2 | A directed script stops at its first failed step and says why (no exploration) | 6, 7, 7 | 3, 3, 3 | 0, 0, 0 | 16, 12, 11 | 78k, 71k, 71k | Yes. The default did not change, see below |
| 6 | v3 | None: Churn as it was after round 5, on new bugs and new pages | 6, 6, 6 | 3, 3, 3 | 0, 0, 0 | 12, 12, 13 | 63k, 59k, 56k | n/a |
| 6 | v3 | Control: the same reviewer **without Churn** | 6, 7, 6 | 3, 3, 3 | 0, 0, 0 | 20, 14, 15 | 58k, 52k, 58k | n/a |
| 7 | v3 | The page clock starts when the data is loaded, no waiting for decoration, the surest suspects first | 7, 6, 7 | 3, 3, 3 | 0, 0, 0 | 18, 18, 21 | 75k, 74k, 72k | Yes, but the rule is not met, see below |

Each cell gives the three runs, and a run covers two pages. "Real bugs" are not planted, and each one reproduces in the unmodified app. The token numbers come from the reviewers' transcripts. The numbers that this table showed before came from a harness summary that is wrong for long runs.

## Round 7: use the page time better

**The cause.** In round 6, a correct suspect was not tested in three of three runs, because the page time was used. The scripts of round 6 were replayed with a timer in each step. Waiting used about 70% of the page time:

- The clock started at the `load` event, while the app still loaded its data: about 11 of the 90 seconds.
- After a click on a button, the script waited for a decorative glow of 2 seconds that the component library adds: 6 to 11 seconds.
- Waiting for slow answers of the server: about 11 seconds on the heavier page. This is correct, so it stays.

**The change.** The clock starts when the network is quiet, which is the same rule that the control always had. An animation longer than one second counts as decoration. `SKILL.md` gives an order for the tests: first the suspects that the code already shows and that only a sequence of steps can prove, last the coverage items. The same scripts now use 289 seconds and not 430, which is 33% less.

**The score for this round.** The two pages of exam v3 have 32 known bugs: 10 planted and 22 real. Three runs can find 96. In round 6, Churn found 64 and the control found 77.

**The rule for this round.** Set before the runs:

- Three new runs of Churn on exam v3. The control does not run again, because nothing changed for it.
- One judge scores the 6 new reports and the 6 control reports of round 6 together, and does not know which is which.
- If Churn finds at least as many as the control in that scoring, the work on Churn goes on. If not, Churn gets no more features, and only the parts that help a reviewer stay.
- The 32 bugs come from the reports of round 6, so this is a small advantage for the control. New real bugs are reported, but they do not decide.

**The result.** The rule is not met. Churn found 71 of 96, and the control found 77. So Churn gets no new features for now.

| Three runs together | Churn, round 6 | Churn, round 7 | Control |
| :--- | :--- | :--- | :--- |
| Known bugs found, of 96 (**this decides**) | 64 | 71 | **77** |
| Planted bugs, of 30 | 27 | **29** | 28 |
| Real bugs that are not on the list | 0 | **15** | 0 |
| Everything together | 64 | **86** | 77 |
| False alarms | 0 | 0 | 0 |
| Output tokens, mean for each run | 59k | 73k | **56k** |
| Reviewer time, mean for each run | 12 minutes | 14 minutes | 12 minutes |

**The list was not fair, and more than expected.** The list of 32 has each bug that the control found in round 6, but it cannot have a bug that only the new runs found. Churn found 10 such bugs, 15 times in total. All 10 reproduce in the unmodified app. With them, Churn is ahead: 86 and 77. This comparison was made after the runs, so it is a reason for a new test, and not a pass.

**What the change did.** In the same page time, the reviewers recorded 395 steps, and 228 in round 6. The hard practice bug that Churn missed in three of three runs was found in three of three runs. Most of the 10 new bugs need a long sequence of steps.

**The price.** More steps give more output to read: 73k tokens for each run, which is 30% more than the control. For each bug found, that is 2.6k tokens for Churn and 2.2k for the control.

**What Churn still misses.** Five bugs that one or two runs of the control found, and no run of Churn in this round: four are about looks or the keyboard, and one is a field that loses a part of its text.

## Round 6: a new exam, for Churn and for the control

**The question.** Is Churn better than the same reviewer without Churn, or is it only good at exam v2? Rounds 3 to 5 changed Churn while the bugs of exam v2 were known.

**The new exam.** Exam v3 has 10 new bugs (7 practice, 3 held-out) and 4 decoys, on two pages that no earlier round used. An independent agent makes them. It does not know about Churn. A second agent checks the exam before the runs: all 10 bugs are fair, and it removed a fifth decoy that was not clear. The person who changes Churn does not read the answer key before all the reports are in.

**The runs.** Three runs of Churn in its default mode, and three runs of the control. A run covers both pages, with a new database, 90 seconds of page time for each page, and the same model and viewport. Churn does not change before the runs are complete.

**The rule for this round.** Set before the runs:

- Count the planted bugs found in three runs, 30 at most. If one side finds at least 4 more than the other, that side is better. A smaller difference counts as equal, because three runs cannot show it.
- A report of a decoy is a false alarm, and it takes one point from that side.
- If the two sides are equal, the lower number of output tokens decides which one is the better choice.
- Real bugs are reported for both sides, but they do not decide. Round 5 showed that they change too much between runs.

**The result.** The two sides are equal: 27 and 28 of 30. By the rule, the control is then the better choice, because it uses 5% fewer output tokens. Churn has not shown an advantage over the same reviewer without Churn.

| Mean for each run | Churn | Control |
| :--- | :--- | :--- |
| Planted bugs found, all three runs | 27 of 30 | 28 of 30 |
| False alarms, all three runs | 0 | 0 |
| Real bugs | 12.3 | **16.3** |
| Output tokens | 59k | 56k |
| Reviewer time | 12 minutes | 12 minutes |

A judge that did not know the sides scored the reports. 22 different real bugs reproduce in the unmodified app: Churn found 17 of them, and the control found 21.

**What Churn missed.** The same hard practice bug in all three runs. Each time it was on the list of suspects, with the correct line of code, but the page time was used before the test. So the code reading works, and the use of the page time does not.

**The clocks were not equal.** This was found after the runs. Churn's clock starts at the `load` event, and the control's clock starts when the network is quiet. On the heavier page that is 3.6 seconds for each script, or about 18 of Churn's 90 seconds. On the other page it is 1.6 seconds, or about 10 seconds in total. The comparisons with the control in rounds 3 to 5 had the same problem. The difference in real bugs is almost only on the heavier page (7 and 11 for each run; on the other page 5 and 6). This can explain a part of the difference, but it does not prove that Churn is better with an equal clock.

**The planted bugs are too easy for both sides.** With 28 of 30 for the control, no version of Churn can be 4 bugs better. But the two pages have 32 known bugs now, 10 planted and 22 real. Of these, a run of Churn finds 21 and a run of the control finds 26. That score has space for improvement.

## Round 5: stop at the first failed step

**The change.** A directed script now stops at its first failed step. The message gives the full reason, and the role and name of each control on the page. A step can go on after a failure only if the script says so (`mayFail`). All other things are the same as in round 4.

**The rule for this round.** Set before the runs, and the same as in round 4: if the `directed` mode finds at least 26 of 30 planted bugs, and a mean of at least 14 real bugs for each run, it becomes the default, and the exploration becomes optional.

**The result.** The planted bugs are the best score up to now: 29 of 30. The mean of the real bugs is 13, so the rule is not met, and the default does not change.

| | Round 3, with exploration | Round 4, directed | Round 5, directed | Control |
| :--- | :--- | :--- | :--- | :--- |
| Planted bugs found | 26 of 30 | 28 of 30 | **29 of 30** | 26 of 30 |
| Real bugs, mean for each run | **14** | 13 | 13 | 14.3 |
| Output tokens, mean for each run | 94k | 79k | 73k | 72k |
| Reviewer time, mean for each run | 24 minutes | 15 minutes | 17 minutes | 14 minutes |

**The decision after the round.** The owner made the `directed` mode the default, although the rule was not met. The reasons are the better score for planted bugs, the lower cost, and the two paragraphs at the end of this section. The exploration stays as an option.

**What the change did.** Failed steps went from 61 of 342 to 18 of 302, and no script went on after a failure. The output is now the same as that of the control.

**What was missed.** One practice bug in one run. The reviewer had it on the list, but the page time was used.

**The second condition was too fine for this exam.** The real bugs for each run go from 10 to 16 in the same mode, so three runs cannot show a difference of one bug. The source of the evidence tells more: in round 3, only 5 of 69 defects had evidence from the exploration alone, and the control found those 5 without it.

**The exam is now almost at its maximum.** It cannot show much more improvement, and its bugs are known to the person who changes Churn. The next score needs new bugs.

## Round 4: is the random exploration necessary?

**The question.** Round 3 had 30 seconds of exploration and 60 seconds of directed tests. Round 4 has 90 seconds of directed tests and no exploration. All other things are the same.

**The rule for this round.** Set before the runs: if Churn finds at least 26 of 30 planted bugs again, and not fewer real bugs than round 3 (mean 14 for each run), the exploration becomes optional. If not, it stays in the default flow.

**The result.** One condition is met, and one is not:

| | With exploration (round 3) | Without (round 4) |
| :--- | :--- | :--- |
| Planted bugs found | 26 of 30 | **28 of 30** |
| Real bugs, mean for each run | **14** | 13 |
| Output tokens, mean for each run | 94k | 79k |
| Reviewer time, mean for each run | 24 minutes | 15 minutes |

So the exploration stays in the default flow for now, and `execution_mode: directed` is there as an option. The difference of one real bug is small: the runs in one round differ by five.

**What this mode found.** More planted bugs than the control (28 and 26). In all three runs it found the dead button that round 3 always missed. It found five real bugs that the control never confirmed.

**What was missed.** One practice bug in two runs. Both reviewers had it on their list of suspects, but the page time was used before the test.

**Where the page time went.** 61 of 342 steps failed. 43 of those 61 came after an earlier failure in the same script: the script went on, and each later step waited for its timeout. In the worst run, one wrong selector used 34 of the 90 seconds, and that run found the fewest real bugs.

## Round 3: directed tests bring Churn level with the control

**The rule for this round.** Set before the runs: work on Churn goes on only if it finds at least 26 of 30 planted bugs, and still finds bugs that the control misses. If not, only the random exploration stays, as a small add-on.

**The result.** Both conditions are met, but the first one only exactly. Churn went from 19 to 26 of 30, the same as the control. The page time was the same (90 seconds for each page). Churn still writes about 30% more output than the control (94k and 72k tokens for each run).

**What only Churn found.** Seven real bugs that the control never confirmed. Each one reproduces in the unmodified app.

**What was missed.** One held-out bug in all three runs: a dead button. Two of the runs had it on their coverage list, but did not press it before the time was used. One practice bug in one run: the reviewer did not see it in the code, so it was never a suspect.

**The exploration adds little now.** Of the 69 reported defects, 57 have evidence only from directed tests, 7 from both, and 5 only from the exploration. The control found all of those 5 without it. But there is a sign in the other direction: in round 2, with 60 seconds of exploration, only Churn found six real bugs, and round 3 found only one of them again. The random clicks also have a cost: the spec, the failed starts, and the frame review. One reviewer needed seven starts to get one complete run.

**Limits of this result.** One app, one review model, three runs, and the same exam as round 2. The held-out bugs were looked at in the round 2 diagnosis, so they are not fully held out now. The new instructions do not name any type of bug from the exam.

## Round 2: a reviewer without Churn does better

**The result.** With about the same browser time (56 to 97 seconds for each page), the control found more planted bugs (26 of 30, Churn 19 of 30) and about twice as many real bugs. It used about one third less output.

**Why Churn lost.** On one page, both found all five planted bugs in each run. On the other page Churn missed planted bugs 11 times. Checked in the traces:

- **8 were lost at reach.** The right screen was often there, but the exploration did not do the step that shows the bug. Example: a dead button was on the screen in 15, 49 and 130 states, and was never clicked. In two of the 8 the reviewer saw the bug in the code, but had no recorded evidence.
- **3 were lost after reach.** They are one visual bug in a shared dialog style, and every run opened a dialog with it. In runs 1 and 2 (**review**) the reviewer opened a picture that shows it, and did not report it. In run 3 (**slice**) the only picture that the slicer kept is from the middle of the opening animation.

The control read the code, made a list of suspects, and tested each one with a short script.

**What only Churn found.** Six of the real bugs were found by Churn and never by the control. They need an unusual sequence, or a browser with visible scrollbars. So the random exploration adds something, but it is not enough alone.

**Limits of this result.** One app, one review model, three runs. The Churn runs had a rule against hand-written browser scripts, so this compares "random exploration only" with "free method".

**The change in this round.** Exam v2 has no score from the version before the change, so the exam does not show its effect. These direct measurements do:

| | Before | After |
| :--- | :--- | :--- |
| Screenshot size for a 1280x800 page | 780x437 | 1280x800 |
| Screenshot matches the DOM state (test page) | 321 of 337 | 224 of 224 |
| States with a blank app, 60-second run on the real app | 94 of 105 | 6 to 58, of 184 to 404 (5 runs, one stopped after 37 s) |
| Clicks on the app in the same runs | 8 | 94 to 303 |

The cost: `headless-shell` sometimes stops early with a Bombadil error. That happened 9 times in the three scored runs of one page, with three runs at the same time on the machine, and never on the other page. One reviewer had to go back to full Chromium.

**One open question.** The finding "the canvas goes blank", a false alarm in round 1, also occurs in the unmodified app. But it was seen only when Bombadil controls the browser: 248 tries with normal mouse input did not show it. It is not counted as a bug or as a false alarm in round 2.

## Next step

The owner decides: stop here, or do one last comparison that is fair for both sides. That comparison changes nothing in Churn. Both sides run again on two new pages, without planted bugs, and the score is the number of real bugs that reproduce, from the reports of both sides together.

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
| 1 | 0 | The run stops with `no actions available` while the app still loads | Partly fixed: `waitForApp` covers a blank page, but 2 of 6 page runs in round 1 and 2 of 6 in round 2 stopped while a dialog or drawer closed |
| 2 | 0 | On a Next.js dev server, Bombadil clicks the developer tools button and not the app | Documented: test a production build |
| 3 | 0 | The slicer fails on the end record of a trace. The fixture did not show this, because it was exported with `--state 0..160` | Fixed, with tests |
| 4 | 0 | `SKILL.md` does not mention `--no-sandbox`, which some containers need for Chromium to start | Fixed |
| 5 | 0 | `npm test` fails on Node 22 | Fixed in #6 |
| 6 | 0 | Bombadil can press buttons that send something out of the app, such as a bug report form | Fixed: `BLOCKED_CONTROLS` in the template |
| 7 | 0 | The run never gets past the splash screen: Bombadil goes back, forward and reloads while the app still loads | Fixed in round 2 |
| 8 | 1 | With full Chromium, screenshots are 780x437 although the page is 1280x800 | Fixed in round 2 with `headless-shell` |
| 9 | 1 | A screenshot can be one step behind the DOM state | Fixed in round 2 with `headless-shell`; still true for full Chromium |
| 10 | 1 | The 25-frame limit drops unique states without a warning. One violation that stays active makes it worse. In round 2 the limit would have hidden all defects of one run | Open |
| 11 | 1 | The default actions resize the viewport, which overrides `--width` and `--height` | Fixed in round 2 |
| 12 | 1 | There is no warning when a selector in the spec never matches | Open |
| 13 | 2 | `headless-shell` stops early with `previous begin frame still pending` | Documented: run again, then use full Chromium |
| 14 | 2 | Bombadil offers only controls that can receive a click, so a visible button that is dead is never tested | Open. A DOM check for covered or dead buttons could find these without a model |
| 15 | 2 | The default actions do not double-click a row, sort, right-click or choose from a hover menu. Each reviewer wrote these by hand | Less important since round 3: directed tests do these steps |
| 16 | 2 | The slicer keeps the first frame of each state, which is often in the middle of an animation. It hid one planted bug in round 2 | Open |
| 17 | 2 | The exploration leaves the target page through the sidebar. In one test run, 0 of 339 states were on it | Open |
| 18 | 3 | Failed steps use up the page time: 24 of 214 directed steps failed, most often because of a wrong selector. One run lost 18 of its 60 seconds. In round 4 it was 61 of 342 | Fixed in round 5: the script stops (18 of 302) |
| 19 | 3 | `directed-test.ts` cuts a failure message to three lines, which hides the element that blocked a click. In round 4, a dead button looked like a wrong selector for this reason | Fixed in round 5 |
| 20 | 3 | A run on an error page ends with exit code 0, like a good run | Open |
| 21 | 4 | A step is recorded after 350 ms without a change, but an autosave can start later, so its errors land on the next step | Open |
| 22 | 5 | `SKILL.md` says that a failed step is most often a wrong selector. But a click that another element blocks can be a real defect | Open |
| 23 | 5 | If one row of a list changes, the step output prints the full list again | Open |
| 24 | 5 | Each reviewer writes the same checks by hand: overlap, cut-off and alignment of elements | Open |
| 25 | 6 | The page time starts at the `load` event, before the app shows its data. Each script loses 1.6 to 3.6 seconds, and the first recorded step can show an empty page | Fixed in round 7, with a test |
| 26 | 6 | The suspects have no order of importance. In three of three runs, a correct suspect was not tested because the page time was used | Fixed in round 7: `SKILL.md` gives an order |
| 27 | 6 | There is no helper to fail or delay a request. Each reviewer writes it by hand, and a request that is held on purpose costs 3 seconds of waiting for each step | Open |
| 28 | 6 | The action limit of 2 seconds is too short for a page that draws a large grid: two runs lost a script after a good click | Less important since round 7: the clock and the first click wait for the data |
| 29 | 7 | After a click on a button, a step waits for a decorative animation of 2 seconds | Fixed in round 7, with a test |
| 30 | 7 | The icon of a button is part of its accessible name, so an exact name fails. Three of six runs lost a step to this | Open |
| 31 | 7 | The tooltip of the last clicked button can cover the next target and stop the script | Open |
| 32 | 7 | A `waitForResponse` that times out in a step can end the script with a raw Node error, without the reason and the list of controls. Reported by one reviewer, not reproduced | Open |

## How the issues fit

| Issue | Part in this work |
| :--- | :--- |
| [#1](https://github.com/JKaps11/Churn/issues/1) Real-world targets | The private target app is the first one |
| [#2](https://github.com/JKaps11/Churn/issues/2) Comparison with Playwright MCP and plain Bombadil | Run at milestones, not each round: after the baseline, and when the score stops improving |
| [#3](https://github.com/JKaps11/Churn/issues/3) Evaluation plan | The rules above come from it. Its public sandbox app comes later, for results that can be published |
