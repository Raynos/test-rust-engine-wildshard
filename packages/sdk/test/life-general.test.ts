// The engine knows bodies, movements, places, offers and talks, and nobody in particular.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { person, PERSON, writeLife, type Actor, type Bone, type Corners, type Life, type Move, type Place, type Step } from '../src/life.ts';

const root = fileURLToPath(new URL('../../../', import.meta.url));

test("the engine's part of it names no zone and no kind of anybody", () => {
  const files = ['crates/actors/src/lib.rs', 'crates/actors/src/plan.rs', 'crates/actors/src/talk.rs', 'crates/format/src/life.rs', 'crates/format/src/life/body.rs', 'crates/gpu/src/bodies.rs', 'crates/gpu/src/wgsl/bodies.wgsl', 'crates/client/src/actors.rs', 'crates/client/src/cast.rs', 'crates/client/src/reach.rs', 'crates/cook/src/life.rs'];
  const zones = readdirSync(join(root, 'zones')).flatMap((z) => [z, z.replaceAll('-', ' '), z.replaceAll('-', '')]), kinds = ['cowboy', 'sheriff', 'miner', 'villager', 'merchant', 'dog', 'horse', 'bird', 'sheep', 'child', 'woman'];
  for (const f of files) {
    const text = readFileSync(join(root, f), 'utf8').toLowerCase();
    for (const word of [...zones, ...kinds]) assert.ok(!new RegExp(`\\b${word}s?\\b`).test(text), `${f} knows of "${word}"`);
  }
});

/** A block round each joint, all of it hung on that bone. */
function blocks(joints: readonly (readonly number[])[], half: number): Corners & { index: Uint32Array } {
  const position: number[] = [], normal: number[] = [], bones: number[] = [], index: number[] = [];
  joints.forEach((j, bone) => {
    for (const axis of [0, 1, 2]) for (const side of [-1, 1]) {
      const at = position.length / 3, [u, v] = [(axis + 1) % 3, (axis + 2) % 3];
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) { const p = [...j]; p[axis]! += side * half; p[u]! += a * half; p[v]! += b * half; position.push(...p); normal.push(...[0, 1, 2].map((k) => (k === axis ? side : 0))); bones.push(bone, 0, 0, 0); }
      index.push(...(side > 0 ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]).map((k) => at + k));
    }
  });
  const n = position.length / 3;
  return { position: Float32Array.from(position), normal: Float32Array.from(normal), uv: new Float32Array(n * 2), bones: Uint8Array.from(bones), weights: Float32Array.from({ length: n * 4 }, (_, i) => (i % 4 ? 0 : 1)), colour: new Float32Array(n * 4).fill(0.5), stuff: new Float32Array(n * 3), kind: new Uint16Array(n), index: Uint32Array.from(index) };
}
/** Every bone goes up and down a little, each at its own time. */
const sways = (name: string, bones: number, skeleton: number, speed: number, high: number): Move => ({
  name, skeleton, seconds: 1, loops: true, speed,
  moments: Array.from({ length: 8 }, (_, k) => Float32Array.from({ length: bones * 12 }, (_, i) => (i % 12 === 7 ? high * Math.sin((k / 8 + (i / 12 | 0) / bones) * 2 * Math.PI) : [0, 5, 10].includes(i % 12) ? 1 : 0))),
});

function madeUp(): Life {
  const two = [[0, 1, 0], [0, 1.6, 0]], four = [[0, 0.5, 0], [0, 0.6, 0.4], [0.15, 0.2, 0.3], [-0.15, 0.2, -0.3]], wings = [[0, 0, 0], [0.2, 0, 0], [-0.2, 0, 0]], all = [two, four, wings].map((j, i) => blocks(j, [0.2, 0.1, 0.06][i]!));
  const starts = all.map((_, i) => all.slice(0, i).reduce((n, b) => n + b.position.length / 3, 0)), join3 = (k: 'position' | 'normal' | 'uv' | 'weights' | 'colour' | 'stuff'): Float32Array => Float32Array.from(all.flatMap((b) => [...b[k]]));
  const skeletons = [two, four, wings].map((j): Bone[] => j.map((joint, i) => ({ joint, ...(i ? { parent: 0 } : {}) })));
  const place = (x: number, z: number, yaw = 0): Place => ({ x, y: 0, z, yaw }), step = (x: number, z: number, seconds: number, y = 0): Step => ({ x, y, z, yaw: 0, seconds });
  const road = [step(0, 0, 4), step(0, 5, 3), step(4, 5, 0)], ring = (high: number): Step[] => Array.from({ length: 13 }, (_, i) => step(9 * Math.cos(i * Math.PI / 6), 9 * Math.sin(i * Math.PI / 6), i < 12 ? 1 : 0, high));
  // Whoever takes no notice of anybody needs no word.
  const alone = { ...PERSON, word: '', reach: 0, notices: 0 };
  const dog: Actor = { id: 'dog', name: 'Moss', form: 1, look: 0, talks: 1, manner: { ...alone, notices: 3 }, plan: [{ way: road, does: 1 }, { way: road, does: 1, back: true }] };
  return {
    zone: 'nowhere-yet', skeletons, picture: undefined, shading: 'fn body_look(b: BodyIn) -> BodyOut { return BodyOut(b.colour.rgb * body_number(0u).rgb, 0.0, 0.8, 1.0, vec3f(0.0), true, 1.0); }',
    corners: { position: join3('position'), normal: join3('normal'), uv: join3('uv'), weights: join3('weights'), colour: join3('colour'), stuff: join3('stuff'), bones: Uint8Array.from(all.flatMap((b) => [...b.bones])), kind: Uint16Array.from(all.flatMap((b) => [...b.kind])) },
    forms: all.map((b, i) => ({ levels: [b.index.map((v) => v + starts[i]!)], until: [10, 20, 30] as const, tall: [1.8, 0.8, 0.2][i]!, round: 1, skeleton: i })), looks: [[[1, 0.9, 0.8]], [[0.2, 0.2, 0.3]]],
    moves: [sways('stands', 2, 0, 0, 0.01), sways('trots', 4, 1, 1.4, 0.03), sways('flaps', 3, 2, 5, 0.1), sways('strolls', 2, 0, 1.2, 0.03)],
    actors: [
      person({ id: 'keeper', name: 'Ansa', form: 0, look: 0, talks: 0, plan: [{ at: place(0, 0), seconds: 20, does: 0 }, { way: road, does: 3 }, { at: place(4, 5), seconds: 10, does: 0 }, { way: road, does: 3, back: true }], says: [{ says: 'You are up late.', when: [['hour', '>', 22]] }, { says: 'Good day.', answers: [{ says: 'Whose dog is that?', next: 2 }, { says: 'Good day.' }] }, { says: 'Moss is nobody’s.', next: -1 }] }),
      dog,
      ...Array.from({ length: 12 }, (_, i): Actor => ({ id: `gull-${i}`, form: 2, look: 1, size: 0.8 + i / 30, talks: 2, manner: alone, ahead: i * 0.37, plan: [{ way: ring(12 + (i % 3)), does: 2 }] })),
    ],
  };
}

test('a zone that nobody has heard of gets a keeper who talks, a dog and a flock', (t) => {
  const chunks = writeLife(madeUp()), tool = [process.env.WSHARD_COOK, ...['target-cook', 'target'].map((d) => join(root, d, 'release/cook'))].find((p) => p && existsSync(p));
  if (!tool) { t.skip('there is no cook here'); return; }
  const dir = mkdtempSync(join(tmpdir(), 'wslife-'));
  try {
    writeFileSync(join(dir, 'in'), chunks);
    // It reads the file as a page does, and compiles the shading together with the engine's.
    const run = spawnSync(tool, ['life', join(dir, 'in'), join(dir, 'out.wslife')], { encoding: 'utf8' });
    assert.equal(run.status, 0, run.stderr); assert.match(run.stdout, /14 actors of 3 forms, 4 movements/);
    writeFileSync(join(dir, 'in'), writeLife({ ...madeUp(), shading: 'fn body_look(b: BodyIn) -> BodyOut {\n  return nothing;\n}' }));
    const bad = spawnSync(tool, ['life', join(dir, 'in'), join(dir, 'out.wslife')], { encoding: 'utf8' });
    assert.notEqual(bad.status, 0); assert.match(bad.stderr, /the shading of its bodies, line 2/);
  } finally { rmSync(dir, { recursive: true }); }
});
