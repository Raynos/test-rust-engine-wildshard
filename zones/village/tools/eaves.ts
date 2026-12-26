// The walls carry how far below the end of an eave's shade they are: parts/eaves.ts. This looks from there towards the pack's own sun. node tools/eaves.ts <pack>
import { fileURLToPath } from 'node:url';
import { readPack, type OpenPack } from '@engine2/sdk/read';

const HOUSES = 13, OFF = 0.05 /* metres above and below the end */, ENOUGH = 0.85, NEAR = 1.6 /* metres to an eave; what is further off is another roof */;

function corners(open: OpenPack, name: string): Float32Array {
  const { pack } = open, out: number[] = [];
  for (const i of pack.instances) if (pack.meshes[i.mesh].name === name) {
    const m = pack.meshes[i.mesh], pos = open.f32(m.pos, 3), idx = open.u32(m.idx), xf = open.f32(i.xf, 12);
    for (const v of idx) for (let c = 0; c < 3; c++) out.push(xf[c * 4] * pos[v * 3] + xf[c * 4 + 1] * pos[v * 3 + 1] + xf[c * 4 + 2] * pos[v * 3 + 2] + xf[c * 4 + 3]);
  }
  return Float32Array.from(out);
}
/** Whether an eave of `t` lies that way from p. */
function shaded(t: Float32Array, p: number[], d: ArrayLike<number>): boolean {
  for (let k = 0; k < t.length; k += 9) {
    const e = [t[k + 3] - t[k], t[k + 4] - t[k + 1], t[k + 5] - t[k + 2]], f = [t[k + 6] - t[k], t[k + 7] - t[k + 1], t[k + 8] - t[k + 2]], h = [d[1] * f[2] - d[2] * f[1], d[2] * f[0] - d[0] * f[2], d[0] * f[1] - d[1] * f[0]], a = e[0] * h[0] + e[1] * h[1] + e[2] * h[2];
    if (Math.abs(a) < 1e-9) continue;
    const s = [p[0] - t[k], p[1] - t[k + 1], p[2] - t[k + 2]], u = (s[0] * h[0] + s[1] * h[1] + s[2] * h[2]) / a; if (u < 0 || u > 1) continue;
    const q = [s[1] * e[2] - s[2] * e[1], s[2] * e[0] - s[0] * e[2], s[0] * e[1] - s[1] * e[0]], v = (d[0] * q[0] + d[1] * q[1] + d[2] * q[2]) / a; if (v < 0 || u + v > 1) continue;
    const far = (f[0] * q[0] + f[1] * q[1] + f[2] * q[2]) / a; if (far > 0.02 && far < NEAR) return true;
  }
  return false;
}

export function eaveFaults(open: OpenPack, say: (line: string) => void = () => {}): string[] {
  const { pack } = open, faults: string[] = [], sun = pack.spaces[0].sun!.dir; let walls = 0;
  for (let h = 0; h < HOUSES; h++) {
    const mesh = pack.meshes.find((m) => m.name === `house ${h} wall`), eave = mesh?.extra?.find((e) => e.name === 'eave');
    if (!mesh || !eave) { faults.push(`house ${h}: its walls don't say where the eave's shade ends`); continue; }
    const at = corners(open, mesh.name), idx = open.u32(mesh.idx), below = open.f32(eave.data, 1), straw = [corners(open, `house ${h} straw`), corners(open, `house ${h} thatch`)], right = [0, 0], all = [0, 0];
    for (let k = 0; k < idx.length; k += 3) [-OFF, OFF].forEach((want, side) => {
      const v = [0, 1, 2].map((c) => below[idx[k + c]]); if (Math.max(...v) > 5) return;
      const on: number[][] = [];
      for (let a = 0; a < 3; a++) {
        const b = (a + 1) % 3; if ((v[a] - want) * (v[b] - want) >= 0) continue;
        const t = (want - v[a]) / (v[b] - v[a]); on.push([0, 1, 2].map((x) => at[(k + a) * 3 + x] + (at[(k + b) * 3 + x] - at[(k + a) * 3 + x]) * t));
      }
      if (on.length < 2) return;
      const p = [0, 1, 2].map((x) => (on[0][x] + on[1][x]) / 2), dark = straw.some((t) => shaded(t, p, sun)); all[side]++; if (dark === (want < 0)) right[side]++;
    });
    if (all[0]) walls++;
    say(`house ${h}: just above the end ${right[0]} of ${all[0]} places are in the straw's shade, just below it ${right[1]} of ${all[1]} are not`);
    all.forEach((n, side) => { if (n && right[side] < ENOUGH * n) faults.push(`house ${h}: only ${right[side]} of ${n} places ${side ? 'below' : 'above'} the end of the drawn shade fit the sun`); });
  }
  if (walls < HOUSES / 2) faults.push(`only ${walls} of ${HOUSES} houses have a wall with drawn shade`);
  return faults;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const faults = eaveFaults(readPack(process.argv[2]), console.log);
  for (const f of faults) console.log(`FAULT ${f}`);
  process.exitCode = faults.length ? 1 : 0;
}
