// The light on matt things in the room's captured halls: prints the numbers HALLS in src/light.ts holds.
//   node tools/hall-light.ts
import { FloatType } from 'three';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { fromRoom } from '../src/files.ts';

for (const name of ['vault-works', 'vault-exam', 'titan-hall']) {
  const file = fromRoom(`tex/${name}-radiance.hdr`); if (!file) throw new Error(`the room has no ${name}`);
  const loader = new HDRLoader(); loader.setDataType(FloatType);
  const { width: w, height: h, data } = loader.parse(new Uint8Array(file).buffer) as unknown as { width: number; height: number; data: Float32Array };
  const sum = { up: [0, 0, 0], down: [0, 0, 0] };
  for (let y = 0; y < h; y++) {
    const polar = Math.PI * (y + .5) / h, cos = Math.cos(polar), area = Math.sin(polar) * (Math.PI / h) * (2 * Math.PI / w), into = cos > 0 ? sum.up : sum.down;
    for (let x = 0; x < w; x++) for (let k = 0; k < 3; k++) into[k] += data[(y * w + x) * 4 + k] * Math.abs(cos) * area;
  }
  console.log(name, `${w} x ${h}`, 'up', sum.up.map((v) => +v.toFixed(3)), 'down', sum.down.map((v) => +v.toFixed(3)));
}
