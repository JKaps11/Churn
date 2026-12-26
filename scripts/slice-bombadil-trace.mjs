import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

/**
 * Collapse a Bombadil browser trace into one frame per distinct logical UI state,
 * plus one frame per distinct property violation.
 *
 * Input is the JSONL from `bombadil trace <trace.bin> --json --screenshots <dir>` (Bombadil 0.9).
 * Each line looks like:
 *   { index, metadata: { action, state: { url, ... }, snapshots: [{ name, value, excluded? }],
 *     violations: [{ name, violation }] }, payload_bytes, screenshot_file }
 */

const USAGE =
  'Usage: node scripts/slice-bombadil-trace.mjs (--trace <trace.bin> | --jsonl <trace.jsonl>) ' +
  '[--screenshots-dir <dir>] [--out <dir>] [--max-frames 25] [--key-extractors uiState] [--bombadil-bin bombadil]';

const FLAG_TO_OPTION = {
  trace: 'trace',
  jsonl: 'jsonl',
  out: 'out',
  'screenshots-dir': 'screenshotsDir',
  'max-frames': 'maxFrames',
  'key-extractors': 'keyExtractors',
  'bombadil-bin': 'bombadilBin',
};

function parseArgs(argv) {
  const args = {
    trace: '',
    jsonl: '',
    screenshotsDir: '',
    out: '.churn/sliced',
    maxFrames: '25',
    keyExtractors: 'uiState',
    bombadilBin: 'bombadil',
  };

  for (let i = 2; i < argv.length; i += 2) {
    const flag = argv[i]?.replace(/^--/, '');
    const option = FLAG_TO_OPTION[flag];
    if (!option || argv[i + 1] === undefined) throw new Error(`Unknown or incomplete flag "${argv[i]}".\n${USAGE}`);
    args[option] = argv[i + 1];
  }

  if (!args.trace && !args.jsonl) throw new Error(USAGE);
  return {
    ...args,
    maxFrames: Number(args.maxFrames),
    keyExtractors: args.keyExtractors.split(',').map((name) => name.trim()).filter(Boolean),
  };
}

/**
 * Stable JSON stringify (sorted object keys) so identical DOM states hash identically.
 */
export function stableStringify(value) {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map(stableStringify).join(',')}]`;
  }
  const keys = Object.keys(value).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`).join(',')}}`;
}

function pathnameOf(url) {
  try {
    return new URL(url).pathname;
  } catch {
    return url ?? '';
  }
}

/**
 * The logical state of one trace entry: its route plus the values of the key extractors.
 * Bombadil's built-in extractors (clickablePoints, window scroll, ...) change on nearly
 * every step, so only the extractors named in `keyExtractors` go into the key.
 */
function domStateOf(entry, keyExtractors) {
  const snapshotsByName = new Map(entry.metadata.snapshots.map((snapshot) => [snapshot.name, snapshot.value]));
  const missing = keyExtractors.filter((name) => !snapshotsByName.has(name));
  if (missing.length > 0) {
    throw new Error(
      `State ${entry.index} has no snapshot named ${missing.join(', ')}. ` +
        `Available: ${[...snapshotsByName.keys()].join(', ')}. ` +
        'Name the extractor with `.named("...")` in the spec, or pass --key-extractors.'
    );
  }
  return {
    pathname: pathnameOf(entry.metadata.state?.url),
    ...Object.fromEntries(keyExtractors.map((name) => [name, snapshotsByName.get(name)])),
  };
}

function screenshotOf(entry, screenshotsDir) {
  const candidates = [];
  if (screenshotsDir) {
    for (const extension of ['jpeg', 'jpg', 'png', 'webp']) {
      candidates.push(path.join(screenshotsDir, `${entry.index}.${extension}`));
    }
  }
  if (entry.screenshot_file) candidates.push(path.resolve(entry.screenshot_file));
  return candidates.find((candidate) => fs.existsSync(candidate)) ?? null;
}

/**
 * Pure slicing logic over parsed trace entries.
 *
 * Every distinct (property, DOM state) violation gets a frame, even past `maxFrames`.
 * Repeats of the same violation in the same state are counted, not re-sent: an `always`
 * property stays violated for as long as the bad state lasts.
 */
export function sliceTrace(entries, { keyExtractors = ['uiState'], maxFrames = 25, screenshotsDir = '' } = {}) {
  const stateCounts = new Map();
  const violationCounts = new Map();
  const violationFrames = [];
  const uniqueStateFrames = [];

  for (const entry of entries) {
    if (!entry.metadata) {
      throw new Error(`State ${entry.index} has no "metadata". Expected \`bombadil trace --json\` output (Bombadil 0.9).`);
    }
    const domState = domStateOf(entry, keyExtractors);
    const stateKey = stableStringify(domState);
    const violatedProperties = (entry.metadata.violations ?? []).map((violation) => violation.name);

    const frame = {
      stateIndex: entry.index,
      action: entry.metadata.action ?? null,
      url: entry.metadata.state?.url ?? null,
      screenshot: screenshotOf(entry, screenshotsDir),
      violations: violatedProperties,
      domState,
    };

    for (const property of violatedProperties) {
      const violationKey = `${property}\u0000${stateKey}`;
      if (violationCounts.has(violationKey)) {
        violationCounts.get(violationKey).occurrences += 1;
        continue;
      }
      const record = { ...frame, reason: 'violation', violatedProperty: property, occurrences: 1 };
      violationCounts.set(violationKey, record);
      violationFrames.push(record);
    }

    if (stateCounts.has(stateKey)) {
      stateCounts.get(stateKey).occurrences += 1;
    } else {
      const record = { ...frame, reason: 'unique-dom-state', occurrences: 1 };
      stateCounts.set(stateKey, record);
      uniqueStateFrames.push(record);
    }
  }

  const selectedByIndex = new Map();
  for (const frame of violationFrames) {
    if (!selectedByIndex.has(frame.stateIndex)) selectedByIndex.set(frame.stateIndex, frame);
  }
  for (const frame of uniqueStateFrames) {
    if (selectedByIndex.size >= maxFrames) break;
    if (!selectedByIndex.has(frame.stateIndex)) selectedByIndex.set(frame.stateIndex, frame);
  }

  return {
    totalStatesInTrace: entries.length,
    uniqueDomStatesFound: stateCounts.size,
    violatingStatesFound: entries.filter((entry) => (entry.metadata.violations ?? []).length > 0).length,
    distinctViolationsFound: violationFrames.length,
    selectedForVisualReview: selectedByIndex.size,
    maxFramesCap: maxFrames,
    keyExtractors,
    frames: [...selectedByIndex.values()].sort((a, b) => a.stateIndex - b.stateIndex),
  };
}

export function parseTraceJsonl(rawJsonl) {
  return rawJsonl
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

function exportTrace(bombadilBin, tracePath, screenshotsDir) {
  const traceArgs = ['trace', tracePath, '--json', '--screenshots', screenshotsDir];
  const options = { encoding: 'utf8', maxBuffer: 512 * 1024 * 1024 };
  try {
    return execFileSync(bombadilBin, traceArgs, options);
  } catch (error) {
    if (bombadilBin !== 'bombadil' || error.code !== 'ENOENT') throw error;
    return execFileSync('npx', ['--no-install', 'bombadil', ...traceArgs], options);
  }
}

function main() {
  const args = parseArgs(process.argv);
  const outDir = path.resolve(args.out);
  const screenshotsDir = args.screenshotsDir
    ? path.resolve(args.screenshotsDir)
    : path.join(outDir, 'screenshots');

  fs.mkdirSync(outDir, { recursive: true });

  let rawJsonl;
  if (args.jsonl) {
    rawJsonl = fs.readFileSync(path.resolve(args.jsonl), 'utf8');
  } else {
    // `bombadil trace --screenshots` refuses to reuse a non-empty dir holding different images.
    fs.mkdirSync(screenshotsDir, { recursive: true });
    rawJsonl = exportTrace(args.bombadilBin, path.resolve(args.trace), screenshotsDir);
  }

  const manifest = {
    sourceTrace: path.resolve(args.trace || args.jsonl),
    ...sliceTrace(parseTraceJsonl(rawJsonl), {
      keyExtractors: args.keyExtractors,
      maxFrames: args.maxFrames,
      screenshotsDir,
    }),
  };
  manifest.frames = manifest.frames.map((frame) => ({
    ...frame,
    screenshot: frame.screenshot ? path.relative(outDir, frame.screenshot) : null,
  }));

  const manifestPath = path.join(outDir, 'review-manifest.json');
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));

  console.log(
    `Sliced ${manifest.totalStatesInTrace} trace states -> ${manifest.uniqueDomStatesFound} unique DOM states ` +
      `(${manifest.distinctViolationsFound} distinct violations across ${manifest.violatingStatesFound} states). ` +
      `Selected ${manifest.selectedForVisualReview} frames for VLM review: ${manifestPath}`
  );
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
