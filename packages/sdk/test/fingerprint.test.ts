import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { fingerprint, missing, raised } from '../src/fingerprint.ts';
import { solid } from '../src/index.ts';
import { build, box } from './helpers.ts';

const src = fileURLToPath(new URL('../src/', import.meta.url));

test('small losses pass, large ones and missing things are named, and nothing is ever lowered', () => {
  const old = { lamps: { yard: [40, 900] }, solids: { 'yard, stone': [3, 500], 'hall, stone': [1, 80] }, meshes: { crate: [1000, 10] } };
  assert.deepEqual(missing(old, { ...old, lamps: { yard: [33, 850] } }), []);
  const lost = missing(old, { lamps: { yard: [40, 600] }, solids: { 'yard, stone': [3, 500] }, meshes: { crate: [100, 10] } });
  assert.equal(lost.length, 3);
  assert.equal(lost[0], "lamps in 'yard': light 900 -> 600"); assert.equal(lost[1], "solid 'hall, stone' is gone"); assert.equal(lost[2], "mesh 'crate': triangles 1000 -> 100");
  const next = raised(old, { lamps: { yard: [36, 900] }, solids: { 'yard, stone': [3, 900] }, meshes: { crate: [1000, 10], barrel: [50, 1] } });
  assert.deepEqual(next, { lamps: { yard: [40, 900] }, solids: { 'yard, stone': [3, 900], 'hall, stone': [1, 80] }, meshes: { crate: [1000, 10], barrel: [50, 1] } });
});

test('solid area counts copies and their size', async () => {
  const open = await build((zone) => { for (const [i, s] of [1, 2].entries()) { const b = box(`crate ${i}`); b.scale.setScalar(s); b.position.x = i * 5; zone.scene.add(solid(b)); } });
  const solids = Object.values(fingerprint(open).solids);
  assert.ok(Math.abs(solids.reduce((s, r) => s + r[1], 0) - 30) < 0.1, JSON.stringify(solids)); // 6 and 24 m2
});

test('a call swallowed by a comment stops the build, until it is accepted', () => {
  const dir = mkdtempSync(join(tmpdir(), 'wshard-print-'));
  try {
    const zone = join(dir, 'yard'), file = join(zone, 'fingerprint.full.json'), out = join(dir, 'out', 'yard.wspack');
    mkdirSync(zone); writeFileSync(join(dir, 'pnpm-workspace.yaml'), '');
    const three = import.meta.resolve('three'), write = (lamps: string): void => writeFileSync(join(zone, 'zone.ts'), `
import * as THREE from '${three}'; import { defineZone } from '${src}index.ts';
export default defineZone({ slug: 'yard' }, (zone) => {
  zone.scene.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial({ name: 'crate' })));
  const lamps = () => { for (let i = 0; i < 5; i++) { const l = new THREE.PointLight('#ffcc88', 5, 10); l.position.x = i; zone.scene.add(l); } };
  /* the yard's light */ ${lamps}
});`);
    const run = (...more: string[]) => { const r = spawnSync(process.execPath, [join(src, 'cli.ts'), ...more], { cwd: dir, encoding: 'utf8', env: { ...process.env, WSHARD_SHADERS: 'off' } }); return { status: r.status, text: r.stdout + r.stderr }; };
    write('lamps();');
    let r = run('build', zone, '--no-cook'); assert.equal(r.status, 0, r.text); assert.match(r.text, /is new: commit it/);
    const first = readFileSync(file, 'utf8'), bytes = readFileSync(out);
    // The file is not part of the zone's source, or it would change the pack.
    r = run('build', zone, '--no-cook'); assert.equal(r.status, 0, r.text); assert.deepEqual(readFileSync(out), bytes);
    write('// lamps();');
    r = run('build', zone, '--no-cook'); assert.equal(r.status, 1);
    assert.match(r.text, /^yard has lost something since its last good build: lamps in '[^']+' is gone\. If that is meant, build again with --accept$/m);
    assert.deepEqual(readFileSync(out), bytes, 'the good pack is still there'); assert.equal(readFileSync(file, 'utf8'), first);
    r = run('build', zone, '--no-cook', '--out', join(dir, 'trial.wspack')); assert.equal(r.status, 1, 'a trial is compared too'); assert.ok(!existsSync(join(dir, 'trial.wspack')));
    r = run('check', zone); assert.equal(r.status, 1); assert.match(r.text, /lamps in/);
    r = run('build', zone, '--no-cook', '--accept'); assert.equal(r.status, 0, r.text); assert.ok(!readFileSync(file, 'utf8').includes('"lamps": {\n'));
    r = run('build', zone, '--no-cook'); assert.equal(r.status, 0, r.text);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
