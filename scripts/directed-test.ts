import fs from 'node:fs';
import path from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import { chromium, type Page, type Request } from 'playwright-core';

/**
 * Open the app for a short script that tests suspects, and record each step as evidence:
 * a screenshot, the observed DOM state, and the errors that the step caused.
 *
 * Artifacts land in `<runDir>/directed/<name>/`. All scripts of one run share a limit on page time.
 */

/** How long the page must be still before a step is recorded. Longer than a usual search debounce. */
const STILL_MS = 350;
/** A page that never gets still is recorded after this time. */
const MAX_SETTLE_MS = 3_000;
/** A page with a stream never has a quiet network, so the clock starts after this time. */
const MAX_LOAD_MS = 10_000;
/** A longer animation is decoration, such as the glow of a clicked button. Menus and dialogs open faster. */
const MAX_ANIMATION_MS = 1_000;
/** A wrong selector must not use up the page time. */
const ACTION_TIMEOUT_MS = 2_000;
/** Enough to find the right name on a dense page. */
const MAX_LISTED_CONTROLS = 60;
const CONTROL_LINE =
  /^- (button|checkbox|combobox|link|menuitem|menuitemcheckbox|menuitemradio|option|radio|searchbox|slider|spinbutton|switch|tab|textbox|treeitem)\b/;

export type DirectedTestOptions<State> = {
  url: string;
  /** The `.churn/<run-name>` folder. */
  runDir: string;
  /** Names the artifact folder of this script. */
  name: string;
  /** Runs in the page after each step. Return the DOM facts that prove or clear the suspects. */
  observe?: () => State;
  viewport?: { width: number; height: number };
  /** Page time for all scripts of the run together. */
  limitSeconds?: number;
};

export type RecordedStep<State> = {
  step: string;
  /** Why the action failed, or null. Only a step with `mayFail` returns with a failure. */
  failure: string | null;
  state: State | null;
  /** Page errors, console errors and failed requests since the last step. */
  problems: string[];
  screenshot: string;
};

export type StepOptions = {
  /** Go on after a failure, because the failure itself can be the answer of the test. */
  mayFail?: boolean;
};

const usedTimeFile = (runDir: string) => path.join(runDir, 'directed', 'page-seconds.json');

const readSessions = (runDir: string): number[] =>
  fs.existsSync(usedTimeFile(runDir)) ? JSON.parse(fs.readFileSync(usedTimeFile(runDir), 'utf8')) : [];

export const readUsedSeconds = (runDir: string): number =>
  readSessions(runDir).reduce((total, seconds) => total + seconds, 0);

export async function openDirectedTest<State = null>({
  url,
  runDir,
  name,
  observe,
  viewport = { width: 1280, height: 800 },
  limitSeconds = 90,
}: DirectedTestOptions<State>) {
  const secondsBefore = readUsedSeconds(runDir);
  // A page cannot load and be recorded in less than a second.
  if (limitSeconds - secondsBefore < 1) {
    throw new Error(`The page time is used: ${secondsBefore.toFixed(1)} of ${limitSeconds} seconds.`);
  }
  const executablePath = process.env.CHROME;
  if (!executablePath) throw new Error('Set CHROME to the Chromium binary, as for Bombadil.');

  const outDir = path.join(runDir, 'directed', name);
  fs.mkdirSync(outDir, { recursive: true });
  const stepsFile = path.join(outDir, 'steps.jsonl');
  fs.writeFileSync(stepsFile, '');

  const browser = await chromium.launch({
    executablePath,
    args: process.env.CHURN_NO_SANDBOX ? ['--no-sandbox'] : [],
    // Playwright hides scrollbars, but users have them and they move the layout.
    ignoreDefaultArgs: ['--hide-scrollbars'],
  });
  const page = await browser.newPage({ viewport });
  page.setDefaultTimeout(ACTION_TIMEOUT_MS);

  let problems: string[] = [];
  /** Requests that the current step started. A stream that an earlier step opened never ends, so it must not count. */
  const pendingRequests = new Set<Request>();
  page.on('pageerror', (error) => problems.push(`page error: ${error.message}`));
  page.on('console', (message) => message.type() === 'error' && problems.push(`console: ${message.text()}`));
  page.on('response', (response) => response.status() >= 400 && problems.push(`HTTP ${response.status()}: ${response.url()}`));
  page.on('request', (request) => pendingRequests.add(request));
  page.on('requestfinished', (request) => pendingRequests.delete(request));
  page.on('requestfailed', (request) => pendingRequests.delete(request));

  await page.goto(url, { waitUntil: 'load', timeout: 30_000 });
  // The app loads its data after the load event, and that time must not count as page time.
  await page.waitForLoadState('networkidle', { timeout: MAX_LOAD_MS }).catch(() => {});
  const openedAt = Date.now();
  const openSeconds = () => (Date.now() - openedAt) / 1000;

  let saved = false;
  const saveUsedTime = () => {
    if (saved) return;
    saved = true;
    fs.writeFileSync(usedTimeFile(runDir), JSON.stringify([...readSessions(runDir), openSeconds()]));
  };
  // A script that crashes must still pay for its page time.
  process.once('exit', saveUsedTime);

  const close = async () => {
    clearTimeout(limitTimer);
    saveUsedTime();
    await browser.close();
  };
  let limitReached = false;
  const limitTimer = setTimeout(() => {
    limitReached = true;
    void close();
  }, (limitSeconds - secondsBefore) * 1000);

  const settle = async () => {
    const deadline = Date.now() + MAX_SETTLE_MS;
    do {
      await page.evaluate(waitUntilStill, {
        stillMs: STILL_MS,
        maxMs: Math.max(0, deadline - Date.now()),
        maxAnimationMs: MAX_ANIMATION_MS,
      });
    } while (pendingRequests.size > 0 && Date.now() < deadline);
  };

  let stepCount = 0;
  let printedState: Record<string, unknown> = {};
  const recordStep = async (label: string, action: () => Promise<unknown>): Promise<RecordedStep<State>> => {
    pendingRequests.clear();
    const failure = await action().then(
      () => null,
      (error: Error) => describeFailure(error)
    );
    await settle();
    const fileName = `${String(stepCount++).padStart(2, '0')}-${label.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40)}.png`;
    const screenshot = path.join(outDir, fileName);
    await page.screenshot({ path: screenshot });
    const state = observe ? ((await page.evaluate(observe)) as State) : null;
    const recorded = { step: label, failure, state, problems, screenshot };
    problems = [];
    fs.appendFileSync(stepsFile, `${JSON.stringify(recorded)}\n`);

    // Print only what is new. The full state is in steps.jsonl.
    const entries = Object.entries(state ?? {});
    const changed = entries.filter(([key, value]) => JSON.stringify(value) !== JSON.stringify(printedState[key]));
    printedState = Object.fromEntries(entries);
    const secondsLeft = limitSeconds - secondsBefore - openSeconds();
    console.log(`[${secondsLeft.toFixed(0)}s left] ${fileName} ${label}`);
    for (const problem of recorded.problems) console.log(`  ${problem}`);
    for (const [key, value] of changed) console.log(`  ${key}: ${JSON.stringify(value)}`);
    return recorded;
  };

  /**
   * Do one action, and record what the page shows after it.
   *
   * A failed action stops the script: the steps after it expect a screen that is not there, and each
   * of them would use page time until its own timeout.
   */
  const step = async (
    label: string,
    action: () => Promise<unknown> = async () => {},
    { mayFail = false }: StepOptions = {}
  ): Promise<RecordedStep<State>> => {
    try {
      const recorded = await recordStep(label, action);
      if (recorded.failure === null) return recorded;
      if (mayFail) {
        console.log(`  FAILED: ${recorded.failure}`);
        return recorded;
      }
      const controls = await listControls(page);
      throw new Error(`Stopped at "${label}": ${recorded.failure}\nControls on the page:\n${controls.join('\n')}`);
    } catch (error) {
      // The limit closes the page at any moment, and then each browser call fails.
      if (limitReached) throw new Error(`The page time of ${limitSeconds} seconds is used. Not recorded: "${label}".`);
      throw error;
    }
  };

  await step('loaded');
  return { page, step, close };
}

/** Playwright logs each retry of an action. Keep each different line once. */
function describeFailure(error: Error): string {
  const lines = stripVTControlCharacters(error.message)
    .split('\n')
    .map((line) => line.trim().replace(/^(- )?\d+ × /, '$1'))
    .filter((line) => line !== '' && line !== 'Call log:' && !/^- (waiting \d+ms|retrying|(done )?scrolling)/.test(line));
  return [...new Set(lines)].join('\n  ');
}

/** The role and accessible name of the controls on the page, to correct a wrong selector. */
async function listControls(page: Page): Promise<string[]> {
  const lines = (await page.locator('body').ariaSnapshot()).split('\n').map((line) => line.trim());
  const controls = [...new Set(lines.filter((line) => CONTROL_LINE.test(line)).map((line) => `  ${line.slice(0, 100)}`))];
  const hidden = controls.length - MAX_LISTED_CONTROLS;
  return hidden > 0 ? [...controls.slice(0, MAX_LISTED_CONTROLS), `  and ${hidden} more`] : controls;
}

/** Runs in the page. Resolves when nothing has changed or moved for `stillMs`, or after `maxMs`. */
function waitUntilStill({
  stillMs,
  maxMs,
  maxAnimationMs,
}: {
  stillMs: number;
  maxMs: number;
  maxAnimationMs: number;
}): Promise<void> {
  const isMoving = () =>
    document.getAnimations().some(
      (animation) =>
        animation.playState === 'running' &&
        // Scroll-driven animations do not depend on time, and the end time of a spinner is Infinity.
        animation.timeline === document.timeline &&
        Number(animation.effect?.getComputedTiming().endTime) <= maxAnimationMs
    );
  return new Promise((resolve) => {
    const start = Date.now();
    let lastChange = start;
    const observer = new MutationObserver(() => (lastChange = Date.now()));
    observer.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
    const timer = setInterval(() => {
      const now = Date.now();
      if (isMoving()) lastChange = now;
      if (now - lastChange < stillMs && now - start < maxMs) return;
      clearInterval(timer);
      observer.disconnect();
      resolve();
    }, 25);
  });
}
