// What the travel version builds on its sandbars: a boardwalk with painted edges, four bridges high enough for a mast, a compass of planks in the
// middle, and at each gate two masts with a string of flags. Made with the room's own timber kit, so it is painted and lit as the room's docks are.
import { BoxGeometry, Matrix4, Mesh, Vector3, type BufferGeometry } from 'three';
import { SEA } from '../shaders/common.ts';
import { T, mixc } from './room/render/geo.ts';
import { Site, WOOD } from './room/render/models/kit.ts';
import type { Terrain } from './room/world/terrain.ts';
import type { GameWorld } from './room/world/world.ts';
import { BRIDGE, MIDDLE, WALK, WAYS, roadY } from './travel.ts';

const V = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);
export const LONG = 6;
const PLANKS = 10, BAND = 2.1;
/** One length of the walk, standing in many places. Its top is at 0 and it runs along z. */
export interface Lengths { planks: BufferGeometry; deck: BufferGeometry; at: Matrix4[] }
export interface Causeway { lengths: Lengths[]; site: { mesh: Mesh; lights: Site['lights']; layer: 'upper' } }

/** Planks laid across the way, their ends painted. They leave with distance; the deck under them stays. */
function length(hue: number): BufferGeometry {
  const s = new Site('walk', 41), d = LONG / PLANKS;
  for (let i = 0; i < PLANKS; i++) {
    const z = -LONG / 2 + d * (i + .5), tone = mixc(WOOD.pale, i % 2 ? 0x000000 : 0xffffff, .05 + ((i * 7) % 3) * .025), paint = mixc(hue, i % 2 ? 0x000000 : 0xffffff, .04 + ((i * 5) % 3) * .03);
    s.b.box(2 * (WALK - BAND), .14, d - .05, tone, T(0, -.07, z), { jitter: .05 });
    // (a dark strip hides the deck in the gap)
    if (i) s.b.box(2 * WALK, .04, .05, mixc(WOOD.dark, WOOD.pale, .4), T(0, -.06, z - d / 2));
    for (const k of [1, -1]) s.b.box(BAND, .14, d - .05, paint, T(k * (WALK - BAND / 2), -.07, z), { jitter: .04 });
  }
  return s.build().geometry;
}
/** The beams, and inside the planks one plain board in each colour, 5 cm below their tops: from afar the road is this, one line of three stripes. */
function deck(hue: number): BufferGeometry {
  const s = new Site('deck', 43), gap = .05 * PLANKS / LONG, plain = (c: number) => mixc(mixc(c, 0x808080, .07), WOOD.dark, gap);
  s.b.box(2 * (WALK - BAND), .08, LONG, plain(WOOD.pale), T(0, -.09, 0));
  for (const k of [1, -1]) { s.b.box(BAND - .02, .08, LONG, plain(hue), T(k * (WALK - BAND / 2 - .01), -.09, 0)); s.b.box(.3, .34, LONG, WOOD.dark, T(k * (WALK - .5), -.31, 0)); }
  return s.build().geometry;
}
/** The same length as one unbroken floor, for feet and hoverboards: planks have gaps. */
export const floor = (): BufferGeometry => new BoxGeometry(2 * WALK, .4, LONG + .3).translate(0, -.2, 0);

/** Metres of air between the masthead of a boat `tall` metres high and the lowest timber over the channel, on the highest wave the room's sea raises there in ten minutes. */
export function headroom(way: Causeway, world: GameWorld, tall: number): number {
  let least = Infinity; const P = way.site.mesh.geometry.attributes.position, was = world.env.time;
  for (const { dir: [dx, dz] } of WAYS) {
    let low = roadY(BRIDGE.at) - .48, crest = SEA;   // (the walk's own beams reach 48 cm down)
    for (let i = 0; i < P.count; i++) { const along = P.getX(i) * dx + P.getZ(i) * dz, y = P.getY(i); if (Math.abs(along - BRIDGE.at) < 6.5 && Math.abs(P.getX(i) * dz - P.getZ(i) * dx) < WALK + 1 && y > SEA) low = Math.min(low, y); }
    for (let t = 0; t < 600; t += .5) { world.env.time = t; for (const s of [-6, 0, 6]) crest = Math.max(crest, SEA + world.sea.surfaceAt(dx * BRIDGE.at + dz * s, dz * BRIDGE.at + dx * s) - world.env.tide); }
    least = Math.min(least, low - crest - tall);
  }
  world.env.time = was; return least;
}

export function buildCauseway(land: Terrain): Causeway {
  const hues = [...new Set(WAYS.map((w) => w.hue))], lengths = hues.map((hue): Lengths => ({ planks: length(hue), deck: deck(hue), at: [] })), s = new Site('causeway', 97);
  for (const { dir: [dx, dz], hue } of WAYS) {
    const at = (r: number, side: number, y: number): Vector3 => V(dx * r - dz * side, y, dz * r + dx * side), yaw = Math.atan2(dx, dz), list = lengths[hues.indexOf(hue)].at, ground = (p: Vector3): number => land.upperAt(p.x, p.z);
    for (let r = 250; r > MIDDLE - 1; r -= LONG) {
      const y0 = roadY(r), y1 = roadY(r - LONG), mid = r - LONG / 2;
      list.push(T(dx * mid, (y0 + y1) / 2, dz * mid, 0, yaw, 0).multiply(T(0, 0, 0, -Math.atan2(y0 - y1, LONG), 0, 0)).multiply(new Matrix4().makeScale(1, 1, (Math.hypot(LONG, y0 - y1) + .01) / LONG)));
    }
    // the bridge: piles in the sand and the shallows, none in the middle where boats pass, and a rope along each side
    const near = BRIDGE.at - BRIDGE.flat - BRIDGE.ramp + 4, far = BRIDGE.at + BRIDGE.flat + BRIDGE.ramp - 4;
    for (const side of [1, -1]) {
      let last: Vector3 | null = null;
      for (let r = near; r <= far + .1; r += LONG) {
        const top = at(r, side * (WALK + .25), roadY(r) + 1.15), open = Math.abs(r - BRIDGE.at) < 11, foot = open ? roadY(r) - .7 : Math.max(Number.isFinite(ground(top)) ? ground(top) : -30, -30) - 1;
        s.b.cyl(.14, .19, top.y - foot, 6, WOOD.dark, T(top.x, foot, top.z), { jitter: .07 }); s.b.ico(.2, 0, hue, T(top.x, top.y + .05, top.z));
        if (last) s.rope(last.clone().add(V(0, -.12, 0)), top.clone().add(V(0, -.12, 0)), .28, .045);
        if (!open && roadY(r) > 1.6) { const l = at(r, WALK, roadY(r) - .6), q = at(r, -WALK, roadY(r) - .6); if (side > 0) s.beam(l, q, .2, WOOD.dark); const low = Math.max(SEA + .4, foot + 1); s.beam(V(top.x, low, top.z), at(r, side * 1.2, roadY(r) - .6), .1, WOOD.b); }
        last = top;
      }
    }
    for (const r of [BRIDGE.at - 11.6, BRIDGE.at + 11.6]) for (const side of [1, -1]) s.beam(at(r, side * (WALK - .5), roadY(r) - .7), at(BRIDGE.at, side * (WALK - .5), roadY(BRIDGE.at) - .55), .24, WOOD.dark);
    // lanterns by the way, one side and then the other
    for (let r = 32, k = 0; r < 246; r += 24, k++) { if (r > near && r < far) continue; const side = k % 2 ? 1 : -1, p = at(r, side * (WALK + .7), 0), m = T(p.x, -.6, p.z, 0, yaw + (side > 0 ? Math.PI : 0), 0, 1.3, 1.45, 1.3); s.piece('lantern-post', m, () => s.lanternPost(m)); }
    // the gate: two masts, a spar well over a mast's height, and flags
    const [a, b] = [1, -1].map((side) => at(246.5, side * (WALK + 1.4), -.9)), high = 10.5;
    for (const p of [a, b]) { s.b.cyl(.2, .34, high + 2, 8, WOOD.dark, T(p.x, p.y, p.z), { jitter: .05 }); s.b.ico(.42, 1, 0xffc83a, T(p.x, p.y + high + 2.2, p.z)); s.solidCyl(.4, high, T(p.x, p.y, p.z)); for (const h of [1.6, 3.2]) s.b.cyl(.37, .4, .5, 8, hue, T(p.x, p.y + h, p.z)); }
    const up = V(0, high, 0), l = a.clone().add(up), q = b.clone().add(up); s.beam(l, q, .16, WOOD.b);
    for (let i = 0; i < 9; i++) { const p = l.clone().lerp(q, (i + .5) / 9), w = .62, o = V(dz * w, 0, dx * w), c = i % 2 ? 0xfff2d8 : hue; s.b.quad(p.clone().sub(o), p.clone().add(o), p.clone().add(V(0, i % 2 ? -1.5 : -2.1, 0)), p.clone().add(V(0, i % 2 ? -1.5 : -2.1, 0)), c, true); }
  }
  // the middle: a round deck with a compass rose, each point in the colour of its way
  const R = MIDDLE, ring = 64, P = (r: number, a: number, y: number): Vector3 => V(Math.sin(a) * r, y, Math.cos(a) * r), TAU = Math.PI * 2;
  for (let i = 0; i < ring; i++) {
    const a = i / ring * TAU, b = (i + 1) / ring * TAU, wood = mixc(WOOD.pale, i % 2 ? 0x000000 : 0xffffff, .05 + (i * 7 % 3) * .03);
    s.b.quad(P(0, a, -.05), P(R - 1.2, a, -.05), P(R - 1.2, b, -.05), P(0, b, -.05), wood);
    s.b.quad(P(R - 1.2, a, -.03), P(R, a, -.03), P(R, b, -.03), P(R - 1.2, b, -.03), mixc(0x4a7ad8, 0xffffff, i % 2 ? .1 : 0)); s.b.quad(P(R, a, -.03), P(R, a, -1.1), P(R, b, -1.1), P(R, b, -.03), WOOD.dark);
  }
  for (let i = 0; i < 8; i++) {
    const a = i * TAU / 8, main = i % 2 === 0, tip = main ? 13.4 : 8.6, w = main ? 3.4 : 2.3, y = main ? .02 : -.015, c = main ? (i % 4 ? WAYS[2].hue : WAYS[0].hue) : 0xffc83a, o = P(0, a, y);
    s.b.quad(o, P(w, a - TAU / 16, y), P(tip, a, y), P(tip - .01, a, y), c); s.b.quad(o, P(tip, a, y), P(tip - .01, a, y), P(w, a + TAU / 16, y), mixc(c, 0x000000, .22));
  }
  const geometry = s.build().geometry; return { lengths, site: { mesh: new Mesh(geometry), lights: s.lights, layer: 'upper' } };
}
