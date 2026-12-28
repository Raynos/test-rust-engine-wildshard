// What a zone's own movement does to a thing that goes by the place where it stands. Such a thing has to be a copy: what the cook makes part of the zone's
// shape stands at 0, and its points would fly metres away. Says which don't fit, and how far a hen's points go. node tools/moves.ts <pack>
import { fileURLToPath } from 'node:url';
import { readPack, type OpenPack } from '@engine2/sdk/read';

/** These only wave with the wind, wherever their origin is. */
const WIND = ['village_plant'];
const FARTHEST = 0.6, TIMES = 10;

/** The rule is `belongs_to_body` in crates/cook/src/cook.rs: so few and light things become part of the zone's shape. */
export function moveFaults(open: OpenPack): string[] {
  const { pack } = open;
  return pack.instances.flatMap((i) => {
    const mesh = pack.meshes[i.mesh]!, own = pack.materials[i.material]!.surface, shader = own && pack.shaders[own.shader]!;
    if (!shader || WIND.includes(shader.name) || !/\bv\.origin/.test(shader.wgsl)) return [];
    const copies = i.far === 'none' || i.kind === 'plant' || i.mover !== undefined || mesh.leaves !== undefined || (i.xf.n >= 3 && (i.xf.n * mesh.idx.n) / 3 >= 20_000);
    if (!copies) return [`${mesh.name}: ${i.xf.n} of them become part of the zone's shape, and ${shader.name} goes by the place where each stands`];
    const far = shader.name === 'village_hen' ? hens(open, i) : 0;
    return far > FARTHEST ? [`${mesh.name}: a point moves ${far.toFixed(2)} m, and ${FARTHEST} is the most`] : [];
  });
}

/** The farthest that a point of these hens gets from its place, at ten times of a round: move_village_hen, number for number. */
function hens(open: OpenPack, i: OpenPack['pack']['instances'][number]): number {
  const mesh = open.pack.meshes[i.mesh]!, pos = open.f32(mesh.pos, 3), body = open.f32(mesh.extra![0]!.data, 2), xf = open.f32(i.xf, 12);
  let most = 0;
  for (let c = 0; c < i.xf.n; c++) for (let p = 0; p < mesh.pos.n; p++) {
    const a = body[p * 2]!, b = body[p * 2 + 1]!, n = a * a + b * b;
    if (n < 1e-6) continue;
    const [x0, y0, z0] = [0, 1, 2].map((r) => [0, 1, 2].reduce((sum, k) => sum + xf[c * 12 + r * 4 + k]! * pos[p * 3 + k]!, 0)) as [number, number, number];
    const ax = (a * x0 + b * z0) / n, ay = (b * x0 - a * z0) / n, size = Math.max(Math.hypot(ax, ay), 0.1), up = y0 / size;
    for (let k = 0; k < TIMES; k++) {
      const t = (k * 20.27) / TIMES + c * 13.7, turn = Math.sin(t * 0.31) * 0.7, tip = Math.max(Math.sin(t * 1.1), 0) ** 8 * 0.75 * Math.abs(Math.sin(t * 7));
      const x = a * Math.cos(tip) + up * Math.sin(tip), y = up * Math.cos(tip) - a * Math.sin(tip), px = x * Math.cos(turn) + b * Math.sin(turn), py = b * Math.cos(turn) - x * Math.sin(turn);
      most = Math.max(most, Math.hypot(px * ax + py * ay - x0, y * size - y0, py * ax - px * ay - z0));
    }
  }
  return most;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const all = moveFaults(readPack(process.argv[2]!));
  console.log(all.join('\n') || 'all of them are copies, and no point goes too far');
  process.exitCode = all.length ? 1 : 0;
}
