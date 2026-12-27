import { test } from 'node:test';
import * as THREE from 'three';
import { surface, wgsl } from '../src/index.ts';
import { build, refuses } from './helpers.ts';

const reads = wgsl({ name: 'reads', extra: ['aPacked'], code: 'fn surface_reads(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface { return Surface(vec3f(p.extra.x), 1.0, p.nrm, 0.9, vec3f(0.0), 0.0, 1.0); }' });
const glass = (values: number[]) => {
  const g = new THREE.PlaneGeometry(4, 4), m = surface(reads, {});
  g.setAttribute('aPacked', new THREE.BufferAttribute(new Float32Array(values), 1)); m.name = 'glass';
  return new THREE.Mesh(g, m);
};

test('whole numbers that the file can not hold stop the build, and it names material and data', async () => {
  await refuses((zone) => { zone.scene.add(glass([3, 2048, 2049, 7])); }, /./, /'aPacked' under the material 'glass'.*2049/);
  await refuses((zone) => { zone.scene.add(glass([0, 1, 2, 65535])); }, /./, /'glass'.*65535/);
});

test('all that fit are taken, and lengths, where a little off is nothing', async () => {
  for (const values of [[0, 7, 1023, 2048], [0, 2050, 4096, 65504], [0.5, 2049, 3001, 7]]) await build((zone) => { zone.scene.add(glass(values)); });
});
