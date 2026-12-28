// What moves in the city by itself and stays in its place: shades on cords, fans, washing on lines from house to house, the great screens on the blank walls, and the grating that steams. Its forms and its places are the room's own (src/moving/forms.ts and 878defec.json).
import { far, castsShadow, throwsShade, type Zone } from '@engine2/sdk';
import { BufferAttribute, BufferGeometry, InstancedMesh, Mesh, Matrix4, Quaternion, Vector3, Euler, Group, type Material } from 'three';
import { PART } from '../shaders/hung.ts';
import { room } from './room.ts';

type Part = keyof typeof PART;
export type Hangs = Record<Part, Material>;
interface Cut { from: number; many: number }
/** triangles in one of the room's pieces, and the numbers of a corner: place and part, way out and glow, colour and roughness (below 0: dyed) */
const PIECE = 32, WIDE = 12, LINES = { washing5: 5.5, washing8: 8, washing11: 11 } as const, RAD = Math.PI / 180;
/** m: from here on none is drawn. The room's own, but for washing and pads: at its 75 and 90 m they went while up to 380 pixels wide. They are 150 triangles each, so they stay: washing as far as the city is long, a pad until it is 12 pixels wide */
const REACH = { lamp: 80, frame: 55, blades: 85, washing: 700, grate: 45, pad: 430 } as const;
const CLOTHS = [[.6, .56, .48], [.42, .07, .05], [.08, .22, .34], [.6, .46, .16], [.1, .32, .27], [.36, .3, .42], [.13, .14, .17]] as const;
interface Stands { at: Matrix4; district: boolean }

export function moving(into: Group, materials: readonly [district: Hangs, city: Hangs], /** null: no screens */ film: Material | null, near: (x: number, y: number, z: number) => boolean, zone: Zone): Record<string, number> {
  const { points, kits } = room.movingForms() as { points: Float32Array; kits: Record<string, { near: Cut }> }, rows = room.movingRows as Record<string, number[][]>, dice = room.hash2 as (x: number, y: number) => number, told: Record<string, number> = {};
  const boxes = (room.EVERY as { box?: { min: Vector3; max: Vector3 } }[]).flatMap((d) => d.box ?? []), inside = (x: number, y: number, z: number): boolean => boxes.some(({ min, max }) => x > min.x && x < max.x && y > min.y && y < max.y && z > min.z && z < max.z);
  /** `long`: how much its rope or its line is stretched, `dyed`: the colour of what has none of its own, `up`: m from its origin to where it is held */
  const shape = (name: string, part: Part, long = 1, dyed: readonly number[] = [1, 1, 1], up = 0): BufferGeometry => {
    const { from, many } = kits[name]!.near, p: number[] = [], n: number[] = [], c: number[] = [], more: number[][] = [[], [], [], []];
    for (let t = from * PIECE; t < (from + many) * PIECE; t++) {
      const at = [0, 1, 2].map((k) => points.subarray((t * 3 + k) * WIDE, (t * 3 + k + 1) * WIDE)) as [Float32Array, Float32Array, Float32Array]; if (at.every((q) => q[0] === 0 && q[1] === 0 && q[2] === 0)) continue;
      for (const q of at) {
        const [x, y, z, of, nx, ny, nz, glow, r, g, b, rough] = q as unknown as number[], X = of === 3 ? x! * long : x!, Y = of === 4 ? y! * long : y!, dye = rough! < 0 ? dyed : [1, 1, 1];
        p.push(X, Y - up, z!); n.push(nx!, ny!, nz!); c.push(...[r!, g!, b!].map((v, k) => Math.sqrt(v * dye[k]!))); // (the shader squares it: a corner's colour has 8 bits, too few for dark paint)
        more[0]!.push(Math.round(glow! * 10) + Math.min(.95, Math.abs(rough!))); more[1]!.push(part === 'swings' ? up : X); more[2]!.push(part === 'blows' ? Math.max(0, -Y) : part === 'turns' ? Y : 0); more[3]!.push(part === 'turns' ? z! : 0);
      }
    }
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(n), 3)); g.setAttribute('color', new BufferAttribute(new Float32Array(c), 3)); ['aLook', 'aA', 'aB', 'aC'].forEach((name_, k) => g.setAttribute(name_, new BufferAttribute(new Float32Array(more[k]!), 1)));
    return g;
  };
  const put = (name: string, part: Part, g: () => BufferGeometry, all: readonly Stands[], gone: number): void => {
    for (const district of [true, false]) { const some = all.filter((s) => s.district === district); if (!some.length) continue; const mesh = new InstancedMesh(g(), materials[district ? 0 : 1][part], some.length); some.forEach((s, i) => { mesh.setMatrixAt(i, s.at); });
      mesh.name = `moves ${name}${district ? '' : ', city'}`; far(mesh, 'none', { thin: Math.floor(gone * .8), gone }); throwsShade(mesh, false); castsShadow(mesh, false); into.add(mesh); told[name.split(' ')[0]!] = (told[name.split(' ')[0]!] ?? 0) + some.length; }
  };
  const sorted = <T>(list: readonly T[], key: (t: T, i: number) => string): Map<string, T[]> => { const m = new Map<string, T[]>(); list.forEach((t, i) => { const k = key(t, i), l = m.get(k); if (l) l.push(t); else m.set(k, [t]); }); return m; };
  const stands = (x: number, y: number, z: number, yaw = 0, size = 1, roll = 0): Stands => ({ at: new Matrix4().compose(new Vector3(x, y, z), new Quaternion().setFromEuler(new Euler(0, yaw, roll, 'YXZ')), new Vector3(size, size, size)), district: inside(x, y, z) });

  // a shade on its cord: one form for each length of cord, held at the ceiling
  for (const [cord, l] of sorted(rows.lamps!.filter(([x, y, z]) => near(x! / 10, y! / 10, z! / 10)), (r) => `${r[3]}`)) put(`lamp ${cord}`, 'swings', () => shape('lamp', 'swings', +cord / 10, undefined, +cord / 10), l.map(([x, y, z]) => stands(x! / 10, y! / 10, z! / 10)), REACH.lamp);
  const fans = rows.fans!.filter(([x, y, z]) => near(x! / 10, y! / 10, z! / 10)).map((r) => ({ s: stands(r[0]! / 10, r[1]! / 10, r[2]! / 10, r[3]! * RAD, r[4]! / 10), lit: !!r[5] }));
  // (one of them has a lit room behind it; behind the others it is dark)
  put('frame', 'still', () => dark(shape('frame', 'still')), fans.filter((q) => !q.lit).map((q) => q.s), REACH.frame); put('frame lit', 'still', () => shape('frame', 'still', 1, [1.6, .95, .42]), fans.filter((q) => q.lit).map((q) => q.s), REACH.frame); put('blades', 'turns', () => shape('blades', 'turns'), fans.map((q) => q.s), REACH.blades);
  // washing: the room hangs it in three lengths of line, each drawn out to the line it has, and half of it shows its other side. Here by half metres
  const lines = rows.washing!.map(([x0, y0, z0, x1, y1, z1], i) => { const long = Math.hypot(x1! - x0!, y1! - y0!, z1! - z0!) / 10, name = long < 6.6 ? 'washing5' as const : long < 9.5 ? 'washing8' as const : 'washing11' as const, back = dice(i, 82) < .5, up = Math.atan2(y1! - y0!, Math.hypot(x1! - x0!, z1! - z0!)); return { name, half: Math.round(long * 2), long, dye: Math.floor(dice(i, 83) * 7), x: (x0! + x1!) / 20, y: (y0! + y1!) / 20, z: (z0! + z1!) / 20, yaw: Math.atan2(z0! - z1!, x1! - x0!) + (back ? Math.PI : 0), roll: back ? -up : up }; }).filter((l) => near(l.x, l.y, l.z));
  for (const [key, l] of sorted(lines, (q) => `${q.name} ${q.half} ${q.dye}`)) { const { name, half, dye } = l[0]!; put(`washing ${key}`, 'blows', () => shape(name, 'blows', half / 2 / LINES[name], CLOTHS[dye]), l.map((q) => stands(q.x, q.y, q.z, q.yaw, 1, q.roll)), REACH.washing); }
  put('grate', 'still', () => shape('grate', 'still'), rows.smokes!.filter((r) => r[5] && near(r[0]! / 10, r[1]! / 10, r[2]! / 10)).map(([x, y, z]) => stands(x! / 10, y! / 10, z! / 10, 40 * RAD)), REACH.grate);
  const pads: Stands[] = []; Object.assign(told, craft(zone, into, rows, (name, hue) => shape(name, 'still', 1, hue), materials[1].still, near, (o) => { pads.push(stands(o[0]!, o[1]!, o[2]!, o[4]!)); })); put('pad', 'still', () => shape('pad', 'still'), pads, REACH.pad);
  // a screen, its case, and the arms it stands on the wall with
  const FRAME = .16, films: { p: number[]; n: number[]; t: number[]; more: number[][] } = { p: [], n: [], t: [], more: [[], [], []] }, corners = [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]] as const;
  if (film) rows.screens!.forEach(([x, y, z, yaw, wide, high, kind, out = 5], i) => {
    const at = [x! / 10, y! / 10, z! / 10] as const; if (!near(...at)) return; const w = wide! / 20, h = high! / 20, F = FRAME, c = Math.cos(yaw! * RAD), s = Math.sin(yaw! * RAD);
    for (const [a, b] of corners) { const X = (a * 2 - 1) * w, Y = (b * 2 - 1) * h; films.p.push(at[0] + c * X + s * .1, at[1] + Y, at[2] - s * X + c * .1); films.n.push(s, 0, c); films.t.push(a, b); [kind!, wide! / high!, i].forEach((v, k) => films.more[k]!.push(v)); }
    const boxes_: number[][] = [[-w - F, w + F, h, h + F, -.2, .2], [-w - F, w + F, -h - F, -h, -.2, .2], [-w - F, -w, -h, h, -.2, .2], [w, w + F, -h, h, -.2, .2]], arm = -out / 10 - .1;
    for (const a of [-w * .6, w * .6 - .16]) if (out < 8) boxes_.push([a, a + .16, -h - F, h + F, arm, -.2]); else { boxes_.push([a, a + .16, -h - F, h + F, -.36, -.2]); for (const b of [-h * .7, h * .7]) boxes_.push([a, a + .16, b - .08, b + .08, arm, -.3]); }
    put(`screen case ${i}`, 'still', () => boxed(boxes_), [stands(...at, yaw! * RAD)], 190);
  });
  if (film && films.p.length) { const g = new BufferGeometry(), set = (name: string, a: number[], size: number): void => { g.setAttribute(name, new BufferAttribute(new Float32Array(a), size)); }; set('position', films.p, 3); set('normal', films.n, 3); set('uv', films.t, 2); ['aFilm', 'aShape', 'aOwn'].forEach((name, k) => set(name, films.more[k]!, 1)); const mesh = new Mesh(g, film); mesh.name = 'great screens'; throwsShade(mesh, false); castsShadow(mesh, false); into.add(mesh); }
  return told;
}
/** What flies between the towers, barges and drones: a mover of the engine each, on the room's own way and at its own hour. (It rises and falls on the wind as there; that it also rocks by a few degrees is left out, that a drone carries its parcel one way only, and the light that a barge's lamps throw on a wall it passes) */
function craft(zone: Zone, into: Group, rows: Record<string, number[][]>, form: (name: string, hue: readonly number[]) => BufferGeometry, look: Material, near: (x: number, y: number, z: number) => boolean, pads: (at: readonly number[]) => void): Record<string, number> {
  const only = ['crafts', 'barges', 'arch', 'grand', 'sides', 'drones', 'couriers'], dice = room.hash2 as (x: number, y: number) => number, long = (row: number[], round: boolean): number => new (room.Lane as new (p: number[], round: boolean) => { long: number })(row, round).long;
  const all = (room.movers as (rows: unknown, phone: boolean) => { name: string; put(t: number, out: Float32Array, air: { wind: number; power: number }): void }[])(Object.fromEntries(Object.keys(rows).map((k) => [k, only.includes(k) ? rows[k]! : []])), false), put = all.filter((m) => m.name !== 'pad');
  /** s for one loop, m that the wind lifts it, how fast, and whether a quick look has it */
  const passes = (p: readonly number[]): boolean => p.some((_, i) => i % 3 === 0 && near(p[i]! / 10, p[i + 1]! / 10, p[i + 2]! / 10)), loops = [
    ...rows.crafts!.map((r) => [long(r, true) / 6, .25, .5, true]), ...rows.barges!.map((r) => [long(r, true) / 4.6, .25, .5, true]), ...rows.arch!.map((r) => [long(r, true) / 5, .22, .4, true]), ...rows.grand!.map((r) => [2 * (long(r, false) / 1.25 + 4 + 24), .22, .4, true]),
    ...rows.drones!.map((r) => [2 * (long(r.slice(2), false) / 7.5 + 4 + 9), .1, 1.7, passes(r.slice(2))]), ...rows.couriers!.map((r, i) => [2 * (long(r, false) / 3.1 + 2.5 + 5 + dice(i, 49) * 16), .09, 1.6, passes(r)]) ] as [number, number, number, boolean][];
  if (put.length !== loops.length || put.some((m, i) => (m.name === 'barge') !== (i < 19))) throw new Error(`${put.length} craft and ${loops.length} loops`);
  const o = new Float32Array(room.TOLD as number), LOOPS = 40, STEPS = 96, air = { wind: 1.5, power: 1 }, forms = new Map<string, BufferGeometry>(), told: Record<string, number> = {};
  put.forEach((one, i) => {
    const [seconds, lifts, pace, wanted] = loops[i]!; if (!wanted) return; one.put(0, o, air); const hue = [o[8]!, o[9]!, o[10]!], key = `${one.name} ${hue.join(' ')}`, shape = forms.get(key) ?? form(one.name, hue); forms.set(key, shape); told[one.name] = (told[one.name] ?? 0) + 1;
    const body = new Group(), mesh = new Mesh(shape, look); mesh.name = one.name; mesh.scale.setScalar(o[3]!); far(mesh, 'none'); throwsShade(mesh, false); castsShadow(mesh, false); body.add(mesh); into.add(body);
    zone.mover(`${one.name} ${i}`, body, { seconds, samples: STEPS, wave: { axis: [0, 1, 0], metres: lifts, times: Math.max(1, Math.round(seconds * pace / 2 / Math.PI)) }, pose: (u, at) => {
      // (what the wind does fits no loop: the middle of many loops is without it)
      const t = u === 1 ? 0 : u * seconds, sum = [0, 0, 0, 0, 0]; for (let k = 0; k < LOOPS; k++) { one.put(t + k * seconds, o, air); [0, 1, 2, 5, 6].forEach((of, j) => { sum[j]! += o[of]! / LOOPS; }); } at.position.set(sum[0]!, sum[1]!, sum[2]!); at.quaternion.setFromEuler(new Euler(sum[3]!, o[4]!, sum[4]!, 'YXZ'));
    } });
  });
  for (const m of all) if (m.name === 'pad') { m.put(0, o, air); if (near(o[0]!, o[1]!, o[2]!)) pads([...o]); }
  return told;
}
/** dark painted iron, from boxes: from and to along each of the three ways */
function boxed(all: readonly number[][]): BufferGeometry {
  const p: number[] = [], n: number[] = [];
  for (const b of all) for (let axis = 0; axis < 3; axis++) for (const end of [0, 1]) { const u = (axis + 1) % 3, v = (axis + 2) % 3, q = [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]].map(([i, j]) => { const c = [0, 0, 0]; c[axis] = b[axis * 2 + end]!; c[u] = b[u * 2 + i!]!; c[v] = b[v * 2 + j!]!; return c; }); for (const c of end ? q : q.reverse()) { p.push(...c); n.push(...[0, 1, 2].map((k) => (k === axis ? end * 2 - 1 : 0))); } }
  const g = new BufferGeometry(), many = p.length / 3; g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3)); g.setAttribute('normal', new BufferAttribute(new Float32Array(n), 3)); g.setAttribute('color', new BufferAttribute(new Float32Array(many * 3).map((_, i) => Math.sqrt([.05, .052, .058][i % 3]!)), 3)); g.setAttribute('aLook', new BufferAttribute(new Float32Array(many).fill(.7), 1)); for (const name of ['aA', 'aB', 'aC']) g.setAttribute(name, new BufferAttribute(new Float32Array(many), 1)); return g;
}
/** what glows only where there is light behind it */
function dark(g: BufferGeometry): BufferGeometry { const look = g.getAttribute('aLook'); for (let i = 0; i < look.count; i++) if (look.getX(i) > 400) look.setX(i, .95); return g; }
