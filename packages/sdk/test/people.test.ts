// Whoever lives in a new zone: made in the zone's own code, without a game, and gone with their folder.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { Ground, writeLife, type Life, type LifeRecipe, type Move } from '../src/life-kit.ts';
import { createZone, typeFaults } from '../src/own-repo.ts';
import { encodePack } from '../src/pack.ts';
import { buildZone } from '../src/run.ts';

const sdk = join(import.meta.dirname, '..'), at = realpathSync(mkdtempSync(join(tmpdir(), 'people-'))), from = process.cwd(), quiet = <T>(run: () => T): T => { const log = console.log; console.log = () => {}; try { return run(); } finally { console.log = log; } };
after(() => { process.chdir(from); rmSync(at, { recursive: true, force: true }); });
for (const f of ['.git', 'node_modules/@engine2']) mkdirSync(join(at, f), { recursive: true });
writeFileSync(join(at, 'package.json'), JSON.stringify({ dependencies: { '@engine2/sdk': 'file:sdk.tgz' } })); writeFileSync(join(at, 'sdk.tgz'), '');
symlinkSync(sdk, join(at, 'node_modules/@engine2/sdk')); for (const n of ['three', '@types']) symlinkSync(join(sdk, 'node_modules', n), join(at, 'node_modules', n));
process.chdir(at); quiet(() => createZone('mill'));

const flat = new Ground(); flat.add([-99, 2, -99], [-99, 2, 99], [99, 2, -99]); flat.add([99, 2, 99], [99, 2, -99], [-99, 2, 99]);
const recipe = ((await import(pathToFileURL(join(at, 'mill/people/index.ts')).href)) as { default: LifeRecipe }).default, make = (ground: Ground): Promise<Life> => recipe.make(undefined, '', ground, undefined as never);

test('a new zone has somebody who walks and talks, and a dog, and its types are fine', async () => {
  assert.deepEqual(quiet(() => typeFaults(join(at, 'mill'))), []);
  assert.equal(recipe.imports, '');
  const life = await make(flat); assert.equal(life.zone, 'mill'); assert.ok(writeLife(life).length > 10_000);
  assert.deepEqual(life.actors.map((a) => [a.name, a.manner.word, a.says!.length > 0, a.plan.filter((g) => 'way' in g).length]), [['Ansa', 'Talk', true, 2], ['Rusty', 'Pet', true, 2]]);
  // They stand on what is there, and go the same time beside each other.
  assert.ok(life.actors.every((a) => a.plan.every((g) => ('way' in g ? g.way : [g.at]).every((p) => p.y === 2))));
  const long = life.actors.map((a) => a.plan.reduce((s, g) => s + ('way' in g ? g.way.slice(0, -1).reduce((k, p) => k + p.seconds, 0) : g.seconds), 0)); assert.ok(Math.abs(long[0]! - long[1]!) < 1e-6);
});

test('no foot goes into the ground or slides on it', async () => {
  const { corners: c, moves, forms } = await make(flat);
  const where = (m: Move, i: number, v: number): [number, number] => { const t = m.moments[i % m.moments.length]!, b = c.bones[v * 4]! * 12, row = (r: number): number => [0, 1, 2].reduce((s, k) => s + t[b + r * 4 + k]! * c.position[v * 3 + k]!, t[b + r * 4 + 3]!); return [row(1), row(2)]; };
  for (const m of moves) {
    const own = [...new Set(forms[m.skeleton ?? 0]!.levels[0]!)], back = m.speed * m.seconds / m.moments.length; let low = Infinity, slides = 0;
    m.moments.forEach((_, i) => { let lowest = Infinity; for (const v of own) { const [y, z] = where(m, i, v), [y2, z2] = where(m, i + 1, v); lowest = Math.min(lowest, y); if (y < .002 && y2 < .002) slides = Math.max(slides, Math.abs(z2 - z + back)); } low = Math.min(low, lowest); assert.ok(lowest < .01, `${m.name}: nothing touches the ground at moment ${i}`); });
    assert.ok(low > -.005, `${m.name}: ${low} m`); assert.ok(slides < .01, `${m.name} slides ${slides} m`);
  }
});

test('where nothing is solid, one sentence says so', () => assert.rejects(make(new Ground()), /Nothing solid to stand on at 5\.0, 23\.0\.\n {2}Fix: /));

test('without the folders of its people and its hero the zone builds as before', async () => {
  const file = join(at, 'mill/zone.ts'), built = async (): Promise<Buffer> => { const { pack, data } = await buildZone(file, { source: 'the same' }); return Buffer.concat(encodePack(pack, data)); };
  const before = await built(); for (const f of ['people', 'heroes']) rmSync(join(at, 'mill', f), { recursive: true });
  assert.ok(before.equals(await built())); assert.deepEqual(quiet(() => typeFaults(join(at, 'mill'))), []);
});
