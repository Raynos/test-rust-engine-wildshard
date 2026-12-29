// The fronts of the plain city's houses as one sees them from some 20 m on: what stands out of the walls as plain boxes, glass, and shades (the room: src/fronts/middle.ts, whose own code makes them here).
// The room draws each cell of 64 m as one mesh and changes to the painted walls at 112 m; here they come in tiles, and sink into their wall where another form takes over (shaders/front.ts).
import { BufferAttribute, BufferGeometry, Mesh, Vector3, type Group, type Material } from 'three';
import { castsShadow, far, MOST_PANELS, PANEL_STEPS, panelPoint, panels, panelWall, throwsShade, type Panel, type PanelWall } from '@engine2/sdk';
import { IS, LAWS, packed, type Says } from '../shaders/front.ts';
import { bakedFronts } from './baked.ts';
import { EDGE } from './convert.ts';
import { inHall } from './gates.ts';
import { bayOf } from './overstairs.ts';
import { hasFronts, room, type City, type Solid } from './room.ts';

/** m: the widest that a tile of large things and one of small ones gets if it holds enough, and where each is gone. Small is what the room leaves out from some 50 m on: sills, sides, undersides, rods */
export const TILE = { large: 64, small: 40 } as const, SINKS = { large: [92, 112], small: [46, 58] } as const;
/** Rectangles that are enough for a tile: with fewer it gets as wide as `CELL` */
const ENOUGH = 600, CELL = 64;
type Size = keyof typeof TILE;
const SIZES = ['large', 'small'] as const;
/** Steps of 1/256 m: all that lies flat on a wall lies so far before it, or it would flicker with the house's own face */
const LAID = 3;

/** One rectangle: its corners in steps of its wall, and what its points say */
interface Quad { corners: number[]; col: number[]; says: [number, number, number, number][] }
/** What one bay has of one size, in the frame of its front */
interface Part { name: 'front' | 'bars'; size: Size; middle: readonly number[]; wall: PanelWall; quads: Quad[] }

/** Parts that lie together, as many as one shape holds */
function tiled(parts: Part[], widest: number): Part[][] {
  const out: Part[][] = [], cells = new Map<string, Part[]>(); for (const p of parts) { const id = p.middle.map((v) => Math.floor(v / CELL)).join(' '), l = cells.get(id); if (l) l.push(p); else cells.set(id, [p]); }
  const left = [...cells.values()].reverse();
  for (let list = left.pop(); list; list = left.pop()) {
    const n = list.reduce((s, p) => s + p.quads.length, 0), size = [0, 1, 2].map((k) => { let lo = Infinity, hi = -Infinity; for (const p of list!) { lo = Math.min(lo, p.middle[k]!); hi = Math.max(hi, p.middle[k]!); } return hi - lo; });
    if (list.length === 1 || (n <= MOST_PANELS && (n <= ENOUGH || Math.hypot(...size) <= widest))) { out.push(list); continue; }
    const k = size.indexOf(Math.max(...size)), sorted = list.map((p, i) => [p, i] as const).sort((a, b) => a[0].middle[k]! - b[0].middle[k]! || a[1] - b[1]).map((e) => e[0]), half = sorted.length >> 1; left.push(sorted.slice(half), sorted.slice(0, half));
  }
  return out;
}
/** One shape of them, wall by wall */
function shape(name: string, parts: Part[]): BufferGeometry {
  const walls: PanelWall[] = [], by = new Map<string, Part[]>(), list: Panel[] = [], pos: number[] = [], nrm: number[] = [], uv: number[] = [], col: number[] = [], says: [number[], number[], number[], number[]] = [[], [], [], []], index: number[] = [];
  for (const p of parts) { const id = [...p.wall.at, ...p.wall.turn].join(' '), l = by.get(id); if (l) l.push(p); else by.set(id, [p]); }
  for (const same of by.values()) {
    const wall = same[0]!.wall; walls.push(wall);
    for (const q of same.flatMap((p) => p.quads)) {
      const k0 = list.length * 4, at = [0, 1, 2, 3].map((c) => panelPoint(wall, q.corners[c * 3]!, q.corners[c * 3 + 1]!, q.corners[c * 3 + 2]!)), a = at[1]!.map((v, k) => v - at[0]![k]!), b = at[3]!.map((v, k) => v - at[0]![k]!), n = [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!], l = Math.hypot(...n);
      list.push({ wall: walls.length - 1, corners: q.corners }); col.push(...q.col); uv.push(0, 0, 1, 0, 1, 1, 0, 1); index.push(k0, k0 + 1, k0 + 2, k0, k0 + 2, k0 + 3);
      for (let c = 0; c < 4; c++) { pos.push(...at[c]!); nrm.push(n[0]! / l, n[1]! / l, n[2]! / l); q.says[c]!.forEach((v, k) => says[k]!.push(v)); }
    }
  }
  const g = new BufferGeometry(), put = (name: string, a: number[], n: number): void => { g.setAttribute(name, new BufferAttribute(new Float32Array(a), n)); }; g.name = name;
  put('position', pos, 3); put('normal', nrm, 3); put('uv', uv, 2); put('color', col, 4); ['aWhat', 'aWide', 'aHigh', 'aOut'].forEach((name, k) => put(name, says[k]!, 1)); g.setIndex(index); return panels(g, { walls, list, laws: LAWS });
}
type Making = { pos: number[]; nrm: number[]; tone: number[]; put: number[]; by: number[]; index: number[]; little: number[] };

/** `within`: only what is near enough to be wanted, for quick looks */
export function flats(city: City, into: Group, materials: { front: Record<Size, Material>; bars: Record<Size, Material> }, within: (x: number, y: number, z: number) => boolean = () => true): Record<string, number> {
  const told: Record<string, number> = {}, tell = (k: string, n = 1): void => { told[k] = (told[k] ?? 0) + n; }, all = city.solids;
  const list = bakedFronts(city), dyes = new Map<string, number>(); for (const b of all) if (b.paint && hasFronts(city, b)) dyes.set(room.nameOf(b), city.palette[b.paint.tint] ?? 0x808080);
  const parts: Part[] = [], steps = (v: number): number => Math.round(v * PANEL_STEPS);
  /** Takes over what V2's code has drawn. `at`: the foot of the front it belongs to, `turn` the way that looks (radians) */
  const takes = (from: Making, name: 'front' | 'bars', middle: readonly number[], at: readonly number[], turn: number): void => {
    const ways = [from.index, from.little] as const, wall = panelWall(at[0]!, at[1]!, at[2]!, turn), own = SIZES.map((size): Part => ({ name, size, middle, wall, quads: [] })), sn = Math.sin(turn), cs = Math.cos(turn), yaw = ((Math.round(turn / Math.PI * 128) % 256) + 256) % 256;
    ways.forEach((ix, w) => {
      for (let i = 0; i < ix.length; i += 6) {
        const c = [ix[i]!, ix[i + 1]!, ix[i + 2]!, ix[i + 5]!] as const, kind = from.put[c[0] * 4]!, by = from.by, tone = from.tone, a = c[0] * 4, out = c.map((k) => (from.pos[k * 3]! - at[0]!) * sn + (from.pos[k * 3 + 2]! - at[2]!) * cs), flat = Math.max(...out) - Math.min(...out) < 1e-4 && out[0]! < LAID / PANEL_STEPS;
        if (c.every((k) => inHall(from.pos[k * 3]!, from.pos[k * 3 + 1]!, from.pos[k * 3 + 2]!))) { tell('left out in the hall of the station'); continue; }
        // (a wall that throws no light on itself is the house's own face, which is there already)
        if (kind === IS.wall && out[0]! < .001 && !by[a + 3]) { tell('bare walls left to the houses'); continue; }
        // (first the corner that its picture begins at)
        const corners = c.flatMap((k, j) => { const x = from.pos[k * 3]! - at[0]!, z = from.pos[k * 3 + 2]! - at[2]!; return [steps(x * cs - z * sn), steps(from.pos[k * 3 + 1]! - at[1]!), flat ? LAID : steps(out[j]!)]; }), side = (i: number): number => Math.hypot(corners[i * 3]! - corners[0]!, corners[i * 3 + 1]! - corners[1]!, corners[i * 3 + 2]! - corners[2]!);
        if (!side(1) || !side(3)) { tell('narrower than 2 mm'); continue; }
        const cm = c.map((_, j) => Math.min(kind === IS.wall ? 15 : 127, Math.max(0, Math.round(corners[j * 3 + 2]! / PANEL_STEPS * LAWS[2])))), g = [0, 1, 2, 3].map((i) => tone[a + i]!), say: Says = kind === IS.glass
          ? { kind, wide: by[a]!, high: by[a + 1]!, depth: 0, room: by[a + 2]! % 32, curtain: by[a + 3]! % 8, lamp: Math.floor(by[a + 3]! / 8), seed: g[0]! + g[1]! * 256 }
          : kind === IS.wall ? { kind, wide: g[2]!, high: g[3]!, depth: 0, yaw, as: g[0]!, more: by[a + 3]! } : { kind, wide: g[0]!, high: g[1]!, depth: 0, yaw, ...(kind === IS.glows ? { which: by[a + 3]!, more: g[3]! } : {}) };
        // (one depth for a whole pane: its pixels read that number too)
        if (kind === IS.glass) cm.fill(Math.round(out.reduce((s, z) => s + z, 0) * 25 + 1e-6));
        const quad: Quad = { corners, col: [], says: cm.map((depth) => packed({ ...say, depth })) };
        for (const k of c) { const o = k * 4, last = from.put[o + 3]! / 255; if (kind === IS.glass) quad.col.push(1, 1, 1, last); else quad.col.push(by[o]! / 255, by[o + 1]! / 255, by[o + 2]! / 255, last); }
        own[SIZES.indexOf(SIZES[kind === IS.wall && out[0]! > .001 ? 1 : w]!)]!.quads.push(quad); tell(`${name} ${Object.keys(IS)[kind]}`, 2);
      }
    });
    parts.push(...own.filter((p) => p.quads.length));
  };
  const edge = (x: number, z: number): boolean => Math.max(Math.abs(x), Math.abs(z)) > EDGE - 1.4;
  for (const cell of list.cells) for (const f of list.in(cell)) {
    const rgb = dyes.get(room.keyOf(f)); if (rgb === undefined) { tell('fronts without a house'); continue; } const turn = f.turn * Math.PI / 180, cs = Math.cos(turn), sn = Math.sin(turn), at = (x: number): readonly [number, number] => [f.at[0] + x * cs, f.at[2] - x * sn];
    for (const own of f.bays) {
      const b = bayOf(f, own);
      const mid = at(b.x + b.wide / 2), y = f.at[1] + b.y + b.high / 2; if (!within(mid[0], y, mid[1]) || edge(...at(b.x)) || edge(...at(b.x + b.wide))) continue; tell('bays');
      const m = new room.Middle([0, 0, 0]); m.bay(f, b, rgb, false); takes(m, 'front', [mid[0], y, mid[1]], f.at, turn); takes(m.bars, 'bars', [mid[0], y, mid[1]], f.at, turn);
    }
  }
  // rooms that a tenant built on to a wall: a parapet, a band of glass over it, a lid, a hand's breadth outside the box that stands there for good
  all.forEach((b: Solid, no) => {
    const kind = city.kind(b); if ((kind !== 'bay' && kind !== 'wall block') || (b.rot && Math.abs(b.rot.x) + Math.abs(b.rot.z) > 1e-6) || b.hull || !b.paint || !within(b.x, b.y, b.z) || edge(Math.abs(b.x) + b.hx, Math.abs(b.z) + b.hz)) return; tell('rooms built on'); const yaw = b.rot ? 2 * Math.atan2(b.rot.y, b.rot.w) : 0; // (what leans is no room, in V2 too)
    const m = new room.Middle([0, 0, 0]); m.block([b.x, b.y, b.z, b.hx * 2 + .03, b.hy * 2 + .03, b.hz * 2 + .03, yaw, city.palette[b.paint.tint] ?? 0x808080, b.nth ?? no]);
    // (each side has its own way to look; its top and bottom go with the first. Their normals are rounded, so the turn comes from the box: half a degree more and a wide room's panes hang a centimetre too deep)
    for (const ix of [m.index, m.little] as number[][]) for (let i = 0; i < ix.length; i += 6) { const o = ix[i]! * 4, turn = Math.abs(m.nrm[o + 1]) > 90 ? yaw : yaw + Math.round((Math.atan2(m.nrm[o], m.nrm[o + 2]) - yaw) / (Math.PI / 2)) * Math.PI / 2, half = Math.abs(Math.sin(turn - yaw)) > .7 ? b.hx : b.hz, part = { ...m, index: ix === m.index ? ix.slice(i, i + 6) : [], little: ix === m.index ? [] : ix.slice(i, i + 6) }; takes(part, 'front', [b.x, b.y, b.z], [b.x + Math.sin(turn) * (half + .003), b.y, b.z + Math.cos(turn) * (half + .003)], turn); }
  });
  for (const name of ['front', 'bars'] as const) for (const size of SIZES) for (const [i, list] of tiled(parts.filter((p) => p.name === name && p.size === size), TILE[size]).entries()) {
    const g = shape(`flat ${name} ${size} ${i}`, list), mesh = new Mesh(g, materials[name][size]); g.computeBoundingBox(); const leaves = SINKS[size][1] + g.boundingBox!.getSize(new Vector3()).length() / 2; mesh.name = g.name; mesh.userData.panels = true;
    // (by then all of it has sunk into its wall: the way to the tile's middle is longer than to its nearest corner)
    far(mesh, 'none', { thin: Math.ceil(leaves), gone: Math.ceil(Math.ceil(leaves) / .79), from: 'own middle' }); throwsShade(mesh, false); castsShadow(mesh, false); into.add(mesh); tell(`triangles ${name} ${size}`, g.index!.count / 3); tell(`meshes ${name} ${size}`); tell(`reach ${name} ${size}`, leaves * leaves * g.index!.count / 3);
  }
  for (const name of ['front', 'bars']) for (const size of SIZES) { const k = `reach ${name} ${size}`; if (told[k]) told[k] = Math.sqrt(told[k]! / told[`triangles ${name} ${size}`]!); }
  return told;
}
