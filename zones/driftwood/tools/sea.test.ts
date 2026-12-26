// The sea's waves as its shader has them, run here in 32 bits like on the card: they begin anew without a jump, their lean is that of their height,
// and rounding their speeds changed next to nothing. node --test zones/driftwood/tools/sea.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ENGINE } from '../../../packages/shader/src/fn.ts';
import { Build } from '../../../packages/shader/src/ir.ts';
import { Exec, type Val } from '../../../packages/shader/src/lang/exec.ts';
import { parse } from '../../../packages/shader/src/lang/parse.ts';
import { evaluator, INPUT_LANES, INPUTS, tape } from '../../../packages/shader/src/tape.ts';
import { rounded, ROUND, sea } from '../shaders/water.ts';
import { SWELL_RIDE, swellTab, WAVES, waveW } from '../src/room/world/sea.ts';

const text = (sea as unknown as { module: { wgsl: string } }).module.wgsl;
/** One function of the sea's text by itself, with those it calls: place, the four numbers of a point, seconds. */
function run(name: string, lanes: number): (x: number, z: number, k: readonly number[], t: number) => number[] {
  const fns = [...text.matchAll(/^fn (\w+)\([^]*?^}/gm)].filter((m) => /_(train|swell)(_lean)?$/.test(m[1]!)).map((m) => m[0]), B = new Build(), unit = parse(fns.join('\n'), 'wgsl', 'sea');
  const exec: Exec = new Exec({ glsl: false, B, unit, where: 'sea', global: () => undefined, lent: ENGINE(), call: () => undefined }), decl = unit.fns.find((f) => f.name === name)!;
  const out = exec.run(decl, [B.node('input', 'vec2', [], 'uv'), B.node('input', 'vec4', [], 'extra'), B.node('input', 'float', [], 'time')] as Val[]);
  const go = evaluator(tape([exec.n(out, decl.at)], { param: () => 0, live: () => 0, attr: () => 0, tex: () => 0 })), input = new Float64Array(INPUT_LANES), none = new Float64Array(32);
  return (x, z, k, t) => { input.set([x, z], INPUTS.uv![0]); input.set(k, INPUTS.extra![0]); input[INPUTS.time![0]] = t; const o = Array.from({ length: lanes }, () => 0); go({ input, params: none, zone: none, live: [], tex: () => {} }, o); return o; };
}
const high = run('sea_swell', 1), lean = run('sea_swell_lean', 2), open = [1, 1, 1, 0];
const places = Array.from({ length: 60 }, (_, i) => [((i * 97.3) % 480) - 240, ((i * 61.7) % 480) - 240] as const);

test('the waves begin anew without a jump', () => {
  let most = 0, moves = 0;
  for (const [x, z] of places) { const [a, b, c] = [ROUND, 0, 1 / 60].map((t) => high(x, z, open, t)[0]!); most = Math.max(most, Math.abs(a - b)); moves = Math.max(moves, Math.abs(c - b)); }
  assert.ok(most < .002, `${most} m at the end of the round, ${moves} m in a picture`);
  assert.ok(moves > .005, 'and they do move');
});
test('the lean is that of the sheet, whose points stand 2 m apart', () => {
  let sum = 0, all = 0, most = 0; const h = 1;
  for (const [x, z] of places) for (const t of [0, 47.5, 611.3, 1190]) {
    const [lx, lz] = lean(x, z, open, t), dx = (high(x + h, z, open, t)[0]! - high(x - h, z, open, t)[0]!) / (2 * h), dz = (high(x, z + h, open, t)[0]! - high(x, z - h, open, t)[0]!) / (2 * h);
    const off = Math.hypot(lx! - dx, lz! - dz); sum += off; all += Math.hypot(dx, dz); most = Math.max(most, off);
  }
  assert.ok(sum < all * .2 && most < .12, `off by ${(sum / all).toFixed(3)} of the lean, at most ${most.toFixed(3)}`);
});
test('no edge lies on a crest: the lean turns there and does not jump', () => {
  let most = 0; const s = .02;
  for (const [x, z] of places) for (const t of [45, 47.5]) for (let i = 0, was = lean(x, z, open, t); i < 400; i++) { const now = lean(x + (i + 1) * s, z, open, t); most = Math.max(most, Math.hypot(now[0]! - was[0]!, now[1]! - was[1]!)); was = now; }
  assert.ok(most < .02, `${most.toFixed(3)} from one place to the next, 2 cm on`);
});
test('hardly a wave runs at another speed than in the room', () => {
  const off = (w: number): number => Math.abs(rounded(w) / w - 1), trains = [0, 1, ...SWELL_RIDE.map(([j]) => j)].map((j) => swellTab(j)[3]);
  const waves = Math.max(...WAVES.map((_, i) => off(waveW(i))), ...trains.map(off)), sets = Math.max(...trains.map((w) => off(w * .5 * .23)));
  assert.ok(waves < .003 && sets < .02, `waves ${waves}, sets ${sets}`);
});
