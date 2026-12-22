/** A house has a closed or open front, a walkable roof and real joinery.
 * +Z faces the street. Roof dressing is independent of the map seed. */
import { KIND } from '../../util/meshBuilder.ts';
import type { MeshBuilder, Paint } from '../../util/meshBuilder.ts';
import { Rng } from '../../util/rng.ts';
import { detail } from '../artDistance.ts';
import type { Kit } from '../kit.ts';
import { P, PI, SIDES, V, beam, brass, boards, redwood, panel } from './craft.ts';
import { watchRoom } from './watchRoom.ts';
import { ashlar, foundation, limestone, wash } from './masonry.ts';

type Pair = [number, number];
export interface CottageOptions {
  w?: number;
  d?: number;
  floors?: number;
  roof?: Pair;
  plaster?: Pair;
  chimney?: boolean;
  sign?: number;
  porch?: boolean;
  thatch?: boolean;
  office?: boolean;
}
export interface WindowStyle { at: number; shutters: number; flowers: number }
interface Plan {
  w: number; d: number; floors: number; roof: Pair; plaster: Pair;
  door: number; dx: number; front: WindowStyle; sides: WindowStyle[]; upper: WindowStyle[];
  back?: WindowStyle; canopy?: number; sign?: number;
  chimney: number; thatch?: boolean; office?: boolean;
}

const pitch = 43 * PI / 180;
const glass: Paint = { color: [0xfb9f52, 0xffe5a1], kind: KIND.glow, emissive: 0.83 };

export function buildCottage(k: Kit, p: Plan): number {
  const { w, d, floors } = p;
  const rng = new Rng(p.roof[1] ^ p.door ^ Math.round(w * 21947 + d * 53));
  const upper = floors > 1;
  const top = upper ? 5.98 : 3.27;
  const ww = upper ? w + 0.56 : w, dd = upper ? d + 0.56 : d;
  const b = k.b;
  // The field falls away beneath the doors on the valley side.
  // Run the cellar courses and every porch leg down to buried footing.
  b.boxOn(w + .163, 2.372, d + .163, foundation, 0, -2.191, 0);
  b.push().translate(0,-1.491,0);
  ashlar(b,w+.24,1.681,d+.24,Math.round(w*13+d*71),5);
  b.pop();
  const dx = p.office ? -0.715 : p.dx;
  frame(b, w, d, 0.187, 3.27, !!p.office);
  if (p.office) {
    office(k, p, dx, top);
    watchRoom(k);
  } else {
    b.boxOn(w, 3.05, d, { color: p.plaster, ao: [0.7, 1] }, 0, 0.19, 0);
    k.solid(0, top / 2, 0, w / 2 + 0.05, top / 2 + 0.2, d / 2 + 0.05);
    for (const s of SIDES) {
      const style = p.sides[s < 0 ? 0 : 1];
      casement(k, style, s * w / 2, 1.808, style.at, s * PI / 2);
    }
    if (p.back) casement(k, p.back, p.back.at, 1.815, -d / 2, PI);
  }
  const fx = (dx > 0 ? -1 : 1) * Math.max(1.507 - Math.abs(dx), w * 0.277);
  casement(k, p.front, fx, 1.793, d / 2, 0, p.office);
  door(k, p, dx, d / 2);
  if (p.sign !== undefined) sign(b, p.sign, Math.sign(fx) * (w / 2 - 0.138), d / 2);
  if (p.canopy) porch(k, p.canopy, dx, d / 2);
  if (upper) {
    b.boxOn(ww, 2.72, dd, { color: p.plaster }, 0, 3.2, 0);
    frame(b, ww, dd, 3.179, top, false);
    p.upper.forEach((style, i) => casement(k, style, style.at * ww, 4.644,
      (i === 2 ? -1 : 1) * dd / 2, i === 2 ? PI : 0));
  }
  return tiledRoof(k, p, rng, ww, dd, top);
}

/** An overhanging roof with staggered laps. Keep all eight eave and
 * ridge corners continuous across detail changes. */
function tiledRoof(k: Kit, p: Plan, rng: Rng, w: number, d: number, top: number): number {
  const b = k.b, half = d / 2, rise = Math.tan(pitch) * half;
  const peak = top + rise, span = w + 1.16, over = 0.43;
  const slope = (half + over) / Math.cos(pitch);
  for (const s of SIDES) {
    b.push().translate(0, peak, 0).rotateX(s * pitch);
    if (s < 0) b.rotateY(PI);
    b.box(span, 0.178, slope, { color: p.roof, ao: [0.55, 0.78] }, 0, -0.06, slope / 2);
    b.box(span + 0.13, 0.138, 0.145, beam, 0, -0.104, slope - 0.045);
    const rows = detail(b, 'near');
    const n = Math.round(slope / (p.thatch ? 0.78 : 0.39)), h = slope / n;
    const m = Math.round(span / (p.thatch ? 0.26 : 0.44)), step = span / m;
    for (let j = 0; j < n; j++) {
      const stagger = j % 2;
      let x = -span / 2;
      const length = h + 0.042;
      for (let i = 0; i < m + stagger; i++) {
        const stop = i === m + stagger - 1 ? span / 2
          : -span / 2 + (i + 1 - stagger * 0.5) * step + rng.range(-0.041, 0.041);
        const z = (j + 0.5) * h + 0.025 + rng.range(-0.025, 0.025);
        const tile: Paint = { color: p.roof, ao: [0.56, rng.range(0.841, 1)],
          grain: !!p.thatch, jitter: 0.025 };
        b.push().translate((x + stop) / 2, rng.range(0.064, 0.082), z).rotateX(p.thatch ? -0.149 : -0.127);
        b.box(stop - x - 0.011, p.thatch ? 0.138 : 0.074, length, tile);
        b.pop();
        x = stop;
      }
    }
    rows();
    for (const t of SIDES) {
      b.box(0.173, 0.238, slope + 0.147, redwood, t * (span / 2 - 0.044), 0.029, slope / 2);
      const end = detail(b, 'throughMid');
      b.box(0.095, 0.09, slope + 0.167, brass, t * (span / 2 - 0.043), 0.146, slope / 2);
      end();
    }
    b.pop();
    // Closed slopes keep the collision parity test valid for the room
    // below. The upper surfaces meet at the same ridge as the tiles.
    const length = (half + over + 0.092) / Math.cos(pitch);
    k.walk.push().translate(0, peak + 0.157, 0).rotateX(s * pitch);
    k.walk.box(span, 0.21, length, { color: 0 }, 0, -0.105, s * length / 2);
    k.walk.pop();
    const x = s * w / 2;
    b.tri(V(x, top, -s * half), V(x, peak, 0), V(x, top, s * half), { color: p.plaster, ao: 0.9 });
    b.push().translate(x, top, 0).rotateY(s * PI / 2);
    b.boxOn(0.148, rise, 0.182, beam, 0, -0.075, 0);
    for (const t of SIDES) b.beam(V(0, 0.06, 0.031), V(t * half * 0.52, rise * 0.5, 0.031), 0.115, redwood);
    b.box(0.684, 0.68, 0.141, beam, 0, rise * 0.44, 0.107);
    b.box(0.472, 0.469, 0.096, glass, 0, rise * 0.44, 0.144);
    b.pop();
  }
  b.box(span + 0.59, 0.239, 0.288, beam, 0, peak + 0.123, 0);
  const ridge = detail(b, 'throughMid');
  const collars = Math.round(span / 0.97);
  for (let i = 0; i <= collars; i++) {
    const end = !i || i === collars;
    const x = (i / collars - 0.5) * (span + 0.383);
    b.box(end ? 0.204 : 0.096, 0.282, 0.317, brass, x, peak + 0.126, 0);
    if (end) b.blob(0.139, 0.199, 0.145, 0, brass, x, peak + 0.339, 0);
  }
  ridge();
  if (p.chimney) {
    const x = p.chimney * w * 0.26, z = -d * 0.22;
    b.push().translate(x, peak, z);
    b.boxOn(0.61, rise + 0.63, 0.64, wash, 0, -rise, 0);
    b.box(0.82, 0.127, 0.82, foundation, 0, 0.62, 0);
    b.cyl(0.238, 0.314, 0.481, 8, limestone, 0, 0.675, 0);
    const end = detail(b, 'near');
    b.ring(0.233, 0.056, 5, 8, redwood, 0, 1.135, 0);
    b.cyl(0.183, 0.183, 0.023, 8, beam, 0, 1.141, 0);
    for (let j = 0; j < 9; j++) {
      b.box(0.391, 0.173, 0.664, j % 3 ? limestone : wash, (j % 2 ? -1 : 1) * 0.129, 0.414 - 0.209 * j, 0.002);
    }
    end();
    b.pop();
    k.solid(x, peak - rise / 2 + 0.57, z, 0.305, rise / 2 + 0.57, 0.32, 'stone');
  }
  return peak;
}

const wainscot: Paint = { color: [0x744138, 0xd68c61], grain: true, ao: [0.61, 1] };
const metal: Paint = { color: [P.soot, P.iron], kind: KIND.metal };

/** The open room has a continuous floor. The side windows let low sun
 * into the office from the east and cast the mullions onto the far wall. */
function office(k: Kit, p: Plan, dx: number, top: number): void {
  const b = k.b, { w, d } = p, hw = w / 2, hd = d / 2;
  const wall: Paint = { color: p.plaster, ao: [0.67, 1] };
  b.boxOn(w + 0.14, 0.058, d + 0.18, redwood, 0, 0.177, 0);
  b.boxOn(w, 0.17, d, beam, 0, top - 0.163, 0);
  b.boxOn(w, top - 0.37, 0.19, wall, 0, 0.211, -hd + 0.096);
  k.solid(0, 0.03, 0, hw + 0.09, 0.225, hd + 0.103);
  k.solid(0, top - 0.063, 0, hw, 0.103, hd);
  k.solid(0, top / 2, -hd + 0.084, hw, top / 2, 0.12);
  for (const s of SIDES) {
    const edge = dx + s * 0.97, width = hw - s * edge;
    const x = edge + s * width / 2;
    b.boxOn(width, top - 0.29, 0.19, wall, x, 0.209, hd - 0.096);
    k.solid(x, top / 2, hd - 0.082, width / 2 + 0.064, top / 2, 0.125);
    const cx = s * (hw - 0.096);
    b.boxOn(0.19, 0.89, d - 0.38, wall, cx, 0.21, 0);
    b.boxOn(0.19, top - 2.627, d - 0.38, wall, cx, 2.48, 0);
    for (const t of SIDES) {
      b.boxOn(0.19, 1.38, hd - 1.099, wall, cx, 1.1, t * (hd + 0.719) / 2);
      b.box(0.267, 1.49, 0.12, redwood, cx, 1.8, t * 0.943);
    }
    b.box(0.366, 0.113, 2.15, wainscot, cx, 1.102, 0);
    b.box(0.311, 0.132, 2.17, beam, cx, 2.455, 0);
    for (const t of [-1, 0, 1]) b.box(0.078, 1.38, 0.054, redwood, cx, 1.792, 0.465 * t);
    b.box(0.085, 0.064, 1.886, redwood, cx, 1.999, 0);
    k.solid(cx, top / 2, 0, 0.114, top / 2, hd - 0.055);
  }
  b.box(1.94, top - 2.767, 0.19, redwood, dx, (top + 2.61) / 2, hd - 0.096);
  k.solid(dx, top - 0.291, hd - 0.082, 0.924, 0.291, 0.109);
  const interior = detail(b, 'near');
  b.push().translate(0, 0.257, 0);
  boards(b, w - 0.21, d - 0.21, 778, true, 0.227);
  b.pop();
  for (let i = 0; i < 4; i++) {
    b.push().rotateY(i * PI / 2);
    const z = (i % 2 ? hw : hd) - 0.184, len = (i % 2 ? d : w) - 0.432;
    if (i) {
      for (let j = 0; j < 3; j++) {
        b.box(len, 0.197, 0.067, wainscot, 0, 0.399 + j * 0.204, z - 0.011);
      }
      b.box(len, 0.087, 0.119, beam, 0, 0.97, z - 0.022);
    }
    b.box(0.214, 2.92, 0.214, beam, len / 2, 1.675, z - 0.052);
    b.box(len + 0.22, 0.162, 0.206, beam, 0, 3.06, z - 0.052);
    b.pop();
  }
  for (const z of [-1.072, 0, 1.072]) b.box(w - 0.37, 0.156, 0.132, redwood, 0, 3.041, z);
  interior();
  k.lantern(1.78, 2.416, -1.05, 1.12);
  b.pole(V(1.78, 2.735, -1.05), V(1.78, 3.07, -1.05), 0.02, 5, metal);
}

/** One timber frame per storey. Course bands stop short of the corners
 * where the main oak posts carry the gable and first-floor jetty. */
function frame(b: MeshBuilder, w: number, d: number, base: number, top: number, office: boolean): void {
  const h = top - base;
  for (const s of SIDES) for (const t of SIDES) {
    const x = s * w / 2, z = t * d / 2;
    b.boxOn(0.236, h, 0.236, beam, x, base, z);
    const end = detail(b, 'throughMid');
    for (const y of [base + 0.34, top - 0.42]) b.box(0.278, 0.113, 0.278, metal, x, y, z);
    b.box(0.279, 0.045, 0.282, brass, x, base + 0.433, z);
    b.beam(V(x, top - 0.866, z), V(x, top - 0.069, z - t * 0.776), 0.147, redwood);
    b.beam(V(x, top - 0.832, z), V(x - s * 0.676, top - 0.08, z), 0.154, redwood);
    end();
  }
  b.boxOn(w + 0.273, 0.185, d + 0.273, beam, 0, top - 0.185, 0);
  if (!office) b.boxOn(w + 0.146, 0.166, d + 0.146, redwood, 0, base, 0);
  const trim = detail(b, 'near');
  for (let i = 0; i < 4; i++) {
    b.push().rotateY(i * PI / 2);
    const length = i % 2 ? d : w, z = (i % 2 ? w : d) / 2;
    if (!office || i) {
      for (let j = 0; j < 3; j++) {
        const cut = Math.sin(i + j * 17.1) * 0.559;
        for (const s of SIDES) {
          const x = s * (length / 2 - 0.119);
          b.push().translate((cut + x) / 2, base + 0.234 + j * 0.21, z + 0.023).rotateX(-0.116);
          b.box(Math.abs(cut - x) - 0.008, 0.207, 0.057, wainscot);
          b.pop();
        }
      }
      b.box(length, 0.083, 0.146, beam, 0, base + 0.794, z + 0.024);
    }
    b.box(length, 0.082, 0.174, redwood, 0, top - 0.22, z + 0.052);
    b.pop();
  }
  trim();
}

function door(k: Kit, p: Plan, dx: number, z: number): void {
  const b = k.b, hw = p.office ? 0.90 : 0.571, h = p.office ? 2.463 : 2.162;
  b.push().translate(dx, 0.253, z);
  if (!p.office) {
    b.boxOn(hw * 2, h, 0.152, { color: p.door, ao: [0.43, 0.75] });
    const leaf = detail(b, 'near');
    for (let i = 0; i < 5; i++) {
      b.boxOn(2 * hw / 5 - 0.009, h, 0.05, { color: p.door, grain: true, ao: [0.7, 0.95] },
        ((i - 2) / 5) * 2 * hw, 0, 0.085);
    }
    for (const y of [0.361, h - 0.394]) {
      b.box(0.604, 0.089, 0.031, metal, -hw + 0.305, y, 0.125);
      b.box(0.112, 0.172, 0.044, metal, -hw + 0.504, y, 0.127);
      for (const x of [0.11, 0.29, 0.51]) b.blob(0.024, 0.024, 0.017, 0, brass, x - hw, y, 0.149);
    }
    b.box(0.129, 0.371, 0.044, metal, 0.371, 1.068, 0.126);
    b.torus(0.084, 0.023, 4, 9, brass, 0.37, 1.064, 0.199);
    b.box(0.053, 0.057, 0.127, brass, 0.37, 1.141, 0.182);
    leaf();
  }
  b.box(2 * hw + 0.51, 0.185, 0.254, beam, 0, h + 0.074, 0);
  for (const s of SIDES) {
    b.boxOn(0.149, h, 0.244, redwood, s * (hw + 0.062), 0, 0);
    const end = detail(b, 'near');
    for (const y of [0.384, h - 0.142]) b.box(0.192, 0.138, 0.289, brass, s * (hw + 0.063), y, 0);
    b.box(0.205, 0.309, 0.309, foundation, s * (hw + 0.063), 0.131, 0);
    end();
  }
  b.box(2 * hw + .843, 1.974, .738, foundation, 0, -1.379, .374);
  for(let i=0;i<4;i++){
    b.box(2*hw+.846,.292,.737,i%2?wash:foundation,0,-.591-i*.317,.398);
  }
  b.box(2 * hw + 0.681, 0.53, 0.412, limestone, 0, -0.266, 0.211);
  b.box(2 * hw + 0.918, 0.51, 0.405, wash, 0, -0.397, 0.586);
  b.pop();
  k.solid(dx, -0.015, z + 0.207, hw + 0.338, 0.268, 0.205, 'stone');
  k.solid(dx, -0.146, z + 0.586, hw + 0.456, 0.256, 0.204, 'stone');
  const x = dx + (dx > 0 ? 1 : -1) * (hw + 0.328);
  k.lantern(x, 2.135, z + 0.39, 1.088);
  b.beam(V(x, 2.526, z), V(x, 2.526, z + 0.435), 0.07, metal);
}

function casement(k: Kit, style: WindowStyle, x: number, y: number, z: number, yaw: number, office = false): void {
  const b = k.b, paint: Paint = { color: style.shutters, grain: true, ao: [0.7, 1] };
  b.push().translate(x, y, z).rotateY(yaw);
  b.box(0.954, 1.215, 0.169, beam, 0, 0, 0.034);
  b.box(0.814, 1.002, 0.146, glass, 0, 0, 0.061);
  b.box(1.168, 0.094, 0.326, wainscot, 0, -0.584, 0.111);
  const mid = detail(b, 'throughMid');
  b.box(1.149, 0.148, 0.27, redwood, 0, 0.575, 0.079);
  b.box(0.053, 1.044, 0.106, beam, 0, 0, 0.142);
  b.box(0.894, 0.051, 0.108, beam, 0, 0.137, 0.144);
  for (const s of SIDES) {
    b.box(0.071, 1.05, 0.153, redwood, s * 0.446, 0, 0.113);
    b.push().translate(s * 0.487, 0, 0.169).rotateY(s * 0.22);
    b.box(0.341, 1.038, 0.071, paint, s * 0.189, 0, 0);
    const end = detail(b, 'near');
    for (let j = 0; j < 5; j++) {
      b.push().translate(s * 0.188, 0.131 * j - 0.26, 0.037).rotateX(-0.203);
      b.box(0.283, 0.119, 0.05, paint);
      b.pop();
    }
    for (const t of SIDES) b.box(0.384, 0.084, 0.104, metal, s * 0.181, t * 0.427, 0.02);
    end();
    b.pop();
  }
  mid();
  if (style.flowers || office) {
    const pot = detail(b, 'near');
    b.box(1.01, 0.179, 0.251, redwood, 0, -0.591, 0.264);
    b.box(1.081, 0.054, 0.285, wainscot, 0, -0.506, 0.265);
    for (const s of SIDES) b.box(0.039, 0.205, 0.276, metal, s * 0.394, -0.591, 0.265);
    // The office gets individual stems in westernPorch.
    if (!office) for (let j = 0; j < 6; j++) {
      const fx = (j - 2.5) * 0.166, fy = -0.499 + 0.051 * Math.sin(j * 16.4);
      const leaf: Paint = { color: [0x365b38, 0x92c44d], kind: KIND.foliage, sway: 0.08, sss: 0.48 };
      b.blob(0.126, 0.117, 0.129, 0, leaf, fx, fy + 0.05, 0.298);
      b.blob(0.067, 0.057, 0.066, 0, { ...leaf, color: style.flowers }, fx + 0.023, fy + 0.166, 0.331);
      b.blob(0.022, 0.024, 0.021, 0, { ...leaf, color: P.amber }, fx + 0.024, fy + 0.172, 0.383);
    }
    pot();
  }
  b.pop();
  k.light(x, y, z, 1.13);
}

/** A cut brass kite over enamel. Close to the wainscot it throws the
 * shape of its tail on the wall. The sign clears the lowest eave. */
function sign(b: MeshBuilder, color: number, x: number, z: number): void {
  b.push().translate(x, 2.515, z);
  b.box(0.121, 0.11, 1.482, beam, 0, 0, 0.712);
  b.beam(V(0, -0.493, 0.061), V(0, 0.014, 0.577), 0.071, metal);
  b.box(0.164, 0.158, 0.087, brass, 0, 0, 1.422);
  b.push().translate(0, -0.571, 1.001).rotateY(PI / 2 - 0.153);
  b.push().rotateX(PI / 2);
  b.cyl(0.396, 0.396, 0.15, 8, redwood, 0, -0.075, 0);
  b.cyl(0.336, 0.336, 0.178, 12, { color }, 0, -0.089, 0);
  b.pop();
  const trim = detail(b, 'near');
  for (const s of SIDES) {
    b.box(0.038, 0.267, 0.034, metal, s * 0.237, 0.406, 0);
    b.torus(0.054, 0.011, 4, 8, brass, s * 0.237, 0.46, 0);
    b.torus(0.342, 0.023, 4, 12, brass, 0, 0, s * 0.083);
    b.push().rotateY(s > 0 ? 0 : PI);
    const a = V(0, 0.256, 0.097), c = V(0, -0.145, 0.097);
    const top = V(0, 0.079, 0.169);
    for (const t of SIDES) {
      const edge = V(t * 0.188, 0.084, 0.097);
      const high = t > 0 ? a : c, low = t > 0 ? c : a;
      b.tri(high, top, edge, brass);
      b.tri(top, low, edge, { color: P.ivory });
    }
    b.beam(c, V(0.059, -0.186, 0.096), 0.018, brass);
    b.beam(V(0.059, -0.186, 0.096), V(-0.056, -0.239, 0.096), 0.018, brass);
    b.pop();
  }
  trim();
  b.pop();
  b.pop();
}

/** Striped valance hung on pegs under the jetty. */
function porch(k: Kit, color: number, x: number, z: number): void {
  const b = k.b, c = k.cloth;
  b.push().translate(x, 0, z);
  c.push().translate(x, 0, z);
  const hw = 1.628;
  b.box(2 * hw + 0.17, 0.109, 0.116, beam, 0, 2.394, 1.553);
  for (const s of SIDES) {
    b.boxOn(0.102, 4.736, 0.102, redwood, s * hw, -2.217, 1.54);
    b.boxOn(.184,.263,.184,foundation,s*hw,-.297,1.54);
    b.box(.127,.063,.132,brass,s*hw,.094,1.54);
    b.box(0.157, 0.107, 0.162, brass, s * hw, 2.257, 1.54);
    b.beam(V(s * hw, 2.739, -0.051), V(s * hw, 2.38, 1.631), 0.075, beam);
    b.beam(V(s * hw, 1.913, 1.54), V(s * hw, 2.521, 0.882), 0.068, redwood);
  }
  const stripes = 7, n = stripes * 4;
  const edge = (i: number, t: number) => V(hw * (2 * i / n - 1),
    2.818 - 0.361 * t - Math.sin(PI * t) * 0.105, 1.717 * t);
  const tip = (i: number) => V(hw * (2 * i / n - 1),
    2.247 - Math.sin((i % 4) * PI / 4) * 0.116, 1.756);
  for (let i = 0; i < n; i++) {
    const shade = Math.floor(i / 4) % 2 ? color : P.ivory;
    for (let j = 0; j < 4; j++) {
      const a = j / 4, d = (j + 1) / 4;
      panel(c, edge(i, a), edge(i, d), edge(i + 1, d), edge(i + 1, a), shade,
        Math.sin(PI * a) * 0.071, Math.sin(PI * d) * 0.071);
    }
    panel(c, edge(i, 1), tip(i), tip(i + 1), edge(i + 1, 1), shade, 0, 0.29);
  }
  b.pop();
  c.pop();
}
