// The round tower's lit windows for whoever looks from another zone. A look from afar ends at 1,100 m (FAR_LOOK_ENDS in the engine's shade.wgsl), and past that a wall is only the colour of its corners. This tower stands
// at the back of the city, 240 m and more behind the towers on the southern edge: from where those still have their windows it was a bare grey cylinder. So some of its windows are there as faces of their own from 180 m on,
// each in the very cell that far_home (shaders/home.ts) lights, in the same colour. Up to 1,100 m they lie on the painted ones, and nothing doubles.
import { BufferAttribute, BufferGeometry, Mesh, type Group, type Material } from 'three';
import { castsShadow, far, solid, throwsShade } from '@engine2/sdk';
import { HOUR } from '../shaders/common.ts';
import { BRIGHTEST } from '../shaders/things.ts';
import type { City, Solid } from './room.ts';

/** as the room counts metres: its middle, how far out its wall's 32 fields stand, and from where on up it is seen over the houses before it */
export const TOWER = { x: 120, z: 140, wall: 45, fields: 32, low: 262 } as const;
/** `from`: m, where they begin. From 187 m on whatever stands once is part of the land's shape in the cook, and there nothing can wait for its turn: with 500 it refused; `out`: m before the wall; `least`: windows darker than this share of the brightest stay out */
export const PANES = { from: 180, out: .14, least: .72 } as const;

const f = Math.fround, fract = (v: number): number => v - Math.floor(v), soft = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** the shaders' dice, number for number (shaders/wall.ts) */
export function pcg(v: number): number { const s = (Math.imul(v >>> 0, 747796405) + 2891336453) >>> 0, w = Math.imul(((s >>> ((s >>> 28) + 4)) ^ s) >>> 0, 277803737) >>> 0; return f(f(((w >>> 22) ^ w) >>> 0) * f(2.3283064365386963e-10)); }
const more = (h: number, k: number): number => fract(f(h * k));
const houseOf = (no: number, storey: number, own: number): number => pcg(Math.floor((no + Math.floor(own * 1.7)) / 4) * 13 + Math.floor((storey + own * 3) / 7) * 71 + own * 29 + 1700);

export interface Lit { /** the window, across its cell from 0 to 1 and in metres over its floor */ x: [number, number]; y: [number, number]; colour: [number, number, number] }
/** What far_home lights in the cell `pane` (2.9 m each, along x or, `side`, along z) of the storey `storey` (3 m each), on a wall at `at` that looks along `n`. Null where it is dark. */
export function litAt(pane: number, storey: number, side: boolean, at: readonly [number, number], n: readonly [number, number]): Lit | null {
  const lot = [0, 1].map((k) => { const plot = (at[k]! - n[k]! * .7) / 26; return Math.floor(plot + Math.cos(plot * 2.3) * .16); }) as [number, number];
  const own = Math.trunc(pcg(lot[0] * 57 + lot[1] + (side ? 30100 : 23700)) * 200), B = pcg(lot[0] * 131 + lot[1] + 58000), along = (pane + .5) * 2.9, y = (storey + .5) * 3;
  // (the gap between two houses has no lamps)
  if (Math.abs((fract(along / 26 + Math.cos(along * .08846) * .16) - .5) * 26) > 11.4) return null;
  const group = pcg(Math.floor(along / 11) * 7 + Math.floor(y / 9) * 983 + Math.floor(f(B * 97)) + 6500), flat = pcg((pane >> 1) + storey * 29 + own * 53 + 7);
  const C = pcg(pane * 3 + storey * 127 + own * 31 + 500), H = houseOf(pane, storey, own); if (group < .52 || more(flat, 131) < .3 || more(C, 17) < .1) return null;
  const K = more(C, 53) >= .8 ? more(C, 131) : more(H, 37), is = K <= .24 ? 0 : K <= .5 ? 1 : K <= .78 ? 2 : 3;
  const bright = (more(group, 57) * .5 + .5) * .85 * HOUR.lit * 3.5;
  return { x: [[.3, .14, .16, .32][is]! + more(H, 91) * .06, [.68, .84, .82, .66][is]!], y: [[1.3, .92, .12, .8][is]!, 2.36 + more(H, 57) * .2], colour: (more(group, 23) < .78 ? [1, .58, .27] : [.7, .86, 1]).map((v) => v * bright) as [number, number, number] };
}
/** From where to where the wall of each field goes, and how far out it stands, by the city's own houses: they are 11 m high, 32 in a ring. */
function fields(city: City): [number, number, number][][] {
  const made: [number, number, number][][] = Array.from({ length: TOWER.fields }, () => []);
  for (const b of city.solids as Solid[]) {
    const x = b.x - TOWER.x, z = b.z - TOWER.z, r = Math.hypot(x, z), out = r + b.hz; if (!b.paint || b.paint.as < 64 || b.paint.as > 75 || b.hy < 4 || r > 40 || Math.abs(out - TOWER.wall) > 1) continue;
    made[((Math.round(Math.atan2(z, x) / (Math.PI * 2) * TOWER.fields - .5) % TOWER.fields) + TOWER.fields) % TOWER.fields]!.push([b.y - b.hy, b.y + b.hy, out]);
  }
  return made;
}
export function panes(city: City, world: Group, glow: Material): { windows: number; triangles: number } {
  const pos: number[] = [], nrm: number[] = [], col: number[] = [], idx: number[] = [], walls = fields(city), wide = Math.PI * 2 / TOWER.fields, half = TOWER.wall * Math.tan(wide / 2) - .5, most = .85 * HOUR.lit * 3.5; let low = Infinity, high = -Infinity, windows = 0;
  walls.forEach((parts, i) => {
    const a = (i + .5) * wide, n = [Math.cos(a), Math.sin(a)] as const, t = [-n[1], n[0]] as const, side = Math.abs(n[0]) > Math.abs(n[1]), k = side ? 1 : 0, mid = [TOWER.x + n[0] * TOWER.wall, TOWER.z + n[1] * TOWER.wall] as const;
    for (const [y0, y1] of parts) { low = Math.min(low, y0); high = Math.max(high, y1); }
    // (a field is `half` to both sides of its middle; how far along x or z that is depends on how it is turned)
    const ends = [mid[k]! - Math.abs(t[k]!) * half, mid[k]! + Math.abs(t[k]!) * half] as const, on = (along: number): [number, number] => { const s = (along - mid[k]!) / t[k]!; return [mid[0] + t[0] * s, mid[1] + t[1] * s]; };
    for (let storey = Math.floor(TOWER.low / 3); storey < Math.ceil(high / 3); storey++) for (let pane = Math.floor(ends[0] / 2.9); pane <= Math.floor(ends[1] / 2.9); pane++) {
      const lit = litAt(pane, storey, side, on((pane + .5) * 2.9), n); if (!lit || Math.max(...lit.colour) < PANES.least * most) continue;
      const from = Math.max((pane + lit.x[0]) * 2.9, ends[0]), to = Math.min((pane + lit.x[1]) * 2.9, ends[1]), y0 = storey * 3 + lit.y[0], y1 = storey * 3 + lit.y[1]; if (to - from < .7 ) continue;
      const behind = parts.filter(([p, q]) => p < y1 && q > y0), wall = Math.max(...behind.map((b) => b[2])) - TOWER.wall + PANES.out; if (!parts.some(([p, q]) => p <= y0 && q >= y0) || !parts.some(([p, q]) => p <= y1 && q >= y1)) continue;
      const [p, q] = t[k]! > 0 ? [on(from), on(to)] : [on(to), on(from)], o = pos.length / 3; windows++;
      // (seen from outside, along t is to the left: up from the right corner first)
      for (const [c, y] of [[p, y0], [p, y1], [q, y1], [q, y0]] as const) { pos.push(c[0] + n[0] * wall - TOWER.x, y, c[1] + n[1] * wall - TOWER.z); nrm.push(n[0], 0, n[1]); col.push(...lit.colour.map((v) => v / (2 * DIM * BRIGHTEST)), 1); }
      idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
    }
  });
  if (!windows) return { windows, triangles: 0 };
  const middle = (low + high) / 2, make = (p: number[], m: number[], c: number[], index: number[]): BufferGeometry => { const g = new BufferGeometry(), set = (name: string, v: number[], w: number): void => { g.setAttribute(name, new BufferAttribute(new Float32Array(v), w)); }; set('position', p.map((v, i) => i % 3 === 1 ? v - middle : v), 3); set('normal', m, 3); set('color', c, 4); set('aGlow', Array.from({ length: p.length / 3 }, () => DIM), 1); g.setIndex(index); return g; };
  // What starts from afar has to take over from something at its own place that leaves there. That is this ring inside the tower's wall, black, which nobody ever sees.
  const ring: number[] = [], out: number[] = [], dark: number[] = [], round: number[] = [], sides = 16; let top = -Infinity, foot = Infinity; for (let i = 1; i < pos.length; i += 3) { top = Math.max(top, pos[i]!); foot = Math.min(foot, pos[i]!); }
  for (let i = 0; i < sides; i++) { const a = i / sides * Math.PI * 2, r = TOWER.wall - .6; for (const y of [foot, top]) { ring.push(Math.cos(a) * r, y, Math.sin(a) * r); out.push(Math.cos(a), 0, Math.sin(a)); dark.push(0, 0, 0, 1); } const p = i * 2, q = (i + 1) % sides * 2; round.push(p, p + 1, q + 1, p, q + 1, q); }
  const inner = new Mesh(make(ring, out, dark, round), glow), lit = new Mesh(make(pos, nrm, col, idx), glow); inner.name = 'round tower inside its wall'; lit.name = 'round tower windows';
  for (const m of [inner, lit]) { m.position.set(TOWER.x, middle, TOWER.z); throwsShade(m, false); castsShadow(m, false); solid(m, false); /* (what nobody marks is solid as it is drawn, and this ring would shut every way through the wall) */ world.add(m); }
  far(inner, 'none', { thin: PANES.from, gone: PANES.from / .8 }); far(lit, 'auto', { starts: PANES.from });
  return { windows, triangles: idx.length / 3 };
}
/** aGlow under .35: an even light without a core (shaders/things.ts, `shining`) */
const DIM = .3;
