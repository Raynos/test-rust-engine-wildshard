// More lamps than the picture looks at: each command says it once, in plain words, and blames nobody else.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { LAMPS } from '../src/limits.ts';

const at = mkdtempSync(join(tmpdir(), 'lamps-')), src = new URL('../src/', import.meta.url), three = pathToFileURL(createRequire(import.meta.url).resolve('three')).href.replace(/three\.cjs$/, 'three.module.js');
after(() => rmSync(at, { recursive: true, force: true }));
const zone = (many: number): void => {
  mkdirSync(join(at, 'mill'), { recursive: true }); mkdirSync(join(at, '.git'), { recursive: true });
  writeFileSync(join(at, 'mill', 'zone.ts'), `import { BoxGeometry, Mesh, MeshStandardMaterial } from '${three}';
import { defineZone, solid } from '${new URL('index.ts', src).href}';
export default defineZone({ slug: 'mill', name: 'Mill', seed: 1 }, (zone) => {
  zone.scene.add(solid(new Mesh(new BoxGeometry(500, 1, 500), new MeshStandardMaterial({ color: '#667755' }))));
  zone.spawn([0, 1, 0]);
  const room = zone.space('room', {}, () => {});
  for (let i = 0; i < ${many}; i++) (i % 2 ? room : zone).light({ at: [i % 16 * 10 - 80, 4, Math.floor(i / 16) * 10 - 80], range: 8 });
});
`);
};
// Any file does for a cook: nothing gets as far as asking it.
const wshard = (...args: string[]): { status: number | null; said: string } => { const r = spawnSync(process.execPath, [fileURLToPath(new URL('cli.ts', src)), ...args], { cwd: at, encoding: 'utf8', env: { ...process.env, WSHARD_COOK: process.execPath, WSHARD_SHADERS: 'off' } }); return { status: r.status, said: r.stdout + r.stderr }; };

test('one lamp too many is said once by build, check and hand-in, as the author\'s to mend', () => {
  zone(LAMPS + 1);
  for (const args of [['build', 'mill', '--no-cook'], ['check', 'mill'], ['hand-in', 'mill']]) {
    const { status, said } = wshard(...args);
    assert.equal(status, 1, said); assert.equal(said.split(`The zone has ${LAMPS + 1} lamps, and only the first ${LAMPS} shine: 1 too many.`).length, 2, `${args[0]}: ${said}`);
    assert.doesNotMatch(said, /fault in the SDK|cli\.ts|node:internal/, args[0]);
  }
});

test('as many as shine are fine', () => {
  zone(LAMPS); const { status, said } = wshard('build', 'mill', '--no-cook');
  assert.equal(status, 0, said); assert.doesNotMatch(said, /too many/);
});
