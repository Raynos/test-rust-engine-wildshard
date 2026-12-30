// Three of the four gates' islands reach over the zone's border, and the ring's path to the road runs into them. Southgate ends 1.25 m before it, so the path ended in the air
// and one had to jump. The ring lays nothing inside a zone's square, so the island gets a lip of its own here: grass on rock, as wide as the path, out over the border.
import { BufferAttribute, BufferGeometry, Mesh, type Object3D } from 'three';
import { solid } from '@engine2/sdk';

/** The ring's path at a gate (TONGUE in tools/world/src/tongue.ts): where its middle lies beside the bridge's, and half its width. */
export const PATH = { s: -5, half: 1.3 } as const;
/** What of the room's island is read here (room/world/island.ts). */
export interface Isle { def: { id: string }; geometry: BufferGeometry; colliderVerts: Float32Array; colliderIndices: Uint32Array }
/** Metres. The border; how far the lip goes over it (from .3 m on the ring runs its path into the land); where it comes out of the lawn, before the rim; and from how far inside it begins, under the lawn. */
const BORDER = 250, OVER = .46, OUT = .45, UNDER = .85;
/** Half as wide as the path and a little more, so that the path's own broken edge never stands beside it. Its fall to the border, and how thick it is there and at the island. */
const HALF = PATH.half + .15, FALL = .05, THICK = 1, THICKER = 1.9;

/** The highest ground of an island there, in the room's metres. */
export function groundOf({ colliderVerts: v, colliderIndices: t }: Isle, x: number, z: number): number | null {
  let best: number | null = null;
  for (let i = 0; i < t.length; i += 3) {
    const [a, b, c] = [t[i]! * 3, t[i + 1]! * 3, t[i + 2]! * 3], ux = v[b]! - v[a]!, uz = v[b + 2]! - v[a + 2]!, wx = v[c]! - v[a]!, wz = v[c + 2]! - v[a + 2]!, d = ux * wz - wx * uz; if (Math.abs(d) < 1e-9) continue;
    const px = x - v[a]!, pz = z - v[a + 2]!, k = (px * wz - wx * pz) / d, l = (ux * pz - px * uz) / d; if (k < 0 || l < 0 || k + l > 1) continue;
    const y = v[a + 1]! + k * (v[b + 1]! - v[a + 1]!) + l * (v[c + 1]! - v[a + 1]!); if (best === null || y > best) best = y;
  }
  return best;
}

/** The lip in the island's own metres and colours. */
export function lipOf(isle: Isle): BufferGeometry {
  let rim = BORDER; while (![-.7, 0, .7].every((s) => { const y = groundOf(isle, PATH.s + s, rim); return y !== null && y > 247; })) { rim -= .05; if (rim < BORDER - 6) throw new Error('Southgate ends more than 6 m before the border'); }
  const from = rim - UNDER, out = rim - OUT, to = BORDER + OVER, high = groundOf(isle, PATH.s, out)! + .01, height = (u: number): number => (u < out ? high - (out - u) * .45 : high - FALL * (u - out) / (to - out));
  const g = isle.geometry, p = g.getAttribute('position'), n = g.getAttribute('normal'), like = ['color', 'aMat'].map((name) => ({ name, a: g.getAttribute(name) as BufferAttribute, data: [] as number[] })), near: [number[], number[]] = [[], []];
  for (let i = 0; i < p.count; i++) if (p.getZ(i) > BORDER - 9 && Math.abs(p.getX(i) - PATH.s) < 9 && p.getY(i) > 238) { const up = n.getY(i); if (up > .8) near[0].push(i); else if (up < .35) near[1].push(i); }
  if (near.some((l) => !l.length)) throw new Error('Southgate has no lawn or no rock at its rim');
  const pos: number[] = [], top: number[] = [], side: number[] = [];
  // Each point wears what the island wears nearest to it: the lawn from as far inside the rim as it lies outside, the rock from its own height.
  const put = (s: number, y: number, u: number, rock: 0 | 1): number => {
    const x = PATH.s + s, z = rock ? u : Math.min(u, 2 * out - u - .3); let best = 0, d = Infinity;
    for (const i of near[rock]) { const e = (p.getX(i) - x) ** 2 + (p.getZ(i) - z) ** 2 + ((p.getY(i) - y) * (rock ? 1.5 : .2)) ** 2; if (e < d) { d = e; best = i; } }
    for (const { a, data } of like) for (let k = 0; k < 4; k++) data.push(a.array[best * 4 + k]!);
    pos.push(x, y, u); return pos.length / 3 - 1;
  };
  // Broken a little at its sides, by numbers that stay the same in every build.
  const dice = (i: number, k: number): number => { const h = Math.sin(i * 12.9898 + k * 78.233) * 43758.5453; return h - Math.floor(h) - .5; };
  const N = 7, rows = Array.from({ length: N + 1 }, (_, i) => {
    const u = from + (to - from) * i / N, y = height(u), thick = THICKER + (THICK - THICKER) * i / N + dice(i, 1) * .25, l = -HALF + dice(i, 2) * .16, r = HALF + dice(i, 3) * .16, edge = y - .06 + dice(i, 4) * .03;
    return { top: [put(l, edge, u, 0), put(-.7, y, u, 0), put(0, y - .01, u, 0), put(.7, y, u, 0), put(r, edge, u, 0)],
      rock: [put(l, edge, u, 1), put(l * .86, y - thick * .5, u, 1), put(dice(i, 5) * .4, y - thick, u, 1), put(r * .86, y - thick * .5, u, 1), put(r, edge, u, 1)] };
  });
  const quad = (into: number[], a: number, b: number, c: number, d: number): void => { into.push(a, b, c, a, c, d); };
  for (let i = 1; i <= N; i++) { const [q, w] = [rows[i - 1]!, rows[i]!]; for (let k = 1; k < 5; k++) { quad(top, q.top[k - 1]!, w.top[k - 1]!, w.top[k]!, q.top[k]!); quad(side, q.rock[k]!, w.rock[k]!, w.rock[k - 1]!, q.rock[k - 1]!); } }
  // Its end stands in the path's own rock. It is closed all the same.
  const end = rows[N]!, crest = [-.7, 0, .7].map((s) => put(s, height(to) - (s ? 0 : .01), to, 1)), brink = [end.rock[0]!, ...crest, end.rock[4]!], foot = end.rock[2]!;
  for (let k = 1; k < 5; k++) side.push(brink[k - 1]!, foot, brink[k]!); side.push(end.rock[0]!, end.rock[1]!, foot, end.rock[4]!, foot, end.rock[3]!);
  const made = new BufferGeometry(), index = [...top, ...side]; made.setAttribute('position', new BufferAttribute(Float32Array.from(pos), 3)); made.setIndex(index); made.computeVertexNormals();
  const smooth = made.getAttribute('normal'), nor = new Int8Array(pos.length / 3 * 4); for (let i = 0; i < smooth.count; i++) nor.set([smooth.getX(i), smooth.getY(i), smooth.getZ(i)].map((v) => Math.round(v * 127)), i * 4);
  made.setAttribute('normal', new BufferAttribute(nor, 4, true)); for (const { name, a, data } of like) made.setAttribute(name, new BufferAttribute(new (a.array.constructor as Uint8ArrayConstructor)(data), 4, a.normalized));
  made.userData.slabs = 0; made.computeBoundingSphere(); made.computeBoundingBox(); return made;
}

/** Hangs it beside its island, drawn as the island is, and gives what to stand on. Call it when the room's own places have been looked up. */
export function southLip(scene: Object3D, isles: readonly Isle[]): Mesh {
  const isle = isles.find((i) => i.def.id === 'southgate'); let land: Mesh | undefined; if (!isle) throw new Error('no Southgate');
  scene.traverse((o) => { if ((o as Mesh).geometry === isle.geometry) land = o as Mesh; }); if (!land) throw new Error('Southgate isn\'t drawn by a mesh of its own any more');
  const geometry = lipOf(isle), drawn = new Mesh(geometry, land.material); drawn.name = 'southgate\'s lip'; drawn.matrixAutoUpdate = false; land.parent!.add(drawn);
  const floor = new BufferGeometry(); floor.setAttribute('position', geometry.getAttribute('position')); floor.setIndex(geometry.index); floor.computeVertexNormals();
  const stands = solid(new Mesh(floor), { surface: 'grass' }); stands.name = 'solid lip of southgate'; stands.visible = false; return stands;
}
