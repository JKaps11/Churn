import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';
import { runGeometryAudit } from './geometry-audit.mjs';

// Deterministic PRNG (Mulberry32) so every run is 100% reproducible by seed
function createSeededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function parseArgs(argv) {
  const args = { seed: 42, steps: 30, out: '.ui-chaos/last-run', spec: '' };
  for (let i = 2; i < argv.length; i += 2) {
    const key = argv[i]?.replace(/^--/, '');
    const value = argv[i + 1];
    if (key === 'seed' || key === 'steps') args[key] = Number(value);
    else if (key) args[key] = value;
  }
  if (!args.spec) throw new Error('Missing required --spec <path> argument');
  return args;
}

async function main() {
  const args = parseArgs(process.argv);
  const specModule = await import(pathToFileURL(path.resolve(args.spec)).href);
  const spec = specModule.default;

  const outDir = path.resolve(args.out);
  const framesDir = path.join(outDir, 'frames');
  const videoDir = path.join(outDir, 'video');
  fs.mkdirSync(framesDir, { recursive: true });
  fs.mkdirSync(videoDir, { recursive: true });

  const random = createSeededRandom(args.seed);
  const viewport = spec.viewport ?? { width: 1280, height: 800 };

  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport,
    recordVideo: { dir: videoDir, size: viewport },
  });
  await context.tracing.start({ screenshots: true, snapshots: true });

  const page = await context.newPage();
  const runtimeErrors = [];
  const stepLog = [];
  let lastFrameHash = '';

  page.on('pageerror', (error) => {
    runtimeErrors.push({ type: 'pageerror', message: error.message });
  });
  page.on('console', (message) => {
    if (message.type() === 'error') {
      runtimeErrors.push({ type: 'console.error', message: message.text() });
    }
  });

  await page.goto(spec.targetUrl, { waitUntil: 'networkidle' });
  if (spec.setup) await spec.setup(page);

  for (let step = 1; step <= args.steps; step++) {
    // 1. Filter to currently eligible actions
    const eligibleActions = [];
    for (const action of spec.actions) {
      const allowed = action.isEligible ? await action.isEligible(page) : true;
      if (allowed) eligibleActions.push(action);
    }

    if (eligibleActions.length === 0) {
      stepLog.push({ step, action: 'NO_ELIGIBLE_ACTIONS', violations: [] });
      break;
    }

    // 2. Pick a deterministic random action and execute it
    const chosenAction = eligibleActions[Math.floor(random() * eligibleActions.length)];
    let actionDetail = '';
    let actionError = null;

    try {
      actionDetail = (await chosenAction.perform(page, random)) ?? '';
    } catch (error) {
      actionError = error.message;
    }

    // Brief settle window for animations/state updates
    await page.waitForTimeout(spec.settleMs ?? 150);

    // 3. Run deterministic geometry audit + custom invariants
    const violations = await runGeometryAudit(page);
    if (spec.checkInvariants) {
      const invariantErrors = await spec.checkInvariants(page);
      for (const message of invariantErrors) {
        violations.push({ type: 'invariant-violation', detail: message });
      }
    }

    // 4. Deduplicate screenshots so the vision model only sees meaningful changes
    const screenshotBuffer = await page.screenshot();
    const frameHash = crypto.createHash('sha256').update(screenshotBuffer).digest('hex');
    let savedFrame = null;

    if (frameHash !== lastFrameHash || violations.length > 0 || actionError) {
      savedFrame = `step-${String(step).padStart(3, '0')}-${chosenAction.name}.png`;
      fs.writeFileSync(path.join(framesDir, savedFrame), screenshotBuffer);
      lastFrameHash = frameHash;
    }

    stepLog.push({
      step,
      action: chosenAction.name,
      detail: actionDetail,
      frame: savedFrame,
      actionError,
      violations,
    });
  }

  await context.tracing.stop({ path: path.join(outDir, 'trace.zip') });
  await context.close();
  await browser.close();

  const report = {
    seed: args.seed,
    stepsExecuted: stepLog.length,
    targetUrl: spec.targetUrl,
    viewport,
    runtimeErrors,
    totalViolations: stepLog.reduce((sum, entry) => sum + entry.violations.length, 0),
    uniqueFramesCaptured: stepLog.filter((entry) => entry.frame !== null).length,
    steps: stepLog,
  };

  fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(report, null, 2));
  console.log(
    `Done. Steps: ${report.stepsExecuted}, Unique frames: ${report.uniqueFramesCaptured}, Violations: ${report.totalViolations}, Runtime errors: ${runtimeErrors.length}`
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
