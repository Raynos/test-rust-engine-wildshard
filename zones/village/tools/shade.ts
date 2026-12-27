// The clouds' shade in the land's picture: its fourth channel never touches 0 or 255, which the cook takes for the edges of holes, and there is sun
// and shade in it. node tools/shade.ts <pack>
import { fileURLToPath } from 'node:url';
import { readPack, type OpenPack } from '@engine2/sdk/read';
import { CHANNEL, cloudShade, standLight } from '../parts/shade.ts';

export function shadeFaults(open: OpenPack, say: (line: string) => void = () => {}): string[] {
  const faults: string[] = [], land = open.pack.textures.filter((t) => t.name === 'land colour');
  if (land.length !== 1) return [`${land.length} pictures called "land colour", not one`];
  const at = open.u8(land[0].rgba, 4), n = at.length / 4; let least = 255, most = 0, half = 0, all = 0;
  for (let i = 3; i < at.length; i += 4) { const v = at[i]; least = Math.min(least, v); most = Math.max(most, v); if (v <= CHANNEL.half + 5) half++; if (v >= CHANNEL.all - 5) all++; }
  say(`the land's fourth channel goes from ${least} to ${most}; ${(half / n * 100).toFixed(1)} % lies in full shade, ${(all / n * 100).toFixed(1)} % in full sun`);
  if (least < CHANNEL.half || most > CHANNEL.all) faults.push(`the land's fourth channel goes from ${least} to ${most}, and only ${CHANNEL.half} to ${CHANNEL.all} are the shade's`);
  if (half < 0.02 * n || all < 0.02 * n) faults.push(`the land has hardly any ${half < 0.02 * n ? 'shade' : 'sun'}`);
  return [...faults, ...standing(open, say)];
}

/** Without the shade on purpose: the land has its own, a mover goes in and out of it, smoke and glowing things have light of their own, and so have the film's butterflies. */
const OWN = /^(land|ground|smoke|butterfly|road|sails|board|pillar|gate|table stone)/;
/** All that stands on the land has the same shade as the land under it: as the colour of each copy, or in the fourth number of its points. */
function standing(open: OpenPack, say: (line: string) => void): string[] {
  const { pack } = open, bare = new Map<string, number>(); let looked = 0, dark = 0;
  for (const i of pack.instances) {
    const mesh = pack.meshes[i.mesh]; if (i.mover !== undefined || OWN.test(mesh.name)) continue;
    const pos = open.f32(mesh.pos, 3), col = mesh.col ? open.f32(mesh.col, 4) : null, xf = open.f32(i.xf, 12), tint = i.tint ? open.f32(i.tint, 4) : null, step = Math.max(1, Math.floor(pos.length / 3 / 40));
    for (let k = 0; k < i.xf.n; k++) {
      const m = (c: number, p: number): number => { const r = k * 12 + c * 4; return xf[r] * pos[p] + xf[r + 1] * pos[p + 1] + xf[r + 2] * pos[p + 2] + xf[r + 3]; }, foot = [xf[k * 12 + 3], xf[k * 12 + 11]];
      const many = tint !== null, places = many ? [0] : Array.from({ length: Math.floor(pos.length / 3 / step) }, (_, p) => p * step * 3);
      for (const p of places) {
        const [x, z] = many ? foot : [m(0, p), m(2, p)], left = cloudShade(x, z); looked++; if (left > 0.9) continue; dark++;
        const l = standLight(x, z), ratio = many ? tint[k * 4] / tint[k * 4 + 2] : 0, right = many ? Math.abs(ratio - l[0] / l[2]) < 0.09 * ratio : Math.abs((col?.[(p / 3) * 4 + 3] ?? 1) - left) < 0.03;
        if (!right) bare.set(mesh.name, (bare.get(mesh.name) ?? 0) + 1);
      }
    }
  }
  say(`of what stands on the land ${looked} points and copies were looked at, ${dark} of them in a cloud's shade`);
  return [...bare].map(([name, n]) => `${name}: ${n} points or copies stand in a cloud's shade and don't have it`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const faults = shadeFaults(readPack(process.argv[2]), console.log);
  for (const f of faults) console.log(`FAULT ${f}`);
  process.exitCode = faults.length ? 1 : 0;
}
