// A test that can't start its browser, or that isn't done in time, has to be red, and its file has to end. On 30 December one test of
// `inside.test.ts` waited 63 s for a Chrome that never came, its server stayed open, and so the run of all files stood still.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

/** One test file by itself. `code` is null where it had to be ended after so many ms. */
async function runs(file: string, env: Record<string, string>, ms: number, ...more: string[]) {
  const { NODE_TEST_CONTEXT: _, ...rest } = process.env;
  const child = spawn(process.execPath, ['--no-warnings', '--test-reporter=tap', ...more, join(import.meta.dirname, file)], { env: { ...rest, ...env }, stdio: ['ignore', 'pipe', 'ignore'] });
  let text = '';
  child.stdout.on('data', (d) => { text += d; });
  const late = setTimeout(() => child.kill('SIGKILL'), ms);
  const code = await new Promise<number | null>((r) => child.once('close', r));
  clearTimeout(late);
  return { code, failed: Number(/^# fail (\d+)/m.exec(text)?.[1] ?? 0), text };
}

const files = readdirSync(import.meta.dirname).filter((f) => f.endsWith('.test.ts') && /\bChrome\.start\(/.test(readFileSync(join(import.meta.dirname, f), 'utf8')) && f !== 'ends.test.ts');
test('a file whose Chrome quits at once ends, and it is red', async () => {
  assert.ok(files.length > 15, `${files.length} files start Chrome`);
  await Promise.all(files.map(async (file) => {
    const { code, failed } = await runs(file, { CHROME: '/usr/bin/false', WEBKIT: '' }, 60_000);
    assert.ok(code !== null, `${file} never ended`);
    assert.ok(code !== 0 && failed > 0, `${file} ended with ${code}, ${failed} red`);
  }));
});

test('a test that runs out of time closes its browser, and the file ends red', async () => {
  const { code, failed, text } = await runs('inside.test.ts', { LIMIT: '4000' }, 60_000, '--test-name-pattern=^Chrome on a computer, its first visit, late worker');
  assert.ok(code !== null, 'it never ended');
  assert.deepEqual([code, failed], [1, 1], text);
  assert.match(text, /not done after 4 s/);
});
