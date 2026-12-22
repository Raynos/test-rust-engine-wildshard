import { Rng, TAU } from '../../core/util.ts';
import type { Geo } from '../../gfx/geo.ts';
import { T } from '../../gfx/textures.ts';
import { bush, reeds } from '../flora.ts';
import { wildflower, waterLily } from '../wildflowers.ts';
import type { Terrain } from '../terrain.ts';
import { LAKE, PADS, PAL, ROADS, ROAD_SAMPLES, inTown, roadDist } from '../layout.ts';
import { Raw, bench, cart, fence, hayBale, lampPost, pixelText, sack, trough, well } from '../props.ts';
import { hasPiece, piece } from '../pieces.ts';
import { buildClimbCartway, crossesCarterBay } from '../west/climb-cartway.ts';
import { scareDummy, tripod } from './kit.ts';
import type { Ctx } from './kit.ts';

const face = (x: number, z: number, tx: number, tz: number) => Math.atan2(tx - x, tz - z);
const WOOD = 0xa9753f, WOOD_D = 0x7a5632;

/** Jetty geometry shared with the dynamic half (vista, fireflies, cog). */
export const JETTY = { a: -0.36, r0: 44, r1: 24, w: 2.4 };
export const jettyPoint = (r: number, side = 0): [number, number] => {
  const ca = Math.cos(JETTY.a), sa = Math.sin(JETTY.a);
  return [LAKE.x + ca * r - sa * side, LAKE.z + sa * r + ca * side];
};

/**
 * A seine hung to dry between two stakes: a head rope sagging from stake to stake with cork floats
 * on it, a knotted diamond mesh hanging open below, and a leaded footline lying on the shore.
 * `gy(x, z)` is the ground under a local point; the stakes stand at (x0, z) and (x1, z).
 */
function dryingNet(g: Geo, gy: (x: number, z: number) => number, x0: number, x1: number, z: number) {
  type P = [number, number, number];
  const CORD = 0xbda77c, ROPE = 0x8f7a55, CORK = 0xc98f5a, LEAD = 0x4d5257;
  const N = 12, M = 9, TOP = 1.72;
  const ties: P[] = [];
  // stakes: driven into the slope, leaning a little apart under the rope's pull
  for (const [sx, lean] of [[x0, 0.07], [x1, -0.06]] as const) {
    const foot = gy(sx, z) - 0.35, len = TOP + 0.35 + 0.16;
    const wrap = len - .235;
    ties.push([sx-wrap*Math.sin(lean), foot+wrap*Math.cos(lean), z+.052]);
    g.push().translate(sx, foot, z).rotateZ(lean);
    g.cylUp(0.045, 0.062, len, 7, { color: WOOD_D, layer: T.BARK, uvScale: 0.5, col: true });
    for (const dy of [0.2, 0.235, 0.27]) g.torus(0.052, 0.012, 5, 10, { at: [0, len - dy, 0], rot: [Math.PI / 2, 0, 0], color: ROPE, layer: T.CANVAS, col: 'none' });
    g.pop();
  }
  const [left,right] = ties;
  const head = (u: number): P => [left[0]+(right[0]-left[0])*u,
    left[1]+(right[1]-left[1])*u-1.2*u*(1-u), left[2]];
  // the mesh hangs from the head rope, bellies toward the open shore, and its last rows trail on the ground
  const node = (u: number, v: number): P => {
    const h = head(u), drop = 1.62, lie = Math.max(0, v - 0.74) / 0.26;
    const px = h[0] + 0.07 * Math.sin(u * Math.PI * 2) * v + 0.03 * Math.sin(u * 23 + v * 7) * v;
    const pz = h[2] + 0.16 * Math.sin(Math.PI * u) * Math.sin(Math.PI * Math.min(1, v * 1.25)) + lie * lie * 0.62 + 0.03 * Math.sin(u * 17 + 1) * v;
    const ground = gy(px, pz) + 0.022;
    const hung = h[1] - drop * v * (0.93 + 0.07 * Math.sin(u * Math.PI));
    return [px, Math.max(ground, hung + (ground - hung) * lie), pz];
  };
  const at = (i: number, j: number): P => node(Math.min(1, Math.max(0, (i + (j % 2 ? 0.5 : 0)) / N)), j / M);
  const cord = (a: P, b: P, r = 0.0075, color = CORD) => g.tube([a, b], r, 3, { curve: false, div: 1, color, layer: T.CANVAS, uvScale: 0.6, col: 'none' });
  for (let j = 0; j < M; j++) {
    const odd = j % 2 === 1, n = odd ? N - 1 : N;
    for (let i = 0; i <= n; i++) {
      const p = at(i, j);
      // each knot ties down to its two neighbours in the next row
      for (const k of odd ? [i, i + 1] : [i - 1, i]) {
        if (k < 0 || k > (odd ? N : N - 1)) continue;
        cord(p, at(k, j + 1));
      }
      if (j > 0) g.box(0.026, 0.026, 0.026, { at: p, rot: [0.6, 0.7, 0.2], color: 0xa8926a, layer: T.CANVAS, bevel: 0, col: 'none' });
    }
  }
  // selvedge cords down each side, tied back to the stakes
  for (const i of [0, N]) {
    const side: P[] = []; for (let j = 0; j <= M; j += 2) side.push(at(i, j));
    side.push(at(i === 0 ? 0 : N-1, M));
    g.tube(side, 0.011, 4, { color: ROPE, layer: T.CANVAS, uvScale: 0.6, col: 'none' });
  }
  for (const [tie, i, lean] of [[left, 0, .07], [right, N, -.06]] as const) for (const j of [2, 4]) {
    const p = at(i, j), y = p[1]+.06, x=tie[0]+(tie[1]-y)*Math.tan(lean);
    g.push().translate(x,y,z).rotateZ(lean).rotateX(Math.PI/2);
    g.torus(.052,.009,5,10,{color:ROPE,layer:T.CANVAS,col:'none'});
    g.pop();
    cord([x,y,tie[2]],p,.007,ROPE);
  }
  // head rope: made fast round each stake, sagging between them, with the last row of knots on it
  const rope: P[] = []; for (let i = 0; i <= N; i++) rope.push(head(i / N));
  g.tube(rope, 0.019, 6, { color: ROPE, layer: T.CANVAS, uvScale: 0.5, div: 40, col: 'none' });
  for (let i = 1; i < N; i += 2) {
    const a = head((i - 0.18) / N), b = head((i + 0.18) / N), m = head(i / N);
    g.cyl(0.05, 0.05, 0.085, 8, { at: m, rot: [0, 0, Math.atan2(b[1] - a[1], b[0] - a[0]) - Math.PI / 2], color: CORK, layer: T.ENDGRAIN, uvScale: 0.6, col: 'none' });
  }
  // footline: a heavier rope along the last row, lead rings crimped on it, all of it lying on the slope
  const foot: P[] = []; for (let i = 0; i < N; i++) foot.push(at(i, M));
  g.tube(foot, 0.016, 5, { color: ROPE, layer: T.CANVAS, uvScale: 0.5, div: 36, col: 'none' });
  for (let i = 0; i < 7; i++) {
    const p = foot[Math.round(i*(N-1)/6)];
    g.cyl(0.03, 0.03, 0.06, 6, { at: [p[0], p[1] + 0.006, p[2]], rot: [0, 0, Math.PI / 2], color: LEAD, layer: T.METAL, col: 'none' });
  }
}

function rowboat(g: Geo, color: number) {
  type Point = [number, number, number];
  // The transom is broad and upright. The strakes rise as they meet the narrow stem.
  const stations = [[-1.55, .37, .60], [-1.18, .57, .55], [-.67, .66, .52],
    [0, .69, .51], [.68, .63, .54], [1.18, .46, .60], [1.59, .21, .68], [1.86, .018, .77]];
  const skin = new Raw(g);
  const point = (i: number, height: number, side: number): Point => {
    const [x, beam, sheer] = stations[i];
    return [x, .018 + height * sheer, side * beam * (.09 + .91 * Math.sin(height ** .66 * 1.52))];
  };
  const oak = 0x9c805d;
  for (const side of [-1, 1]) {
    for (let i = 0; i < stations.length - 1; i++) {
      for (let j = 0; j < 5; j++) {
        const lap = Math.max(0, (j - .15) / 5);
        const a = point(i, lap, side), b = point(i + 1, lap, side);
        const c = point(i + 1, (j + 1) / 5, side), d = point(i, (j + 1) / 5, side);
        // The lower edge overlaps its neighbour by one plank thickness.
        a[2] += side * .018; b[2] += side * .018;
        const face = side > 0 ? [a,b,c,d] : [d,c,b,a];
        skin.mat(j === 4 ? color : [0x785943,0x927153,0x9f805e,0xa18462][j], T.TIMBER);
        skin.flatQuad(face[0],face[1],face[2],face[3],.8);
        skin.mat(oak, T.TIMBER);
        skin.flatQuad(face[3],face[2],face[1],face[0],.8,.88);
      }
    }
    const rail = stations.map((_, i) => point(i,1,side));
    g.tube(rail,.029,7,{color:oak,layer:T.TIMBER,curve:false,div:rail.length-1,col:'none'});
    for (const i of [1,2,3,4,5]) {
      const rib = [.08,.28,.52,.76,.95].map(h => {
        const p = point(i,h,side); p[2] -= side*.021; return p;
      });
      g.tube(rib,.024,5,{color:0x785d44,layer:T.TIMBER,curve:false,div:4,col:'none'});
    }
  }
  skin.mat(oak,T.TIMBER);
  for (let j = 0; j < 5; j++) {
    const a = point(0,j/5,-1), b = point(0,j/5,1);
    const c = point(0,(j+1)/5,1), d = point(0,(j+1)/5,-1);
    skin.flatQuad(a,b,c,d,.9); skin.flatQuad(d,c,b,a,.9);
  }
  // Limber boards cover the bilge above the waterline all the way to the stem.
  for (let i=0; i<stations.length-1; i++) {
    const rim = (n: number, side: number): Point => {
      const p = point(n,.17/stations[n][2],side);
      return [p[0],.189,p[2]];
    };
    skin.mat(0x796044,T.TIMBER);
    skin.flatQuad(rim(i,-1),rim(i,1),rim(i+1,1),rim(i+1,-1),.8);
  }
  for (const z of [-.26,-.13,0,.13,.26]) {
    g.box(2.24,.055,.119,{at:[-.18,.192,z],color:oak,layer:T.TIMBER,bevel:.009,col:'none'});
  }
  for (const i of [2,4]) {
    const width = Math.abs(point(i,.76,1)[2])*2;
    g.box(.25,.061,width,{at:[stations[i][0],point(i,.76,1)[1],0],color:oak,layer:T.TIMBER,bevel:.017,col:'none'});
  }
  for (const side of [-1,1]) {
    g.push().translate(.03,.475,side*.42).rotateZ(.011).rotateY(side*.11);
    g.tube([[-1.15,0,0],[.63,0,0]],.024,7,{color:oak,layer:T.TIMBER,curve:false,div:1,col:'none'});
    g.sphere(1,10,5,{at:[.89,0,0],scale:[.34,.025,.082],color:oak,layer:T.TIMBER,col:'none'});
    g.pop();
  }
  g.tube([point(7,0,1),point(7,.5,1),point(7,1,1)],.026,7,{color:oak,layer:T.TIMBER,curve:false,div:2,col:'none'});
  g.torus(.049,.012,6,12,{at:[-1.55,.5,0],rot:[0,Math.PI/2,0],color:0x615a4b,layer:T.METAL,col:'none'});

}

function lake(c: Ctx) {
  const r = new Rng(7001), L = LAKE, ca = Math.cos(JETTY.a), sa = Math.sin(JETTY.a);
  /** radius along a bearing where the bed first rises to `lift` above the water line */
  const shore = (a: number, lift: number) => { let rr = 20; while (rr < L.r + 40 && c.h(L.x + Math.cos(a) * rr, L.z + Math.sin(a) * rr) < L.level + lift) rr += 0.3; return rr; };
  // ---- jetty: plank deck on posts, a T-head, rope rails, a lantern
  const [sx, sz] = jettyPoint(JETTY.r0), deckY = Math.max(c.h(sx, sz) + 0.05, L.level + 1.0), len = JETTY.r0 - JETTY.r1;
  const [mx, mz] = jettyPoint((JETTY.r0 + JETTY.r1) / 2);
  // local +X = out along the jetty toward the lake centre... build with X pointing inward
  const yaw = Math.atan2(sa, -ca);
  c.putY(mx, deckY, mz, yaw, (g) => {
    const n = Math.round(len / 0.8);
    for (let i = 0; i < n; i++) g.box(0.76, 0.09, JETTY.w + (i % 3 ? 0 : 0.14), { at: [-len / 2 + (i + 0.5) * (len / n), -0.045, 0], color: i % 4 === 1 ? 0xb98a55 : i % 4 === 3 ? 0x9a6f42 : WOOD, layer: T.PLANKS, uvScale: 0.9, col: 'none', jit: 0.08 });
    g.colBox(len + 0.4, 0.4, JETTY.w, { at: [0, -0.2, 0] });
    // T-head
    for (let i = 0; i < 6; i++) g.box(0.71, 0.09, 6, { at: [len / 2 + 0.375 + i * 0.75, -0.045, 0], color: i % 2 ? 0xb98a55 : WOOD, layer: T.PLANKS, uvScale: 0.9, col: 'none', jit: 0.08 });
    g.colBox(4.5, 0.4, 6, { at: [len / 2 + 2.25, -0.2, 0] });
    for (let i = 0; i <= 5; i++) for (const s of [-1, 1]) {
      const x = -len / 2 + 0.6 + (i / 5) * (len - 0.6);
      g.cyl(0.11, 0.13, 5.6, 6, { at: [x, -1.9, s * (JETTY.w / 2 - 0.05)], color: WOOD_D, layer: T.PLANKS, col: 'none' });
      g.cyl(0.14, 0.14, 0.07, 6, { at: [x, 0.93, s * (JETTY.w / 2 - 0.05)], color: PAL.cream, col: 'none' });
      if (i < 5) g.tube([[x, 0.8, s * (JETTY.w / 2 - 0.05)], [x + (len - 0.6) / 10, 0.55, s * (JETTY.w / 2 - 0.05)], [x + (len - 0.6) / 5, 0.8, s * (JETTY.w / 2 - 0.05)]], 0.025, 4, { color: 0xd9c8a2, col: 'none' });
    }
    for (const [px, pz] of [[len / 2 + 0.2, -2.9], [len / 2 + 0.2, 2.9], [len / 2 + 4.3, -2.9], [len / 2 + 4.3, 2.9], [len / 2 + 4.3, 0]] as const) g.cyl(0.13, 0.15, 5.6, 6, { at: [px, -1.9, pz], color: WOOD_D, layer: T.PLANKS, col: 'none' });
    g.push().translate(len / 2 + 4.0, 0, -2.5); lampPost(g, 2.6, PAL.amber); g.pop();
    g.push().translate(len / 2 + 1.2, 0, 2.3).rotateY(0.3); g.box(0.7, 0.5, 0.5, { at: [0, 0.25, 0], color: PAL.crate, layer: T.CRATE, uv: 'fit', col: 'none' }); g.cyl(0.22, 0.26, 0.4, 8, { at: [0.8, 0.2, 0.1], color: PAL.slate, layer: T.METAL, col: 'none' }); g.pop();
    g.push().translate(len / 2 + 3.9, 0, 1.4).rotateY(-Math.PI / 2); bench(g, 1.8); g.pop();
    // invisible rails: nobody falls into the deep end
    for (const s of [-1, 1]) g.colBox(len + 0.4, 9, 0.2, { at: [-0.2, 0.2, s * (JETTY.w / 2 + 0.1)] });
    for (const s of [-1, 1]) { g.colBox(0.2, 9, 1.9, { at: [len / 2, 0.2, s * 2.15] }); g.colBox(4.7, 9, 0.2, { at: [len / 2 + 2.3, 0.2, s * 3.1] }); }
    g.colBox(0.2, 9, 6.4, { at: [len / 2 + 4.6, 0.2, 0] });
    // moored boat
    g.push().translate(len / 2 + 1.6, L.level - deckY - 0.12, -4.0).rotateY(0.15); rowboat(g, PAL.orangeDeep); g.pop();
    const pileX = len / 2 + .2, rope = 0xb4a17e;
    for (const y of [.38,.42]) g.torus(.14,.018,5,14,{at:[pileX,y,-2.9],rot:[Math.PI/2,0,0],color:rope,col:'none'});
    const eyeY = L.level - deckY - .12 + .5;
    g.tube([[pileX,.38,-3.04],[pileX+.05,eyeY+.08,-3.38],
      [len/2+1.6-1.55*Math.cos(.15),eyeY,-4+1.55*Math.sin(.15)]],.019,6,{color:rope,col:'none'});
  });
  const [tx, tz] = jettyPoint(JETTY.r1 - 3.2);
  c.anchor('vista_lake', tx, deckY + 0.02, tz, yaw);
  const [gx, gz] = jettyPoint(JETTY.r1 - 1.2, -2.2);
  c.anchor('cog_jetty', gx, deckY + 1.1, gz);
  c.info.anchors.jetty_end = { x: jettyPoint(JETTY.r1 - 2)[0], y: deckY, z: jettyPoint(JETTY.r1 - 2)[1], yaw };
  c.reserve(sx, sz, 5);

  // ---- wading limit: an invisible ring where the bed drops past waist depth (gap under the jetty)
  const N = 52;
  for (let i = 0; i < N; i++) {
    const a = (i / N) * TAU;
    let da = a - ((JETTY.a + TAU) % TAU); da = Math.atan2(Math.sin(da), Math.cos(da));
    if (Math.abs(da) < 0.05) continue;
    const rr = shore(a, -1.15);
    const x = L.x + Math.cos(a) * rr, z = L.z + Math.sin(a) * rr;
    c.putY(x, L.level, z, -a, (g) => g.colBox(0.4, 7, (TAU * rr) / N + 1.2, { at: [0, 0.5, 0] }));
  }

  // ---- reeds, lily pads, shore dressing
  for (let i = 0; i < 32; i++) {
    const a = r.range(0, TAU);
    const rr = shore(a, -0.25);
    const x = L.x + Math.cos(a) * (rr + r.range(-0.4, 1.2)), z = L.z + Math.sin(a) * (rr + r.range(-0.4, 1.2));
    if (Math.hypot(x - sx, z - sz) < 4) continue;
    c.putY(x, Math.max(c.h(x, z), L.level - 0.35), z, r.range(0, TAU), (g) => reeds(g, r, c.game.terrain), true);
  }
  for (let i = 0; i < 44; i++) {
    const a = r.range(0, TAU), rr = shore(a, -0.3) - r.range(0.6, 11), x = L.x + Math.cos(a) * rr, z = L.z + Math.sin(a) * rr;
    if (c.h(x, z) > L.level - 0.3) continue;
    c.putY(x, L.level + 0.025, z, r.range(0, TAU), (g) => {
      const n = r.int(2, 4);
      for (let k = 0; k < n; k++) {
        const px = r.range(-.8,.8), pz = r.range(-.8,.8), radius = r.range(.16,.29);
        const leaf = r.pick([0x6d8254,0x798c5b,0x607752]);
        const flower = r.chance(.35) ? r.pick([0xddbbc3,0xf0e8d8,0xe7d0b8]) : 0;
        waterLily(g, px, pz, radius, leaf, flower);
      }
    });
  }
  // beached boat + nets on the north shore
  { const a = -1.5, rr = shore(a, 0.35) + 0.8, x = L.x + Math.cos(a) * rr, z = L.z + Math.sin(a) * rr;
    const yaw = a + 0.4, cy = Math.cos(yaw), sy = Math.sin(yaw), h0 = c.h(x, z);
    // ground under a point of the set piece, in its own frame: the shore falls away under the drying frame
    const gy = (lx: number, lz: number) => c.h(x + lx * cy + lz * sy, z - lx * sy + lz * cy) - h0;
    c.put(x, z, yaw, (g) => {
      g.push().rotateZ(0.2).rotateX(0.1); rowboat(g, PAL.teal); g.pop(); g.colBox(3, 0.8, 1.2, { at: [0, 0.4, 0] });
      dryingNet(g, gy, -2.7, -0.3, 1.25);
    });
    c.nook(0, x, z, a + 0.4, 0.5, -2.2); c.reserve(x, z, 4); }
  // the X on the west shore: crossed planks, a shovel, a suspicious mound
  { const a = Math.PI + 0.25, rr = shore(a, 0.6) + 1.2, x = L.x + Math.cos(a) * rr, z = L.z + Math.sin(a) * rr;
    c.paint(x, z, 2.6, { grass: 0, color: 0xc9ae7e, k: 0.8, dirt: 1 });
    c.put(x, z, 0.3, (g) => {
      g.ico(1.0, 1, { at: [0, -0.25, 0], scale: [1.2, 0.5, 1], lump: 0.2, seed: 2, color: 0xb89a66, layer: T.DIRT, uvScale: 0.6, flat: true, col: 'none' });
      for (const s of [-1, 1]) g.box(1.7, 0.05, 0.2, { at: [0, 0.26, 0], rot: [0, s * 0.78, 0], color: PAL.red, layer: T.PLANKS, col: 'none' });
      g.box(0.06, 1.3, 0.06, { at: [1.3, 0.6, 0.5], rot: [0.2, 0, -0.25], color: WOOD, col: 'none' }); g.box(0.26, 0.34, 0.04, { at: [1.16, 0.05, 0.4], rot: [0.2, 0, -0.25], color: PAL.steel, layer: T.METAL, col: 'none' });
    });
    c.anchor('xmark', x, c.h(x, z), z); c.reserve(x, z, 3); }
}

/** Finger post with one board per destination; boards point down the right trail. */
function fingerPost(c: Ctx, fx: number, fz: number, arms: Array<[string, number, number, number?]>) {
  let best: [number, number] | null = null, bd = 1e9;
  for (let i = 0; i < 16; i++) for (const R of [3.4, 4.4, 5.6]) {
    const a = (i / 16) * TAU, x = fx + Math.cos(a) * R, z = fz + Math.sin(a) * R, d = roadDist(x, z);
    if (d < 1.1 || inTown(x, z, 1) || !c.free(x, z, 0.4)) continue;
    if (R + Math.abs(d - 1.6) < bd) { bd = R + Math.abs(d - 1.6); best = [x, z]; }
  }
  if (!best) return;
  const [x, z] = best;
  c.reserve(x, z, 1.5);
  c.paint(x, z, 1.6, { grass: 0.15 });
  c.put(x, z, 0, (g) => {
    g.cylUp(0.09, 0.12, 3.5, 6, { color: WOOD_D, layer: T.PLANKS, col: 'none', grad: 0.7 });
    g.cyl(0.3, 0.36, 0.3, 8, { at: [0, 0.15, 0], color: 0x9a968c, layer: T.COBBLE, col: 'none' });
    g.cone(0.16, 0.26, 6, { at: [0, 3.62, 0], color: PAL.orange, col: 'none' });
    arms.forEach(([text, tx, tz, col], i) => {
      const yaw = Math.atan2(-(tz - z), tx - x), y = 3.15 - i * 0.48, w = Math.max(1.3, text.length * 0.21 + 0.4);
      g.push().translate(0, y, 0).rotateY(yaw);
      g.box(w, 0.36, 0.07, { at: [w / 2 + 0.05, 0, 0], color: col ?? PAL.cream, layer: T.PLANKS, uvScale: 0.8, col: 'none' });
      g.prism(0.36, 0.3, 0.07, { at: [w + 0.2, 0, 0], rot: [0, 0, -Math.PI / 2], color: col ?? PAL.cream, layer: T.PLANKS, col: 'none' });
      // lettering on the side that faces the fork
      const s = Math.sin(yaw) * (fx - x) + Math.cos(yaw) * (fz - z) >= 0 ? 1 : -1;
      g.push().translate(w / 2 + 0.05, 0, s * 0.045).rotateY(s > 0 ? 0 : Math.PI); pixelText(g, text, 0.042, { color: PAL.slateDeep, depth: 0.01 }); g.pop();
      g.pop();
    });
    g.colCyl(0.2, 3, { at: [0, 1.5, 0] });
  });
}

function windmill(c: Ctx) {
  const p = c.spotRect(-150, 28, 5.5, 5.5, 0, 14, 1.6, false); if (!p) return;
  const { x, z } = p, r = new Rng(7002), yaw = face(x, z, -125, 0);
  c.paint(x, z, 8, { grass: 0.2, color: 0xb09672, k: 0.5, dirt: 0.6 });
  let base = 0;
  c.plinth(x, z, yaw, 8, 8, (g, y) => {
    base = y;
    g.cyl(2.5, 3.5, 12, 8, { at: [0, 6, 0], color: PAL.plaster, layer: T.PLASTER, uvScale: 0.3, col: true, grad: 0.7 });
    g.cyl(3.6, 3.8, 1.0, 8, { at: [0, 0.5, 0], color: 0x9a968c, layer: T.COBBLE, uvScale: 0.4, col: 'none' });
    g.cyl(2.9, 2.9, 0.3, 8, { at: [0, 4.4, 0], color: WOOD_D, layer: T.PLANKS, col: 'none' });
    for (let i = 0; i < 8; i++) { const a = (i / 8) * TAU; g.box(0.08, 0.9, 0.08, { at: [Math.cos(a) * 3.3, 5.0, Math.sin(a) * 3.3], color: WOOD_D, col: 'none' }); }
    g.torus(3.3, 0.05, 4, 8, { at: [0, 5.45, 0], rot: [Math.PI / 2, 0, 0], color: WOOD_D, col: 'none' });
    g.cyl(3.4, 3.4, 0.14, 8, { at: [0, 4.5, 0], color: WOOD, layer: T.PLANKS, uvScale: 0.5, col: 'none' });
    g.cone(3.0, 3.2, 8, { at: [0, 13.6, 0], color: PAL.orangeDeep, layer: T.ROOF, uvScale: 0.5, col: 'none' });
    g.cyl(0.3, 0.3, 1.6, 6, { at: [0, 12.2, 2.6], rot: [Math.PI / 2, 0, 0], color: WOOD_D, layer: T.PLANKS, col: 'none' });
    // door + windows
    g.box(1.2, 2.2, 0.2, { at: [0, 1.6, 3.28], rot: [-0.08, 0, 0], color: PAL.teal, layer: T.PLANKS, col: 'none' });
    g.box(1.5, 0.2, 0.3, { at: [0, 2.8, 3.2], color: WOOD_D, col: 'none' });
    for (const [wy, wa] of [[7.2, 0], [9.6, 0.9], [7.4, -1.6], [6.6, 2.6]] as const) { g.push().rotateY(wa).translate(0, wy, 2.92 - (wy - 6) * 0.07); g.box(0.7, 0.9, 0.16, { color: 0xffd98a, emit: 1.0, col: 'none' }); g.box(0.84, 0.1, 0.2, { at: [0, -0.5, 0.02], color: WOOD_D, col: 'none' }); g.pop(); }
    g.push().translate(0, 3.4, 3.2).rotateX(-0.08); pixelText(g, 'OLD MILL', 0.05, { color: PAL.amber, emit: 1.2 }); g.pop();
  }, { color: 0x9a968c, layer: T.COBBLE });
  c.info.windmill = { x: x + Math.sin(yaw) * 3.5, y: base + 12.2, z: z + Math.cos(yaw) * 3.5, yaw };
  c.info.lamps.push({ x, y: base + 15.4, z, color: PAL.amber });
  // yard: fence arc, hay, cart, sacks
  for (let i = 0; i < 9; i++) { const a = yaw + 1.2 + (i / 9) * 3.9, fx = x + Math.sin(a) * 9.5, fz = z + Math.cos(a) * 9.5; if (c.free(fx, fz, 0.5)) c.put(fx, fz, a + 0.35, (g) => fence(g, 3.2, { rails: 2 })); }
  for (let i = 0; i < 6; i++) { const a = yaw + 2.2 + i * 0.5, d = 6.2 + (i % 2) * 1.6; c.put(x + Math.sin(a) * d, z + Math.cos(a) * d, r.range(0, 3), (g) => { hayBale(g, {}); if (i % 3 === 0) hayBale(g, { y: 0.75, ry: 0.5 }); }); }
  c.put(x + Math.sin(yaw + 0.8) * 6.5, z + Math.cos(yaw + 0.8) * 6.5, yaw + 2, (g) => { cart(g, r, { load: 'hay' }); g.colBox(1.5, 1.2, 2.2, { at: [0, 0.6, 0] }); });
  c.put(x + Math.sin(yaw - 0.7) * 5.2, z + Math.cos(yaw - 0.7) * 5.2, yaw, (g) => { sack(g, 1, {}); sack(g, 1, { x: 0.7 }); sack(g, 0.9, { x: 0.35, y: 0.32 }); sack(g, 1, { x: -0.6, z: 0.4 }); });
  const vx = x + Math.sin(yaw - 0.25) * 6.4, vz = z + Math.cos(yaw - 0.25) * 6.4;
  c.anchor('vista_mill', vx, c.h(vx, vz) + 0.02, vz, yaw);
  c.nook(0, x, z, yaw + Math.PI, 0, 5.2);
  c.reserve(x, z, 11);
}

function waterTower(c: Ctx) {
  const p = c.spotRect(-104, -156, 4, 4, 0, 14, 1.6, false); if (!p) return;
  const { x, z } = p, yaw = face(x, z, -16, -105);
  let base = 0;
  c.plinth(x, z, yaw, 6.4, 6.4, (g, y) => {
    base = y;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      g.tube([[sx * 2.8, 0, sz * 2.8], [sx * 2.0, 11, sz * 2.0]], 0.14, 5, { curve: false, color: PAL.slateDark, layer: T.METAL, col: 'none' });
      g.box(0.8, 0.5, 0.8, { at: [sx * 2.8, 0.25, sz * 2.8], color: PAL.concrete, layer: T.CONCRETE, col: true });
    }
    for (const yy of [3.6, 7.4]) for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU, k = 2.8 - (yy / 11) * 0.8; g.box(k * 2, 0.1, 0.1, { at: [Math.cos(a) * k, yy, Math.sin(a) * k], rot: [0, -a + Math.PI / 2, 0], color: PAL.slateDark, col: 'none' }); }
    for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU; g.tube([[Math.cos(a) * 2.5 - Math.sin(a) * 2.5, 3.6, Math.sin(a) * 2.5 + Math.cos(a) * 2.5], [Math.cos(a) * 2.2 + Math.sin(a) * 2.2, 7.4, Math.sin(a) * 2.2 - Math.cos(a) * 2.2]], 0.04, 4, { curve: false, color: PAL.slate, col: 'none' }); }
    g.cyl(3.3, 3.3, 0.3, 12, { at: [0, 11.1, 0], color: PAL.slateDark, layer: T.METAL, col: 'none' });
    if (hasPiece('tank')) {
      // the authored vessel: banded enamel, its own cradle and outlet, a hatch on the crown
      piece(g, 'tank', { at: [0.72, 11.25, 0], scale: 3 });
      g.sphere(0.24, 6, 5, { at: [0, 19.9, 0], color: PAL.cyan, emit: 2.6, col: 'none' });
    } else {
      g.cyl(3.0, 3.0, 4.6, 12, { at: [0, 13.5, 0], color: PAL.orangeDeep, layer: T.PLANKS, uvScale: 0.35, col: 'none', grad: 0.75 });
      for (const yy of [12.0, 13.6, 15.2]) g.cyl(3.06, 3.06, 0.14, 12, { at: [0, yy, 0], color: PAL.slateDark, layer: T.METAL, col: 'none' });
      g.cone(3.4, 2.2, 12, { at: [0, 16.9, 0], color: PAL.slate, layer: T.ROOF, uvScale: 0.5, col: 'none' });
      g.sphere(0.24, 6, 5, { at: [0, 18.2, 0], color: PAL.cyan, emit: 2.6, col: 'none' });
    }
    g.cyl(0.16, 0.16, 11, 6, { at: [0, 5.6, 0], color: PAL.steel, layer: T.METAL, col: 'none' });
    g.box(0.5, 11, 0.06, { at: [2.5, 5.6, 2.5], rot: [0.07, 0.78, 0], color: PAL.steel, layer: T.GRATE, uvScale: 1.2, col: 'none' });
    g.push().translate(0, hasPiece('tank') ? 15.9 : 13.6, hasPiece('tank') ? 2.66 : 3.02); pixelText(g, 'CRATEFALL', 0.11, { color: PAL.cream, emit: 0.5 }); g.pop();
    g.push().translate(2.6, 0, 0.4); trough(g, 2.2); g.pop();
  });
  c.info.lamps.push({ x, y: base + 18.2, z, color: PAL.cyan });
  c.nook(0, x, z, yaw, 0, 0, { y: base + 0.05 });
  c.reserve(x, z, 6);
}

function picnic(c: Ctx, wx: number, wz: number, r: Rng) {
  const p = c.spot(wx, wz, 3.2, 10, 0.9); if (!p) return;
  const [x, z] = p, yaw = r.range(0, TAU);
  c.paint(x, z, 3.2, { grass: 0.12 });
  c.put(x, z, yaw, (g) => {
    g.box(2.4, 0.03, 1.8, { at: [0, 0.03, 0], rot: [0, 0.2, 0], color: r.pick([PAL.red, PAL.teal, PAL.orange]), layer: T.CANVAS, uvScale: 1.6, col: 'none' });
    g.box(0.5, 0.3, 0.36, { at: [0.5, 0.2, 0.2], rot: [0, 0.5, 0], color: 0xb98a55, layer: T.PLANKS, col: 'none' });
    g.torus(0.2, 0.025, 4, 8, { at: [0.5, 0.36, 0.2], rot: [0, 0.5, 0], arc: Math.PI, color: 0x8a623a, col: 'none' });
    g.cyl(0.12, 0.12, 0.03, 8, { at: [-0.4, 0.06, -0.3], color: PAL.cream, col: 'none' }); g.cyl(0.12, 0.12, 0.03, 8, { at: [-0.1, 0.06, 0.45], color: PAL.cream, col: 'none' });
    g.sphere(0.1, 6, 5, { at: [-0.5, 0.14, 0.3], color: PAL.red, col: 'none' }); g.cyl(0.06, 0.08, 0.3, 6, { at: [0.0, 0.18, -0.4], color: PAL.teal, col: 'none' });
    g.push().translate(0, 0, -2.0); bench(g, 2); g.pop();
    for (const [sx2, sz2] of [[-2.0, 0.6], [1.9, 1.0]] as const) g.cyl(0.3, 0.36, 0.42, 8, { at: [sx2, 0.21, sz2], color: 0x8a623a, layer: T.BARK, col: 'none' });
  });
  for (let i = 0; i < 5; i++) { const a = r.range(0, TAU), d = r.range(2.8, 4.6); c.put(x + Math.cos(a) * d, z + Math.sin(a) * d, 0, (g) => blooms(g, r, r.pick([0xf3ead4, 0xe9c477, 0xd9b4bd]), c.game.terrain), 0, true); }
  c.nook(0, x, z, yaw, 2.2, -0.8);
}

function fences(c: Ctx) {
  const r = new Rng(7003);
  let segs = 0;
  ROADS.forEach((rd, ri) => {
    if (rd.kind === 'track') return;
    const S = ROAD_SAMPLES[ri], off = rd.w + 1.5;
    for (const side of [-1, 1]) {
      let on = r.int(2, 6);
      for (let j = 0; j + 4 < S.length; j += 4) {
        if (--on <= 0) { if (on < -r.int(2, 7)) on = r.int(4, 9); continue; }
        const [ax, az] = S[j], [bx, bz] = S[j + 4], L = Math.hypot(bx - ax, bz - az); if (L < 2 || L > 4) continue;
        const dx = (bx - ax) / L, dz = (bz - az) / L, x = ax - dz * off * side, z = az + dx * off * side, ex = x + dx * L, ez = z + dz * L;
        if (crossesCarterBay((x + ex) / 2, (z + ez) / 2)) continue;
        if (x > 2 || ex > 2 || !c.free(x, z, 0.3) || !c.free(ex, ez, 0.3)) continue;
        if (Math.abs(c.h(ex, ez) - c.h(x, z)) > 0.5) continue;
        const tilt = Math.atan2(c.h(ex, ez) - c.h(x, z), L);
        c.put(x, z, Math.atan2(-dz, dx), (g) => { g.push().rotateZ(tilt); fence(g, L, { rails: 2, color: rd.kind === 'road' ? 0xb98a55 : WOOD }); g.pop(); });
        segs++;
      }
    }
  });
  return segs;
}

/** The meadow and picnic yards share the field species. Their original
 * per-plant draws also determine the position of subsequent dressing. */
function blooms(g: Geo, r: Rng, color: number, terrain: Terrain, scabious = false) {
  const n = r.int(6, 11);
  for (let i = 0; i < n; i++) {
    const size = r.range(.90,1.06), x = r.range(-1,1), h = r.range(.30,.60), z = r.range(-1,1);
    const yaw = r.range(0,TAU) + r.range(-.4,.4);
    wildflower(g, scabious ? 'scabious' : 'daisy', x, z, h*size, yaw, color, terrain);
  }
}

export function buildWest(c: Ctx) {
  const r = new Rng(7004);
  lake(c);
  windmill(c);
  waterTower(c);
  const N = (k: string) => PADS[k].name.toUpperCase().split(' ')[0];
  fingerPost(c, -22, -72, [[N('range'), -69, -90], ['NORTH RD', -16, -105], ['TOWN', -22, -42, PAL.orangeLight]]);
  fingerPost(c, -69, -90, [[N('physics'), -118, -100], ['TOWN', -22, -72, PAL.orangeLight]]);
  fingerPost(c, -16, -105, [[N('grapple'), -30, -140], ['TOWN', -22, -72, PAL.orangeLight]]);
  fingerPost(c, -125, 0, [[N('climb'), -150, -30], ['MILL', -150, 28], ['TOWN', -104, 0, PAL.orangeLight]]);
  fingerPost(c, -22, 72, [[N('movers'), -40, 78], ['SOUTH RD', -16, 110], ['TOWN', -22, 42, PAL.orangeLight]]);
  fingerPost(c, -16, 110, [[N('hover'), -30, 140], ['TOWN', -22, 72, PAL.orangeLight]]);
  fingerPost(c, -83, 58, [['LAKE', -100, 70], ['RIDING', -118, 86], [N('paddock'), -83, 52]]);
  fingerPost(c, -145, -128, [['ROCK', -160, -150], [N('physics'), -145, -110]]);
  fingerPost(c, -118, 86, [['JETTY', -134, 126], ['RIDING', -140, 78]]);
  const fenceSegs = fences(c);
  // a well at the west crossroads, a roadside cart, a scarecrow field
  { const p = c.spot(-131, 8, 2.4, 8, 0.8); if (p) { c.paint(p[0], p[1], 3, { grass: 0.1, color: 0xb09672, k: 0.5 }); c.put(p[0], p[1], 0.4, (g) => { well(g); g.push().translate(2.4, 0, 0.6).rotateY(0.5); trough(g, 2); g.pop(); }); c.nook(0, p[0], p[1], 0.4, -2.2, 1.0); } }
  { const p = c.spot(-190, 14, 3, 8, 0.8); if (p) { c.put(p[0], p[1], 1.9, (g) => { cart(g, r, { load: 'crates' }); g.colBox(1.5, 1.2, 2.2, { at: [0, 0.6, 0] }); g.push().translate(2, 0, 0.5); hayBale(g, {}); g.pop(); }); c.nook(0, p[0], p[1], 1.9, -2, 0.4); } }
  for (const [wx, wz] of [[-60, 28 + 100], [-205, 40], [-40, -200], [-125, -40]] as const) { const p = c.spot(wx, wz, 5, 12, 1.0); if (!p) continue; for (let i = 0; i < 5; i++) c.put(p[0] - 4 + i * 2, p[1] + (i % 2) * 1.4, r.range(0, 3), (g) => hayBale(g, { ry: r.range(-0.3, 0.3) })); c.put(p[0], p[1] - 2.6, r.range(0, TAU), (g) => scareDummy(g, r)); c.nook(0, p[0], p[1], 0, 0, 3.2); }
  for (const [wx, wz] of [[-128, 122], [-208, -20], [-36, -156], [-112, 30], [-30, 130], [-232, 60]] as const) picnic(c, wx, wz, r);
  // surveyor's marker by the Rock trail
  { const p = c.spot(-178, -150, 2, 8, 1.2); if (p) { c.put(p[0], p[1], 2.2, (g) => tripod(g, PAL.amber)); c.nook(0, p[0], p[1], 2.2, 1.6, 0.6); } }
  // wildflower drifts and bush clumps
  let patches = 0;
  for (let i = 0; i < 900 && patches < 32; i++) {
    const x = r.range(-244, 0), z = r.range(-244, 244);
    if (!c.free(x, z, 3) || c.game.terrain.slope(x, z) > 0.08 || c.game.terrain.grassAt(x, z) < 0.4) continue;
    const col = r.pick([0xf3ead4, 0xeac56c, 0xd9b4bd, 0xbeadc8]), blue = r.chance(0.3);
    for (let k = 0; k < 3; k++) { const a = r.range(0, TAU), d = r.range(0, 3.2), px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d; c.put(px, pz, r.range(0, TAU), (g) => blooms(g, r, blue ? 0xaa9abb : col, c.game.terrain, blue), 0, true); }
    if (r.chance(0.3)) c.put(x + 2.6, z - 1.2, 0, (g) => bush(g, r, r.range(0.7, 1.1), r.pick([PAL.leafGold, PAL.leafTeal, PAL.leafOrange])), 0, true);
    patches++;
  }
  buildClimbCartway(c);
  return { fenceSegs, patches };
}
