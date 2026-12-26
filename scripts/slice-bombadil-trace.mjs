import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

function parseArgs(argv) {
  const args = {
    trace: '',
    jsonl: '',
    screenshotsDir: '',
    out: '.ui-chaos/sliced',
    maxFrames: 25,
    bombadilBin: 'bombadil',
  };

  for (let i = 2; i < argv.length; i += 2) {
    const key = argv[i]?.replace(/^--/, '');
    const value = argv[i + 1];
    if (key === 'max-frames') args.maxFrames = Number(value);
    else if (key === 'screenshots-dir') args.screenshotsDir = value;
    else if (key === 'bombadil-bin') args.bombadilBin = value;
    else if (key) args[key] = value;
  }

  if (!args.trace && !args.jsonl) {
    throw new Error(
      'Usage: node scripts/slice-bombadil-trace.mjs --trace <trace.bin> [--out <dir>] [--max-frames 25]'
    );
  }
  return args;
}

/**
 * Stable JSON stringify (sorted object keys) so identical DOM states hash identically.
 */
function stableStringify(value) {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map(stableStringify).join(',')}]`;
  }
  const keys = Object.keys(value).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`).join(',')}}`;
}

/**
 * Locate the screenshot file Bombadil wrote for a given state index.
 */
function findScreenshotForIndex(screenshotsDir, index) {
  if (!screenshotsDir || !fs.existsSync(screenshotsDir)) return null;
  const candidates = [`${index}.jpeg`, `${index}.jpg`, `${index}.png`, `${index}.webp`];
  for (const name of candidates) {
    const fullPath = path.join(screenshotsDir, name);
    if (fs.existsSync(fullPath)) return fullPath;
  }
  return null;
}

/**
 * Extract the logical DOM state signature from a Bombadil trace JSON entry.
 * Handles variations across Bombadil versions gracefully.
 */
function extractDomSignature(entry) {
  const url = entry.url ?? entry.state?.url ?? '';
  let pathname = url;
  try {
    if (url) pathname = new URL(url).pathname;
  } catch {
    // Keep raw string if not a full URL
  }

  // Bombadil records extractor outputs under `snapshots` (or `extractors` / `cells`)
  const snapshots = entry.snapshots ?? entry.extractors ?? entry.cells ?? null;

  return {
    pathname,
    snapshots,
  };
}

function getViolations(entry) {
  if (Array.isArray(entry.violations)) return entry.violations;
  return [];
}

function runBombadilTraceExport(bombadilBin, tracePath, screenshotsDir) {
  try {
    return execFileSync(
      bombadilBin,
      ['trace', tracePath, '--json', '--screenshots', screenshotsDir],
      { encoding: 'utf8', maxBuffer: 100 * 1024 * 1024 }
    );
  } catch (error) {
    // Fall back to `npx bombadil` if global binary isn't on PATH
    if (bombadilBin === 'bombadil' && error.code === 'ENOENT') {
      return execFileSync(
        'npx',
        ['--no-install', 'bombadil', 'trace', tracePath, '--json', '--screenshots', screenshotsDir],
        { encoding: 'utf8', maxBuffer: 100 * 1024 * 1024 }
      );
    }
    throw error;
  }
}

function main() {
  const args = parseArgs(process.argv);
  const outDir = path.resolve(args.out);
  const screenshotsDir = args.screenshotsDir
    ? path.resolve(args.screenshotsDir)
    : path.join(outDir, 'screenshots');

  fs.mkdirSync(outDir, { recursive: true });
  fs.mkdirSync(screenshotsDir, { recursive: true });

  const rawJsonl = args.jsonl
    ? fs.readFileSync(path.resolve(args.jsonl), 'utf8')
    : runBombadilTraceExport(args.bombadilBin, path.resolve(args.trace), screenshotsDir);

  const lines = rawJsonl
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const entries = lines.map((line, fallbackIndex) => {
    const parsed = JSON.parse(line);
    const index = parsed.index ?? parsed.state_index ?? fallbackIndex;
    return { index, raw: parsed };
  });

  const seenStateKeys = new Map();
  const violationFrames = [];
  const uniqueStateFrames = [];

  for (const { index, raw } of entries) {
    const domState = extractDomSignature(raw);
    const stateKey = stableStringify(domState);
    const violations = getViolations(raw);
    const screenshotPath = findScreenshotForIndex(screenshotsDir, index);
    const relativeScreenshot = screenshotPath ? path.relative(outDir, screenshotPath) : null;

    const record = {
      stateIndex: index,
      action: raw.action ?? null,
      url: raw.url ?? null,
      screenshot: relativeScreenshot,
      violations,
      domState,
    };

    // Always prioritize states with Bombadil property violations
    if (violations.length > 0) {
      violationFrames.push({ ...record, reason: 'violation' });
    }

    if (!seenStateKeys.has(stateKey)) {
      seenStateKeys.set(stateKey, { count: 1, firstIndex: index });
      uniqueStateFrames.push({ ...record, reason: 'unique-dom-state' });
    } else {
      seenStateKeys.get(stateKey).count += 1;
    }
  }

  // Combine: all violation frames first, then unique DOM states up to maxFrames
  const selectedByIndex = new Map();
  for (const frame of violationFrames) {
    selectedByIndex.set(frame.stateIndex, frame);
  }
  for (const frame of uniqueStateFrames) {
    if (selectedByIndex.size >= args.maxFrames) break;
    if (!selectedByIndex.has(frame.stateIndex)) {
      selectedByIndex.set(frame.stateIndex, frame);
    }
  }

  const selectedFrames = Array.from(selectedByIndex.values()).sort(
    (a, b) => a.stateIndex - b.stateIndex
  );

  const manifest = {
    sourceTrace: args.trace ? path.resolve(args.trace) : path.resolve(args.jsonl),
    totalStatesInTrace: entries.length,
    uniqueDomStatesFound: seenStateKeys.size,
    violationStatesFound: violationFrames.length,
    selectedForVisualReview: selectedFrames.length,
    maxFramesCap: args.maxFrames,
    frames: selectedFrames,
  };

  const manifestPath = path.join(outDir, 'review-manifest.json');
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));

  console.log(
    `Sliced ${manifest.totalStatesInTrace} trace states -> ${manifest.uniqueDomStatesFound} unique DOM states (${manifest.violationStatesFound} violations). Selected ${manifest.selectedForVisualReview} frames for VLM review: ${manifestPath}`
  );
}

main();
