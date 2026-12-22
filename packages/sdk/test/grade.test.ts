// The last colour step of a space.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as THREE from 'three';
import { gradeLight, gradeLookup, gradeTable } from '../src/grade.ts';
import { tone } from '../src/index.ts';
import { drawPicture } from '../src/picture.ts';
import { checkPack } from '../src/read.ts';
import { build, refuses } from './helpers.ts';

const box = (): THREE.Mesh => new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial());
const near = (a: readonly number[], b: readonly number[], by: number): void => a.forEach((v, k) => assert.ok(Math.abs(v - b[k]) <= by, `${a} is not ${b}`));

test('each space keeps its own table, in the order the contract says', async () => {
  const open = await build((zone) => {
    zone.add(box()); zone.grade(([r, g, b]) => [r / 64, g / 64, b / 64]);
    zone.space('cave', { grade: () => [0, 1, 0] }, (cave) => { cave.add(box()); });
    zone.space('hut', {}, (hut) => { hut.add(box()); });
  });
  const [out, cave, hut] = open.pack.spaces, t = open.u8(out.grade!, 4), at = (r: number, g: number, b: number): number[] => [...t.subarray((r + g * 32 + b * 1024) * 4, (r + g * 32 + b * 1024) * 4 + 4)];
  assert.equal(out.grade!.n, 32768); assert.equal(hut.grade, undefined);
  assert.deepEqual(at(0, 0, 0), [0, 0, 0, 255]); assert.deepEqual(at(31, 0, 0), [255, 0, 0, 255]); assert.deepEqual(at(0, 31, 0), [0, 255, 0, 255]); assert.deepEqual(at(0, 0, 31), [0, 0, 255, 255]);
  assert.equal(at(28, 0, 0)[0], Math.round((255 * (2 ** ((28 / 31) * 16 - 10) - 2 ** -10)) / 64));
  assert.deepEqual([...open.u8(cave.grade!, 4).subarray(0, 4)], [0, 255, 0, 255]);
  cave.grade = { ...cave.grade!, n: 100 }; assert.match(checkPack(open).join('\n'), /grade of 100 colours/);
});

test('the ready curves give the numbers three.js gives', () => {
  assert.equal(gradeLight(0), 0); assert.ok(Math.abs(gradeLight(31) - 64) < 0.01);
  for (const f of [tone.aces, tone.agx, tone.neutral]) {
    let last = -1;
    for (let i = 0; i < 32; i++) { const c = f([gradeLight(i), gradeLight(i), gradeLight(i)]); assert.ok(c[1] >= last - 1e-6 && c.every((v) => v >= -1e-9 && v <= 1)); assert.ok(Math.max(...c) - Math.min(...c) < 0.012, `grey stays grey: ${c}`); last = c[1]; }
    assert.ok(last > 0.9, 'very bright light is nearly white');
  }
  // Strong colours, against the matrices in three.js's own shader text, which lists them by column.
  const text = THREE.ShaderChunk.tonemapping_pars_fragment, matrix = (name: string): number[] => { const at = text.indexOf(`mat3 ${name} = mat3(`), body = text.slice(text.indexOf('mat3(', at) + 5, text.indexOf(');', at)).replace(/\/\/.*/g, '').replaceAll('vec3', ''); return body.match(/-?\s*\d+\.\d+/g)!.map((v) => Number(v.replace(/\s/g, ''))); };
  const by = (name: string, c: number[]): number[] => { const m = matrix(name); assert.equal(m.length, 9); return [0, 1, 2].map((k) => m[k] * c[0] + m[k + 3] * c[1] + m[k + 6] * c[2]); }, clip = (c: number[]): number[] => c.map((v) => Math.min(1, Math.max(0, v)));
  for (const c of [[2, 0.1, 0.02], [0.05, 0.8, 0.1], [0.01, 0.04, 3], [0.3, 0.2, 0.1]]) {
    near(tone.aces(c), clip(by('ACESOutputMat', by('ACESInputMat', c.map((v) => v / 0.6)).map((v) => (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.432951) + 0.238081)))), 1e-9);
    const curve = (x: number): number => 15.5 * x ** 6 - 40.14 * x ** 5 + 31.96 * x ** 4 - 6.868 * x ** 3 + 0.4298 * x ** 2 + 0.1191 * x - 0.00232;
    const inset = by('AgXInsetMatrix', by('LINEAR_SRGB_TO_LINEAR_REC2020', c)).map((v) => curve(Math.min(1, Math.max(0, (Math.log2(v) + 12.47393) / 16.499999))));
    near(tone.agx(c), clip(by('LINEAR_REC2020_TO_LINEAR_SRGB', by('AgXOutsetMatrix', inset).map((v) => Math.max(0, v) ** 2.2))), 1e-6);
  }
  near(tone.neutral([0.5, 0.5, 0.5]), [0.46, 0.46, 0.46], 1e-9);
  near(tone.srgb([0, 0.2140411, 1]), [0, 0.5, 1], 1e-5);
  near(tone.saturation([0.2, 0.4, 0.6], 0), Array(3).fill(tone.luma([0.2, 0.4, 0.6])), 1e-12); near(tone.contrast([0.18, 0.18, 0.18], 1.7), [0.18, 0.18, 0.18], 1e-12);
});

test('looking a colour up in the table comes close to the function itself', () => {
  const grade = (c: readonly number[]): readonly number[] => tone.srgb(tone.aces(c)), table = gradeTable(grade, 'test');
  let worst = 0;
  for (const r of [0.003, 0.02, 0.11, 0.4, 0.9, 3]) for (const g of [0.004, 0.05, 0.3, 1.4]) for (const b of [0.002, 0.07, 0.6, 5]) { const a = gradeLookup(table, [r, g, b]), c = grade([r, g, b]); worst = Math.max(worst, ...a.map((v, k) => Math.abs(v - c[k]))); }
  assert.ok(worst < 0.03, `worst ${worst}`);
});

test('a picture goes through the table, and a bad grade stops the build', async () => {
  const make = (red: boolean) => build((zone) => { zone.add(box()); if (red) zone.grade(() => [1, 0, 0]); });
  const [plain, red] = await Promise.all([make(false), make(true)]), view = { width: 16, height: 9, smooth: 1 };
  assert.notDeepEqual(drawPicture(plain, view), drawPicture(red, view)); assert.equal(plain.pack.spaces[0].grade, undefined);
  await refuses((zone) => { zone.add(box()); zone.grade(([r]) => [1 / r - 1 / r, 0, 0]); }, /outside grade/, /not three numbers/);
  await refuses((zone) => { zone.add(box()); zone.grade(() => [120, 130, 90]); }, /outside grade/, /255/);
});
