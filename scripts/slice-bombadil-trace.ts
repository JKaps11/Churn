import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

/**
 * Collapse a Bombadil browser trace into one frame per distinct logical UI state,
 * plus one frame per distinct property violation.
 *
 * Input is the JSONL from `bombadil trace <trace.bin> --json --screenshots <dir>` (Bombadil 0.9).
 */

type Json = string | number | boolean | null | Json[] | { [key: string]: Json };

/** One extractor's value in one state. Bombadil's built-ins and the spec's `extract()` cells alike. */
export type Snapshot = {
  index: number;
  name: string;
  value: Json;
  time: number;
  excluded?: boolean;
};

/** A property that failed in this state. `violation` is Bombadil's formula explanation tree. */
export type Violation = {
  name: string;
  violation: Json;
};

/** One line of `bombadil trace --json` output (the fields churn reads; Bombadil writes more). */
export type TraceEntry = {
  index: number;
  metadata: {
    timestamp: number;
    action: Json;
    state: { url: string };
    snapshots: Snapshot[];
    violations?: Violation[];
  };
  payload_bytes: number;
  screenshot_file?: string;
};

/** The parsed export. `runError` is why Bombadil stopped early, or null after a full run. */
export type ParsedTrace = {
  entries: TraceEntry[];
  runError: string | null;
};

export type DomState = { pathname: string } & Record<string, Json>;

export type ReviewFrame = {
  stateIndex: number;
  action: Json;
  url: string;
  screenshot: string | null;
  violations: string[];
  domState: DomState;
  occurrences: number;
} & ({ reason: 'unique-dom-state' } | { reason: 'violation'; violatedProperty: string });

export type SliceResult = {
  totalStatesInTrace: number;
  uniqueDomStatesFound: number;
  violatingStatesFound: number;
  distinctViolationsFound: number;
  selectedForVisualReview: number;
  maxFramesCap: number;
  keyExtractors: string[];
  frames: ReviewFrame[];
};

export type SliceOptions = {
  keyExtractors?: string[];
  maxFrames?: number;
  screenshotsDir?: string;
};

type CliArgs = {
  trace: string;
  jsonl: string;
  screenshotsDir: string;
  out: string;
  maxFrames: number;
  keyExtractors: string[];
  bombadilBin: string;
};

const USAGE =
  'Usage: node scripts/slice-bombadil-trace.ts (--trace <trace.bin> | --jsonl <trace.jsonl>) ' +
  '[--screenshots-dir <dir>] [--out <dir>] [--max-frames 25] [--key-extractors uiState] [--bombadil-bin bombadil]';

const STRING_FLAGS = {
  trace: 'trace',
  jsonl: 'jsonl',
  out: 'out',
  'screenshots-dir': 'screenshotsDir',
  'bombadil-bin': 'bombadilBin',
} as const satisfies Record<string, keyof CliArgs>;

function parseArgs(argv: string[]): CliArgs {
  const args: CliArgs = {
    trace: '',
    jsonl: '',
    screenshotsDir: '',
    out: '.churn/sliced',
    maxFrames: 25,
    keyExtractors: ['uiState'],
    bombadilBin: 'bombadil',
  };

  for (let i = 2; i < argv.length; i += 2) {
    const flag = argv[i]?.replace(/^--/, '') ?? '';
    const value = argv[i + 1];
    if (value === undefined) throw new Error(`Flag "${argv[i]}" needs a value.\n${USAGE}`);

    if (flag === 'max-frames') {
      args.maxFrames = Number(value);
      if (!Number.isInteger(args.maxFrames) || args.maxFrames < 1) throw new Error(`--max-frames must be a positive integer, got "${value}".`);
    } else if (flag === 'key-extractors') {
      args.keyExtractors = value.split(',').map((name) => name.trim()).filter(Boolean);
    } else if (flag in STRING_FLAGS) {
      args[STRING_FLAGS[flag as keyof typeof STRING_FLAGS]] = value;
    } else {
      throw new Error(`Unknown flag "${argv[i]}".\n${USAGE}`);
    }
  }

  if (!args.trace && !args.jsonl) throw new Error(USAGE);
  return args;
}

/**
 * Stable JSON stringify (sorted object keys) so identical DOM states hash identically.
 */
export function stableStringify(value: Json): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map(stableStringify).join(',')}]`;
  }
  const keys = Object.keys(value).sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${stableStringify(value[key] ?? null)}`).join(',')}}`;
}

function pathnameOf(url: string): string {
  try {
    return new URL(url).pathname;
  } catch {
    return url;
  }
}

/**
 * The logical state of one trace entry: its route plus the values of the key extractors.
 * Bombadil's built-in extractors (clickablePoints, window scroll, ...) change on nearly
 * every step, so only the extractors named in `keyExtractors` go into the key.
 */
function domStateOf(entry: TraceEntry, keyExtractors: string[]): DomState {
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
    ...Object.fromEntries(keyExtractors.map((name) => [name, snapshotsByName.get(name) ?? null])),
    pathname: pathnameOf(entry.metadata.state.url),
  };
}

function screenshotOf(entry: TraceEntry, screenshotsDir: string): string | null {
  const candidates: string[] = [];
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
export function sliceTrace(
  entries: TraceEntry[],
  { keyExtractors = ['uiState'], maxFrames = 25, screenshotsDir = '' }: SliceOptions = {}
): SliceResult {
  const framesByState = new Map<string, ReviewFrame>();
  const framesByViolation = new Map<string, ReviewFrame>();

  for (const entry of entries) {
    const domState = domStateOf(entry, keyExtractors);
    const stateKey = stableStringify(domState);
    const violatedProperties = (entry.metadata.violations ?? []).map((violation) => violation.name);

    const base = {
      stateIndex: entry.index,
      action: entry.metadata.action,
      url: entry.metadata.state.url,
      screenshot: screenshotOf(entry, screenshotsDir),
      violations: violatedProperties,
      domState,
      occurrences: 1,
    };

    for (const property of violatedProperties) {
      const violationKey = `${property}\u0000${stateKey}`;
      const seen = framesByViolation.get(violationKey);
      if (seen) seen.occurrences += 1;
      else framesByViolation.set(violationKey, { ...base, reason: 'violation', violatedProperty: property });
    }

    const seen = framesByState.get(stateKey);
    if (seen) seen.occurrences += 1;
    else framesByState.set(stateKey, { ...base, reason: 'unique-dom-state' });
  }

  const selectedByIndex = new Map<number, ReviewFrame>();
  for (const frame of framesByViolation.values()) {
    if (!selectedByIndex.has(frame.stateIndex)) selectedByIndex.set(frame.stateIndex, frame);
  }
  for (const frame of framesByState.values()) {
    if (selectedByIndex.size >= maxFrames) break;
    if (!selectedByIndex.has(frame.stateIndex)) selectedByIndex.set(frame.stateIndex, frame);
  }

  return {
    totalStatesInTrace: entries.length,
    uniqueDomStatesFound: framesByState.size,
    violatingStatesFound: entries.filter((entry) => (entry.metadata.violations ?? []).length > 0).length,
    distinctViolationsFound: framesByViolation.size,
    selectedForVisualReview: selectedByIndex.size,
    maxFramesCap: maxFrames,
    keyExtractors,
    frames: [...selectedByIndex.values()].sort((a, b) => a.stateIndex - b.stateIndex),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

/**
 * Check the fields churn reads, so a Bombadil schema change fails here with a clear
 * message instead of silently collapsing every state into one.
 */
function assertTraceEntry(value: unknown, lineNumber: number): asserts value is TraceEntry {
  const fail = (problem: string): never => {
    throw new Error(`Line ${lineNumber} of the trace export ${problem}. Expected \`bombadil trace --json\` output (Bombadil 0.9).`);
  };
  if (!isRecord(value) || typeof value.index !== 'number') fail('has no numeric "index"');
  const { metadata } = value as Record<string, unknown>;
  if (!isRecord(metadata)) return fail('has no "metadata"');
  if (!isRecord(metadata.state) || typeof metadata.state.url !== 'string') fail('has no "metadata.state.url"');
  if (!Array.isArray(metadata.snapshots)) fail('has no "metadata.snapshots" array');
  if (metadata.violations !== undefined && !Array.isArray(metadata.violations)) fail('has a non-array "metadata.violations"');
}

/**
 * Bombadil ends a trace with one record that is not a state: `{ action, error: { kind, message? } }`.
 * The kind is `time_limit` after a full run.
 */
function isEndRecord(value: unknown): value is { error: Record<string, unknown> } {
  return isRecord(value) && !('metadata' in value) && isRecord(value.error);
}

export function parseTraceJsonl(rawJsonl: string): ParsedTrace {
  const records = rawJsonl
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line): unknown => JSON.parse(line));

  let runError: string | null = null;
  const last = records.at(-1);
  if (isEndRecord(last)) {
    records.pop();
    if (last.error.kind !== 'time_limit') runError = String(last.error.message ?? last.error.kind);
  }

  const entries = records.map((record, recordIndex) => {
    assertTraceEntry(record, recordIndex + 1);
    return record;
  });
  return { entries, runError };
}

function exportTrace(bombadilBin: string, tracePath: string, screenshotsDir: string): string {
  const traceArgs = ['trace', tracePath, '--json', '--screenshots', screenshotsDir];
  const options = { encoding: 'utf8', maxBuffer: 512 * 1024 * 1024 } as const;
  try {
    return execFileSync(bombadilBin, traceArgs, options);
  } catch (error) {
    const missingBinary = isRecord(error) && error.code === 'ENOENT';
    if (bombadilBin !== 'bombadil' || !missingBinary) throw error;
    return execFileSync('npx', ['--no-install', 'bombadil', ...traceArgs], options);
  }
}

function main(): void {
  const args = parseArgs(process.argv);
  const outDir = path.resolve(args.out);
  const screenshotsDir = args.screenshotsDir
    ? path.resolve(args.screenshotsDir)
    : path.join(outDir, 'screenshots');

  fs.mkdirSync(outDir, { recursive: true });

  let rawJsonl: string;
  if (args.jsonl) {
    rawJsonl = fs.readFileSync(path.resolve(args.jsonl), 'utf8');
  } else {
    fs.mkdirSync(screenshotsDir, { recursive: true });
    rawJsonl = exportTrace(args.bombadilBin, path.resolve(args.trace), screenshotsDir);
  }

  const { entries, runError } = parseTraceJsonl(rawJsonl);
  const slice = sliceTrace(entries, {
    keyExtractors: args.keyExtractors,
    maxFrames: args.maxFrames,
    screenshotsDir,
  });
  const manifest = {
    sourceTrace: path.resolve(args.trace || args.jsonl),
    runError,
    ...slice,
    frames: slice.frames.map((frame) => ({
      ...frame,
      screenshot: frame.screenshot ? path.relative(outDir, frame.screenshot) : null,
    })),
  };

  const manifestPath = path.join(outDir, 'review-manifest.json');
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));

  console.log(
    `Sliced ${manifest.totalStatesInTrace} trace states -> ${manifest.uniqueDomStatesFound} unique DOM states ` +
      `(${manifest.distinctViolationsFound} distinct violations across ${manifest.violatingStatesFound} states). ` +
      `Selected ${manifest.selectedForVisualReview} frames for VLM review: ${manifestPath}`
  );
  if (runError !== null) {
    console.warn(`Warning: Bombadil stopped early with "${runError}". This slice covers only part of the time limit.`);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
