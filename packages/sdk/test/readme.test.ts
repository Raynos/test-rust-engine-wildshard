import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import ts from 'typescript';

const KIT = join(import.meta.dirname, '..');

/** What TypeScript says of a file that isn't on disk but would lie beside this one. */
function faults(text: string): string[] {
  const { options } = ts.parseJsonConfigFileContent(ts.readConfigFile(join(KIT, 'tsconfig.json'), ts.sys.readFile).config, ts.sys, KIT);
  const file = join(import.meta.dirname, 'example.ts'), host = ts.createCompilerHost(options), { fileExists, getSourceFile } = host;
  host.fileExists = (f) => f === file || fileExists(f);
  host.getSourceFile = (f, version, ...more) => (f === file ? ts.createSourceFile(f, text, version, true) : getSourceFile(f, version, ...more));
  return ts.getPreEmitDiagnostics(ts.createProgram([file], options, host)).map((d) => ts.flattenDiagnosticMessageText(d.messageText, '\n'));
}

test('an example of the README with its imports passes the typecheck of a new zone', () => {
  const blocks = [...readFileSync(join(KIT, 'README.md'), 'utf8').matchAll(/^```ts\n([^]*?)^```$/gm)].map((m) => m[1]!);
  const whole = blocks.filter((b) => b.startsWith('import '));
  assert.ok(whole.some((b) => b.includes('defineZone(')) && whole.some((b) => b.includes('CarryList')), 'the two whole files are there');
  for (const b of whole) assert.deepEqual(faults(b), [], b);
  assert.deepEqual(faults("import type { Nobody } from '@engine2/sdk';\nexport type A = Nobody;"), [`Module '"@engine2/sdk"' has no exported member 'Nobody'.`]);
});
