// The light of the lamps afar comes out of its bytes as it went in, keeps its hue where it is over the scale, and is refused in another form. Run with: pnpm test
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FORM, fits, given, kept } from '../src/cells.ts';
import { OWN } from '../shaders/common.ts';
import * as flat from '../shaders/flat.ts';
import * as things from '../shaders/things.ts';

test('light goes into a cell and comes out again', () => {
  for (const v of [.05, 1, 64, 190, 348]) {
    const [r, g, b] = kept(v, v / 4, v / 2).map(given) as [number, number, number], most = Math.min(v, OWN.far);
    // (half a step of a byte, and no more)
    const step = (w: number): number => Math.sqrt(w * OWN.far) / 255 + OWN.far / 255 ** 2;
    for (const [is, was] of [[r, most], [g, most / 4], [b, most / 2]] as const) assert.ok(Math.abs(is - was) <= step(was), `${v}: ${is} for ${was}`);
  }
});
test('what is over the scale keeps its hue', () => {
  for (const c of [[348, 90, 120], [1000, 10, 500], [193, 192, 191]] as [number, number, number][]) { const out = kept(...c).map(given); assert.ok(Math.max(...out) > OWN.far * .99); for (const i of [1, 2] as const) assert.ok(Math.abs(out[i]! / out[0]! - c[i] / c[0]) < .02, `${c} came back as ${out}`); }
  // the pink neon's wall, which was brown
  const wall = kept(117.3, 31.6, 40.9).map(given); [117.3, 31.6, 40.9].forEach((v, i) => assert.ok(Math.abs(wall[i]! - v) < v * .02, `${wall}`));
});
test('light in another form is refused, and the shaders read this one', () => {
  fits(FORM); assert.throws(() => fits(undefined), /bake it anew/); assert.throws(() => fits('square roots up to 64'), /bake it anew/);
  const text = JSON.stringify([things, flat], (_, v) => (typeof v === 'function' ? undefined : v)), top = (v: number): string => (Number.isInteger(v) ? `${v}.0` : `${v}`);
  assert.ok(text.includes(`l * l * ${top(OWN.far)}`), 'the shaders read the open air on another scale');
  assert.ok(!/l \* l \* 64\.0/.test(text));
});
