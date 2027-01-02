import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { openDirectedTest, readUsedSeconds } from '../scripts/directed-test.ts';

const PAGE = `<!doctype html><title>Fixture</title>
<style>
  @keyframes spin { to { transform: rotate(1turn) } }
  @keyframes open { from { opacity: 0 } }
  @keyframes glow { from { opacity: 0.5 } }
  .glow { animation: glow 2s }
  #spinner { width: 20px; height: 20px; animation: spin 1s linear infinite }
  #dialog { animation: open 400ms }
</style>
<div id="spinner"></div>
<button onclick="dialog.hidden = false">Open</button>
<button onclick="setTimeout(async () => { list.textContent = await (await fetch('/slow')).text() }, 200)">Load</button>
<button onclick="throw new Error('boom')">Break</button>
<button onclick="this.classList.add('glow')">Glow</button>
<div id="dialog" role="dialog" hidden>Dialog</div>
<p id="list">empty</p>
<div style="position: relative; width: 200px"><button>Under</button><div id="cover" style="position: absolute; inset: 0"></div></div>
`;
const STREAMING_PAGE = `${PAGE}<script>fetch('/stream')</script>`;
const LOADING_PAGE = `${PAGE}<script>fetch('/slow').then(async (answer) => { list.textContent = await answer.text() })</script>`;

async function withFixture(run: (input: { url: string; runDir: string }) => Promise<void>) {
  const server = http.createServer((request, response) => {
    if (request.url === '/stream') response.writeHead(200).write('open');
    else if (request.url === '/slow') setTimeout(() => response.end('loaded'), 500);
    else {
      const pages: Record<string, string> = { '/streaming': STREAMING_PAGE, '/loading': LOADING_PAGE };
      response.writeHead(200, { 'Content-Type': 'text/html' }).end(pages[request.url ?? ''] ?? PAGE);
    }
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const runDir = fs.mkdtempSync(path.join(os.tmpdir(), 'churn-directed-'));
  try {
    await run({ url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/`, runDir });
  } finally {
    server.closeAllConnections();
    server.close();
    fs.rmSync(runDir, { recursive: true });
  }
}

const needsChrome = { skip: process.env.CHROME ? false : 'set CHROME to a Chromium binary' };

test('records each step after the page is still', needsChrome, async () => {
  await withFixture(async ({ url, runDir }) => {
    const directed = await openDirectedTest({
      url: `${url}streaming`,
      runDir,
      name: 'first',
      observe: () => ({
        list: document.querySelector('#list')?.textContent,
        dialogOpacity: getComputedStyle(document.querySelector('#dialog')!).opacity,
      }),
    });
    const { page } = directed;
    const button = (name: string) => page.getByRole('button', { name }).click();

    const opened = await directed.step('open the dialog', () => button('Open'));
    const missing = await directed.step('click a button that is not there', () => button('Nothing'), { mayFail: true });
    const loaded = await directed.step('load the list', () => button('Load'));
    const broken = await directed.step('break', () => button('Break'));
    await directed.close();

    assert.deepEqual(opened.state, { list: 'empty', dialogOpacity: '1' });
    assert.match(missing.failure ?? '', /Timeout/);
    assert.deepEqual(loaded.state, { list: 'loaded', dialogOpacity: '1' });
    assert.deepEqual(broken.problems, ['page error: boom']);

    const steps = fs.readFileSync(path.join(runDir, 'directed/first/steps.jsonl'), 'utf8').trim().split('\n');
    assert.equal(steps.length, 5, 'the loaded page and the four steps');
    for (const step of [opened, missing, loaded, broken]) assert.ok(fs.existsSync(step.screenshot));
  });
});

test('starts the clock when the page has its data', needsChrome, async () => {
  await withFixture(async ({ url, runDir }) => {
    const observe = () => ({ list: document.querySelector('#list')?.textContent });
    const directed = await openDirectedTest({ url: `${url}loading`, runDir, name: 'first', observe });
    await directed.close();

    const loaded = JSON.parse(fs.readFileSync(path.join(runDir, 'directed/first/steps.jsonl'), 'utf8'));
    assert.deepEqual(loaded.state, { list: 'loaded' });
    assert.ok(readUsedSeconds(runDir) < 1, 'the 0.5 s of loading and the quiet network are not counted');
  });
});

test('does not wait for a decorative animation', needsChrome, async () => {
  await withFixture(async ({ url, runDir }) => {
    const directed = await openDirectedTest({ url, runDir, name: 'first' });
    const start = Date.now();
    await directed.step('click a button that glows', () => directed.page.getByRole('button', { name: 'Glow' }).click());
    const seconds = (Date.now() - start) / 1000;
    await directed.close();

    assert.ok(seconds < 1.5, `the step took ${seconds} s, and the glow takes 2 s`);
  });
});

test('stops at a failed step, with the full reason and the names of the controls on the page', needsChrome, async () => {
  await withFixture(async ({ url, runDir }) => {
    const directed = await openDirectedTest({ url, runDir, name: 'first' });
    const button = (name: string) => directed.page.getByRole('button', { name }).click();

    const wrongName = await directed.step('wrong name', () => button('Opne')).catch((error: Error) => error.message);
    const covered = await directed.step('covered', () => button('Under')).catch((error: Error) => error.message);
    await directed.close();

    assert.match(String(wrongName), /Stopped at "wrong name"/);
    assert.match(String(wrongName), /button "Open"/);
    assert.match(String(covered), /id="cover".* intercepts pointer events/);
    assert.ok(String(covered).split('\n').length < 25, 'the retries of Playwright are not repeated');

    const steps = fs.readFileSync(path.join(runDir, 'directed/first/steps.jsonl'), 'utf8').trim().split('\n');
    assert.equal(steps.length, 3, 'a failed step is recorded before the script stops');
  });
});

test('counts the page time of all scripts of a run, and refuses to open a page after the limit', needsChrome, async () => {
  await withFixture(async ({ url, runDir }) => {
    const first = await openDirectedTest({ url, runDir, name: 'first', limitSeconds: 3 });
    // The limit can come during the action or while the step is recorded.
    const stepUntilTheLimit = async () => {
      for (;;) await first.step('again');
    };
    await assert.rejects(stepUntilTheLimit, /page time of 3 seconds is used/);

    assert.equal(Math.round(readUsedSeconds(runDir)), 3);
    await assert.rejects(openDirectedTest({ url, runDir, name: 'second', limitSeconds: 3 }), /page time is used/);
  });
});
