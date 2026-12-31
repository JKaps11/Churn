import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { parseTraceJsonl, sliceTrace } from '../scripts/slice-bombadil-trace.ts';

const FIXTURE_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures/bombadil-0.9-sandbox-cart');
const rawTrace = zlib.gunzipSync(fs.readFileSync(path.join(FIXTURE_DIR, 'trace.jsonl.gz'))).toString('utf8');
const { entries, runError } = parseTraceJsonl(rawTrace);

test('slices a real Bombadil 0.9 trace into unique uiState frames and distinct violations', () => {
  const manifest = sliceTrace(entries, { screenshotsDir: path.join(FIXTURE_DIR, 'screenshots') });

  assert.equal(runError, null);
  assert.equal(manifest.totalStatesInTrace, 160);
  assert.equal(manifest.uniqueDomStatesFound, 6);
  assert.equal(manifest.violatingStatesFound, 4);
  assert.equal(manifest.distinctViolationsFound, 2);
  assert.deepEqual(
    manifest.frames.map((frame) => frame.stateIndex),
    [0, 1, 5, 89, 153, 154]
  );

  const violationFrames = manifest.frames.filter((frame) => frame.reason === 'violation');
  assert.deepEqual(
    violationFrames.map((frame) => frame.violatedProperty),
    ['noHorizontalOverflow', 'noHorizontalOverflow']
  );
  assert.ok(
    violationFrames.every((frame) => {
      const uiState = frame.domState.uiState;
      return typeof uiState === 'object' && uiState !== null && !Array.isArray(uiState) && uiState.hasHorizontalOverflow === true;
    })
  );
  assert.ok(manifest.frames.every((frame) => frame.screenshot !== null && fs.existsSync(frame.screenshot)));
});

test('fails loudly when the key extractor is missing instead of collapsing every state into one', () => {
  assert.throws(() => sliceTrace(entries, { keyExtractors: ['notAnExtractor'] }), /no snapshot named notAnExtractor/);
});

test('rejects trace lines that are not Bombadil 0.9 output', () => {
  assert.throws(() => parseTraceJsonl('{"index":0,"url":"http://x/","snapshots":[]}'), /Line 1 .* has no "metadata"/);
});

test('drops the end record of a full run', () => {
  const endRecord = '{"action":"Back","action_template_key":"60e839e3a8241847","error":{"kind":"time_limit"}}';
  const finished = parseTraceJsonl(`${rawTrace.trimEnd()}\n${endRecord}\n`);

  assert.equal(finished.runError, null);
  assert.equal(finished.entries.length, entries.length);
});

test('keeps the states of a run that stopped early and reports why it stopped', () => {
  const endRecord = '{"action":null,"action_template_key":null,"error":{"kind":"failed","message":"no actions available"}}';
  const stopped = parseTraceJsonl(`${rawTrace.trimEnd()}\n${endRecord}\n`);

  assert.equal(stopped.runError, 'no actions available');
  assert.equal(stopped.entries.length, entries.length);
});
