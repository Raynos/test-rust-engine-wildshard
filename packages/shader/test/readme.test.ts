import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import * as api from '../src/index.ts';
import * as port from '../src/port/index.ts';

// The examples that stand alone must run as written, and every name the README imports must exist.
test('the README\'s examples run', () => {
  const text = readFileSync(new URL('../README.md', import.meta.url), 'utf8'), blocks = [...text.matchAll(/```ts\n([\s\S]*?)```/g)].map((m) => m[1]);
  for (const [, names, from] of text.matchAll(/import \{ ([^}]+) \} from '@engine2\/shader(\/port)?'/g)) for (const n of names.split(', ')) assert.ok(n in (from ? port : api), n);
  let ran = 0;
  for (const b of blocks) {
    if (/@engine2\/sdk|\/check'|\/port'/.test(b)) continue;
    const code = b.replace(/^import .*$/gm, '').replace(/^export /gm, '').replace(/wgslFn<[^>]*>/g, 'wgslFn');
    new Function(...Object.keys(api), code)(...Object.values(api)); ran++;
  }
  assert.equal(ran, 3);
});
