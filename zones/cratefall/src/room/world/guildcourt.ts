import type { Geo } from '../gfx/geo.ts';
import { T } from '../gfx/textures.ts';
import type { Chunks } from './chunks.ts';
import { forgeGallery } from './forge-gallery.ts';
import { anvil, barrel, cloth, gableRoof, hipRoof, slab } from './props.ts';

const OAK = 0x51483b, IRON = 0x494943, STONE = 0xb8ae99, SLATE = 0x62686a;
type Point = [number, number, number];

function beam(g: Geo, a: Point, b: Point, width: number, depth = width, color = OAK) {
  g.beam(a, b, width, depth, { color, layer: T.TIMBER, uvScale: 0.65, col: 'none' });
}

/** A roadside smithy lean-to. The aisle through the adjacent weapon shop stays open. */
function smithy(g: Geo, flags: Geo) {
  const x=-39.9,z=-12.6;
  g.push().translate(x,0,z);
  flags.push().translate(x,0,z);
  // A masonry footing spreads each post load. Iron bands clamp the scarf joints.
  for (const xx of [-2.3,2.3]) for (const zz of [-4.15,0,4.15]) {
    g.box(0.88,0.43,0.88,{at:[xx,0.215,zz],color:STONE,layer:T.BRICK,uvScale:0.7,col:'none'});
    g.box(0.46,3.85,0.46,{at:[xx,2.20,zz],color:OAK,layer:T.TIMBER,uvScale:0.85,col:true});
    for (const h of [0.63,3.65]) g.box(0.50,0.12,0.50,{at:[xx,h,zz],color:IRON,layer:T.METAL,col:'none'});
    for (const side of [-1,1]) {
      if (zz*side>1) continue;
      const curve=new Array<Point>();
      for(let j=0;j<=7;j++){
        const theta=j/7*Math.PI/2;
        curve.push([xx,2.65+1.33*Math.sin(theta),zz+side*(1.52-1.52*Math.cos(theta))]);
      }
      for(let j=1;j<curve.length;j++)beam(g,curve[j-1],curve[j],0.24,0.29);
    }
  }
  for(const xx of [-2.3,2.3]) beam(g,[xx,4.1,-4.75],[xx,4.1,4.75],0.4,0.42);
  for(const zz of [-4.15,0,4.15]){
    beam(g,[-2.8,4.11,zz],[2.8,4.11,zz],0.32,0.34);
    beam(g,[-2.75,4.14,zz],[0,6.63,zz],0.31);
    beam(g,[0,6.63,zz],[2.75,4.14,zz],0.31);
    beam(g,[0,4.25,zz],[0,6.57,zz],0.24);
    for(const side of [-1,1])beam(g,[0,4.25,zz],[side*1.15,5.50,zz],0.17);
  }
  g.push().translate(0,4.17,0);
  gableRoof(g,5.65,9.25,2.55,{color:SLATE,trim:OAK,ov:0.34,ovG:0.26,tiles:true,thick:0.13});
  g.pop();
  for (const zz of [-2.1,2.1]){
    beam(g,[2.3,4.25,zz],[3.48,4.25,zz],0.10);
    flags.push().translate(3.28,4.19,zz).rotateY(Math.PI/2);
    cloth(flags,1.85,0.65,0x86513d,'banner',0.16,0xc4af83);
    flags.pop();
  }
  g.push().translate(0.8,0,-2.0);anvil(g);g.pop();
  barrel(g,0.92,{x:-1.55,z:2.85});
  barrel(g,0.76,{x:-1.3,z:1.96});
  flags.pop();g.pop();
}

function masonryArc(g:Geo,r:number,w:number,spring:number,depth:number) {
  for(let i=0;i<17;i++){
    const a=Math.PI*(i+0.012)/17,b=Math.PI*(i+0.988)/17;
    const point=(t:number,radius:number):Point=>[radius*Math.cos(t),spring+radius*Math.sin(t),depth/2];
    slab(g,[point(a,r),point(a,r+w),point(b,r+w),point(b,r)],[0,0,-depth],
      {color:i%4===0?0xcbc1aa:STONE,layer:T.BRICK,uvScale:0.34},{color:0x948e81,layer:T.BRICK});
  }
}

/** The old upper aqueduct crosses a high ridge. Repeating real arches give the hills a human scale. */
export function aqueduct(g:Geo) {
  const span=13.4,r=5.25,spring=10.8,depth=3.3;
  for(let i=0;i<12;i++){
    g.push().translate((i-5.5)*span,0,0);
    g.box(span-2*r,spring+65,depth,{at:[-span/2, (spring-65)/2,0],color:STONE,layer:T.BRICK,uvScale:0.17,col:'none'});
    masonryArc(g,r,1.28,spring,depth);
    g.box(span,1.2,depth+0.6,{at:[0,spring+r+1.55,0],color:0xb6afa1,layer:T.BRICK,uvScale:0.24,col:'none'});
    for(const s of [-1,1]) g.box(span,1.0,0.43,{at:[0,spring+r+2.45,s*(depth/2+0.05)],color:0xaaa190,layer:T.BRICK,uvScale:0.24,col:'none'});
    g.pop();
  }
}

const ROPE = 0xcdb88a, CAST = 0x565d5c, LIME = 0xc6bca4, BRONZE = 0xb39a5c;
// Weathered green-grey paint on the wrought iron; pale seasoned oak for the mast.
const JIB = 0x86958c, MAST = 0x9a8259;

function rod(g: Geo, a: Point, b: Point, r: number, color = JIB, layer: number = T.METAL) {
  g.tube([a, b], r, 6, { curve: false, div: 1, color, layer, uvScale: 0.8, col: 'none' });
}
/** A disc or shaft whose axle runs across the derrick (local z). */
function wheel(g: Geo, x: number, y: number, z: number, r: number, w: number, color: number, layer: number = T.METAL, seg = 16) {
  g.cyl(r, r, w, seg, { at: [x, y, z], rot: [Math.PI / 2, 0, 0], color, layer, uvScale: 0.7, col: 'none' });
}

/**
 * The gate's cargo derrick, on the verge south of the freight apron. Local +x is the jib's reach and
 * heights are world heights: the verge climbs from 0.02 m at the wall side of the footing to 0.65 m
 * at its east side, so the footing course starts below the lowest ground and stands proud all round.
 */
function cargoDerrick(g: Geo) {
  // ---- load-bearing masonry: a spread footing, a battered drum, buttresses under the curb
  g.cylUp(2.45, 2.56, 1.9, 16, { at: [0, -0.6, 0], color: 0x9c9483, layer: T.BRICK, uvScale: 0.4, grad: 0.8, col: 'none' });
  g.cylUp(2.13, 2.45, 0.22, 16, { at: [0, 1.3, 0], color: LIME, layer: T.PAVER, uvScale: 0.5, col: 'none' });
  g.cylUp(1.93, 2.13, 2.5, 16, { at: [0, 1.52, 0], color: STONE, layer: T.BRICK, uvScale: 0.42, col: 'none' });
  for (let j = 0; j < 8; j++) {
    g.push().rotateY(j * Math.PI / 4 + Math.PI / 8);
    g.box(0.66, 2.3, 0.46, { at: [0, 2.45, 2.07], rot: [0.075, 0, 0], color: j % 2 ? 0xbfb59e : 0xb2a892, layer: T.PAVER, uvScale: 0.6, col: 'none' });
    g.box(0.66, 0.34, 0.3, { at: [0, 3.72, 1.96], rot: [0.5, 0, 0], color: LIME, layer: T.PAVER, uvScale: 0.6, col: 'none' });
    g.pop();
  }
  g.cylUp(2.15, 2.05, 0.3, 16, { at: [0, 4.02, 0], color: LIME, layer: T.PAVER, uvScale: 0.5, col: 'none' });
  g.cylUp(1.98, 2.0, 0.1, 16, { at: [0, 2.72, 0], color: JIB, layer: T.METAL, uvScale: 0.6, col: 'none' });
  g.colCyl(2.35, 5.4, { at: [0, 1.9, 0] });
  // the slewing curb, its pintle and the rollers the carriage turns on
  g.torus(1.55, 0.07, 6, 28, { at: [0, 4.36, 0], rot: [Math.PI / 2, 0, 0], color: JIB, layer: T.METAL, col: 'none' });
  g.cylUp(0.4, 0.5, 0.34, 12, { at: [0, 4.32, 0], color: CAST, layer: T.METAL, col: 'none' });
  for (let j = 0; j < 6; j++) {
    const a = j * Math.PI / 3 + 0.4;
    g.cyl(0.11, 0.11, 0.16, 10, { at: [1.55 * Math.cos(a), 4.52, 1.55 * Math.sin(a)], rot: [Math.PI / 2, -a, 0], color: BRONZE, layer: T.BRASS, col: 'none' });
  }

  // ---- the carriage: two iron girders, cross beams, a chequer deck and the kentledge at the tail
  const DECK = 4.92;
  for (const s of [-1, 1]) g.box(4.4, 0.3, 0.2, { at: [-0.8, 4.73, s * 0.96], color: JIB, layer: T.METAL, uvScale: 0.7, col: 'none' });
  for (const x of [-2.88, -1.75, -0.55, 0.6, 1.3]) g.box(0.22, 0.26, 2.1, { at: [x, 4.71, 0], color: CAST, layer: T.METAL, uvScale: 0.7, col: 'none' });
  g.box(4.3, 0.06, 2.0, { at: [-0.8, DECK - 0.03, 0], color: 0x565752, layer: T.PLATE, uvScale: 0.8, col: 'none' });
  for (let k = 0; k < 4; k++) g.box(0.86 - k * 0.03, 0.2, 1.72 - k * 0.05, { at: [-2.42, DECK + 0.1 + k * 0.215, 0], color: k % 2 ? 0x4a5050 : CAST, layer: T.METAL, uvScale: 0.9, col: 'none' });
  for (const s of [-1, 1]) rod(g, [-2.42, DECK, s * 0.5], [-2.42, DECK + 1.0, s * 0.5], 0.03);

  // ---- the king post: an iron-banded oak mast in a cast shoe, stayed back to the tail
  const MX = -0.55, TOP = 13.6;
  g.box(0.74, 0.52, 0.74, { at: [MX, DECK + 0.26, 0], color: CAST, layer: T.METAL, uvScale: 0.8, col: 'none' });
  g.box(0.48, TOP - DECK, 0.48, { at: [MX, (TOP + DECK) / 2, 0], color: MAST, layer: T.TIMBER, uvScale: 0.75, col: 'none' });
  for (const y of [6.9, 8.9, 10.9, 12.75]) g.box(0.53, 0.13, 0.53, { at: [MX, y, 0], color: JIB, layer: T.METAL, col: 'none' });
  g.box(0.6, 0.3, 0.6, { at: [MX, TOP - 0.25, 0], color: CAST, layer: T.METAL, col: 'none' });
  for (const s of [-1, 1]) {
    rod(g, [MX - 0.2, 12.75, s * 0.22], [-2.86, DECK, s * 0.92], 0.035);
    beam(g, [-2.05, DECK, s * 0.84], [MX - 0.12, 9.0, s * 0.3], 0.2, 0.22, MAST);
    beam(g, [MX, DECK, s * 0.92], [MX, DECK + 2.1, s * 0.27], 0.17, 0.19, MAST);
    rod(g, [-1.42, 6.87, s * 0.63], [MX, 8.9, s * 0.27], 0.028);
  }
  rod(g, [-1.42, 6.87, -0.63], [-1.42, 6.87, 0.63], 0.03);

  // ---- the jib: twin fish-bellied iron ribs on a trunnion, sweeping up and out over the apron
  const PY = DECK + 0.78, RX = 8.0, RY = 7.4, N = 14;
  const low: Array<[number, number]> = [], high: Array<[number, number]> = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N, th = t * 1.35;
    const x = 0.8 + RX * (1 - Math.cos(th)), y = PY + RY * Math.sin(th);
    const tx = RX * Math.sin(th), ty = RY * Math.cos(th), tl = Math.hypot(tx, ty);
    const depth = 0.12 + 1.2 * Math.sin(Math.PI * Math.pow(t, 0.7)) * (1 - 0.25 * t);
    low.push([x, y]); high.push([x - ty / tl * depth, y + tx / tl * depth]);
  }
  const half = (i: number) => 0.4 - 0.22 * i / N;
  for (const s of [-1, 1]) {
    const at = (c: Array<[number, number]>, i: number): Point => [c[i][0], c[i][1], s * half(i)];
    g.tube(low.map((_, i) => at(low, i)), 0.075, 6, { color: JIB, layer: T.METAL, uvScale: 0.8, col: 'none' });
    g.tube(high.map((_, i) => at(high, i)), 0.065, 6, { color: JIB, layer: T.METAL, uvScale: 0.8, col: 'none' });
    for (let i = 1; i < N; i++) rod(g, at(low, i), at(high, i), 0.034);
    for (let i = 0; i < N; i++) {
      if (i % 2) rod(g, at(high, i), at(low, i + 1), 0.03); else rod(g, at(low, i), at(high, i + 1), 0.03);
    }
    for (let i = 1; i < N; i++) for (const c of [low, high]) g.sphere(0.085, 6, 4, { at: at(c, i), color: CAST, layer: T.METAL, col: 'none' });
    // the trunnion cheek: an A of flat bar under a bearing block
    rod(g, [0.1, DECK, s * 0.72], [0.8, PY, s * 0.72], 0.07, CAST);
    rod(g, [1.38, DECK, s * 0.72], [0.8, PY, s * 0.72], 0.07, CAST);
    rod(g, [0.42, DECK + 0.36, s * 0.72], [1.1, DECK + 0.36, s * 0.72], 0.04, CAST);
    g.box(0.4, 0.3, 0.17, { at: [0.8, PY, s * 0.72], color: CAST, layer: T.METAL, col: 'none' });
    wheel(g, 0.8, PY, s * 0.4, 0.2, 0.11, CAST);
    // topping ties hold the jib off the masthead
    rod(g, [MX + 0.22, 12.75, s * 0.2], [high[N][0], high[N][1], s * half(N)], 0.032);
    rod(g, [MX + 0.22, 12.75, s * 0.2], [high[9][0], high[9][1], s * half(9)], 0.028);
  }
  for (let i = 0; i <= N; i++) {
    const z = half(i);
    if (i) rod(g, [low[i][0], low[i][1], -z], [low[i][0], low[i][1], z], 0.03);
    rod(g, [high[i][0], high[i][1], -z], [high[i][0], high[i][1], z], 0.03);
    if (i < N) { const s = i % 2 ? 1 : -1; rod(g, [high[i][0], high[i][1], s * z], [high[i + 1][0], high[i + 1][1], -s * half(i + 1)], 0.024); }
  }
  wheel(g, 0.8, PY, 0, 0.095, 1.72, BRONZE, T.BRASS, 10);

  // ---- sheaves at the masthead and the jib head
  const MS: [number, number] = [MX, TOP + 0.3], JS: [number, number] = [high[N][0] + 0.2, high[N][1] + 0.4];
  for (const s of [-1, 1]) {
    g.box(0.46, 0.8, 0.035, { at: [MS[0], MS[1] - 0.12, s * 0.085], color: CAST, layer: T.METAL, col: 'none' });
    g.box(0.34, 0.86, 0.035, { at: [JS[0] - 0.06, JS[1] - 0.16, s * 0.085], rot: [0, 0, 0.3], color: CAST, layer: T.METAL, col: 'none' });
  }
  wheel(g, MS[0], MS[1], 0, 0.3, 0.1, BRONZE, T.BRASS);
  wheel(g, JS[0], JS[1], 0, 0.32, 0.1, BRONZE, T.BRASS);
  wheel(g, MS[0], MS[1], 0, 0.05, 0.3, JIB, T.METAL, 8);
  wheel(g, JS[0], JS[1], 0, 0.05, 0.3, JIB, T.METAL, 8);

  // ---- the winch: a lagged drum between cast cheeks, spur gear, pinion shaft and cranks
  const WX = -1.55, WY = DECK + 0.62;
  for (const s of [-1, 1]) {
    g.box(0.84, 0.5, 0.07, { at: [WX, DECK + 0.25, s * 0.6], color: CAST, layer: T.METAL, col: 'none' });
    g.box(0.5, 0.5, 0.07, { at: [WX, DECK + 0.72, s * 0.6], color: CAST, layer: T.METAL, col: 'none' });
    wheel(g, WX, WY, s * 0.5, 0.4, 0.05, JIB);
    rod(g, [WX + 0.62, DECK + 0.36, s * 0.86], [WX + 0.62, DECK + 0.7, s * 0.86], 0.03);
    rod(g, [WX + 0.62, DECK + 0.7, s * 0.86], [WX + 0.62, DECK + 0.7, s * 1.14], 0.036, MAST, T.TIMBER);
  }
  wheel(g, WX, WY, 0, 0.26, 0.98, MAST, T.TIMBER, 14);
  wheel(g, WX, WY, 0.68, 0.44, 0.07, JIB, T.METAL, 22);
  wheel(g, WX, WY, 0.68, 0.33, 0.09, CAST, T.METAL, 22);
  wheel(g, WX + 0.62, DECK + 0.36, 0.68, 0.16, 0.09, BRONZE, T.BRASS, 10);
  wheel(g, WX + 0.62, DECK + 0.36, 0, 0.04, 1.76, JIB, T.METAL, 8);
  for (let k = 0; k < 9; k++) g.torus(0.285, 0.03, 6, 16, { at: [WX, WY, -0.36 + k * 0.058], color: ROPE, layer: T.CANVAS, col: 'none' });

  // ---- one hoist rope: off the drum, over both sheaves, down to the block
  const rope = (pts: Point[]) => g.tube(pts, 0.03, 6, { color: ROPE, layer: T.CANVAS, uvScale: 1.4, col: 'none' });
  const arc = (c: [number, number], r: number, a0: number, a1: number): Point[] =>
    [0, 1, 2, 3, 4, 5].map((k) => { const a = a0 + (a1 - a0) * k / 5; return [c[0] + r * Math.cos(a), c[1] + r * Math.sin(a), 0] as Point; });
  const over = arc(MS, 0.33, Math.PI, 1.42), head = arc(JS, 0.35, 1.5, 0);
  const BY = 5.55, LX = head[5][0];
  rope([[WX - 0.31, WY + 0.02, 0.1], [WX - 0.3, WY + 0.5, 0.06], over[0]]);
  rope(over); rope([over[5], head[0]]); rope(head);
  rope([head[5], [LX, BY + 0.34, 0]]);
  // the block and its hook
  for (const s of [-1, 1]) g.box(0.26, 0.5, 0.03, { at: [LX, BY + 0.14, s * 0.075], color: CAST, layer: T.METAL, col: 'none' });
  wheel(g, LX, BY + 0.18, 0, 0.16, 0.09, BRONZE, T.BRASS, 12);
  rod(g, [LX, BY - 0.08, 0], [LX, BY - 0.3, 0], 0.04, CAST);
  g.torus(0.13, 0.04, 6, 14, { at: [LX, BY - 0.42, 0], rot: [0, Math.PI / 2, 2.2], arc: Math.PI * 1.45, color: CAST, layer: T.METAL, col: 'none' });

  // ---- the load: five squared oak baulks in two rope slings gathered on the hook
  const LY = 3.45, HY = BY - 0.5;
  const baulks: Array<[number, number, number, number, number]> = [
    [-0.37, 0, 4.5, 0.06, 0xa58a5c], [0, 0, 4.7, -0.1, 0xb0956a], [0.37, 0, 4.4, 0.12, 0x9c8257],
    [-0.19, 0.355, 4.6, -0.05, 0xb89d6e], [0.19, 0.355, 4.3, 0.1, 0xa88d60],
  ];
  for (const [z, y, len, dx, color] of baulks) {
    g.box(len, 0.34, 0.35, { at: [LX + dx, LY + y, z], color, layer: T.TIMBER, uvScale: 0.7, col: 'none' });
    for (const e of [-1, 1]) g.box(0.012, 0.3, 0.31, { at: [LX + dx + e * len / 2, LY + y, z], color: 0xd8c193, layer: T.PLANKS, uvScale: 1.5, col: 'none' });
  }
  for (const e of [-1, 1]) {
    const x = LX + e * 1.3, b = LY - 0.2, t = LY + 0.2;
    const loop: Point[] = [[LX, HY, 0], [x, t, -0.58], [x, b, -0.58], [x, b, 0.58], [x, t, 0.58], [LX, HY, 0]];
    for (let k = 1; k < loop.length; k++) rod(g, loop[k - 1], loop[k], 0.028, ROPE, T.CANVAS);
  }
  // two working lanterns: one bracketed off the mast toward the approach, one over the trunnion
  for (const [x, y, z, from] of [[MX, 7.3, 0.82, [MX, 7.86, 0.24]], [1.25, DECK + 1.5, -0.92, [1.25, DECK, -0.92]]] as Array<[number, number, number, Point]>) {
    rod(g, from, [x, y + 0.56, z], 0.03, CAST);
    rod(g, [x, y + 0.56, z], [x, y + 0.3, z], 0.018, CAST);
    g.cylUp(0.05, 0.17, 0.12, 6, { at: [x, y + 0.2, z], color: CAST, layer: T.METAL, col: 'none' });
    g.box(0.2, 0.3, 0.2, { at: [x, y + 0.05, z], color: 0xffce95, emit: 1.7, col: 'none' });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.box(0.025, 0.32, 0.025, { at: [x + sx * 0.105, y + 0.05, z + sz * 0.105], color: CAST, layer: T.METAL, col: 'none' });
    g.box(0.26, 0.05, 0.26, { at: [x, y - 0.12, z], color: CAST, layer: T.METAL, col: 'none' });
  }
  // a tag line steadies the swing from a ring bolt in the footing
  g.tube([[LX - 2.3, LY - 0.05, 0.37], [5.0, 2.55, 0.9], [3.2, 1.75, 1.2], [2.3, 1.62, 1.15]], 0.018, 5, { color: ROPE, layer: T.CANVAS, col: 'none' });
  g.torus(0.07, 0.02, 5, 10, { at: [2.33, 1.62, 1.15], rot: [0, 0.5, 0], color: JIB, layer: T.METAL, col: 'none' });
}

export function buildGuildCourt(chunks:Chunks) {
  const derrick=chunks.solid(15.6,15.6);
  derrick.at(15.6,0,15.6,1.671,()=>cargoDerrick(derrick));
  const south=chunks.solid(-48,11);
  south.at(-48,9.36,11.4,0,()=>{
    south.box(8.4,4.0,5.54,{at:[0,1.99,0],color:STONE,layer:T.BRICK,uvScale:0.42,col:'none'});
    south.push().translate(0,3.96,0);
    hipRoof(south,9.15,6.15,1.54,{color:SLATE,trim:OAK,ridge:2.5,ov:0.2});
    // An octagonal roof lantern draws smoke through the louvres above the works.
    for(const [y,h,bottom,top,color] of [[0.82,0.46,2.31,2.03,0x746958],
        [1.28,1.62,1.92,1.92,0x3f423d],[2.90,0.18,2.14,2.21,0x887c61],
        [3.08,0.62,2.23,1.97,0x61756e],[3.7,0.65,1.97,1.30,0x768780],
        [4.35,0.37,1.30,0.57,0x71817b],[4.72,0.23,0.57,0.23,0x937f5b]]) {
      south.cylUp(top,bottom,h,8,{at:[0,y,0],rot:[0,Math.PI/8,0],color,layer:T.METAL,uvScale:0.42,col:'none'});
    }
    for(let j=0;j<8;j++){
      const a=j*Math.PI/4;
      south.push().rotateY(a).translate(0,0,1.79);
      for(let k=0;k<5;k++)south.box(1.46,0.12,0.24,{at:[0,1.53+k*0.25,0.05],rot:[-0.27,0,0],color:OAK,layer:T.TIMBER,col:'none'});
      south.box(0.14,1.53,0.21,{at:[-0.74,2.06,0.05],color:STONE,layer:T.BRICK,col:'none'});
      south.pop();
    }
    south.cylUp(0.035,0.087,1.65,8,{at:[0,4.9,0],color:IRON,layer:T.METAL,col:'none'});
    south.sphere(0.19,10,6,{at:[0,5.14,0],color:0xae945d,layer:T.BRASS,col:'none'});
    south.pop();
  });
  forgeGallery(south);
  smithy(chunks.solid(-39.9,-12.6),chunks.leaf(-39.9,-12.6));
}
