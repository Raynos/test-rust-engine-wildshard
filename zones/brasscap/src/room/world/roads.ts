// Wagon roads and foot trails. They are painted into the ground (a mask
// texture the terrain shader reads) and kept clear of scrub.
import * as THREE from 'three';
import { ZONE } from './layout.ts';

export interface Road {
  id: string;
  /** Centreline, [x, z]. */
  pts: [number, number][];
  /** Full width in metres. */
  width: number;
  /** 1 = wagon road with ruts, 0.6 = worn footpath. */
  wear?: number;
}

export const ROADS: Road[] = [
  // the stage road in from the north trail head, down Brasscap's main street to the cliff lift
  {
    id: 'stage_north',
    pts: [
      [251, -30],
      [250, 8],
      [245, 24],
      [234, 38],
      [228, 50],
      [228, 126],
      [236, 140],
      [250, 152],
    ],
    width: 8,
  },
  // main street is wider than the road that feeds it
  { id: 'main_street', pts: [[228, 46], [228, 130]], width: 15 },
  // cross street: gallery and the mine head to the west, the telegraph hill trail east
  { id: 'cross_west', pts: [[228, 68], [200, 68], [186, 68]], width: 6 },
  { id: 'mine_road', pts: [[228, 98], [204, 99], [188, 96]], width: 6.5 },
  { id: 'livery_lane', pts: [[214, 99], [204, 108], [202.4, 109.6]], width: 5 },
  { id: 'east_lane', pts: [[228, 86], [258, 88], [286, 80]], width: 5, wear: 0.7 },
  // the road east along the rim to the Longrope (it was painted on over a butte, a hundred metres up its side)
  {
    id: 'rim_east',
    pts: [
      [286, 80],
      [330, 62],
      [380, 50],
    ],
    width: 5,
    wear: 0.7,
  },
  // west out of town, round the south foot of Telegraph Hill to the head of Stagecoach Draw
  {
    id: 'draw_road',
    pts: [
      [186, 68],
      [160, 60],
      [128, 48],
      [118, 57],
      [103, 64.5],
      [84, 66.5],
      // (from here along the timber shelf: places/crossings.ts `SHELF`)
      [67.5, 67.2],
      [62, 66.6],
      [56.3, 62.3],
      [48.5, 55.4],
      [43.6, 49],
      [39.7, 43.3],
      [35, 38],
    ],
    width: 6,
  },
  // the footpath off the rim road to the Longrope tower
  { id: 'longrope_path', pts: [[371, 52.5], [372, 62], [373.6, 70], [376.6, 79.5]], width: 2.6, wear: 0.6 },
  // the ranch track: off the Longrope's landing, past the barn's doors, round the foot of the Anvil toward the Sisters
  {
    id: 'ranch_track',
    pts: [
      [437.4, 229],
      [435, 240],
      [429, 251],
      [429.5, 259],
      [433, 268],
      [431.5, 282],
      [430.5, 298],
      [433, 313],
      [437, 325],
      [440.5, 333],
    ],
    width: 5.5,
    wear: 1,
  },
  // off the line to the foot of the bench trail's stair
  { id: 'bench_trail', pts: [[239, 284], [235.5, 281.5], [232.3, 278.6]], width: 2.4, wear: 0.6 },
  // the lineman's path from the road to the foot of the hill stair
  { id: 'hill_stair_path', pts: [[97, 65], [94.6, 61.5], [93.9, 58.6]], width: 2.4, wear: 0.6 },
  // the lane off the draw road into Hester Pruitt's yard
  { id: 'pruitt_lane', pts: [[160, 60], [154.5, 63.5], [150, 69], [146.5, 71.5]], width: 3, wear: 0.6 },
  // the coach road: out of the foot of Main Street, past the livery corral and along the rim to the Coach Bridge
  {
    id: 'coach_road',
    pts: [
      [228, 127],
      [220, 134.5],
      [208, 138.5],
      [188, 138.5],
      [171, 134.5],
      [160, 126],
      [151, 121],
      [141.5, 130.5],
    ],
    width: 6,
  },
  // off the far end of the bridge, round the north of Mission Butte through the graves to the west trail head
  {
    id: 'coach_west',
    pts: [
      [96.9, 175.1],
      [93.2, 179.1],
      [80, 181],
      [64, 188],
      [50, 201],
      [40, 218],
      [37, 236],
      [36.5, 242],
      [32, 246],
      [24, 247],
      [8, 250],
      [-30, 254],
    ],
    width: 5,
    wear: 0.9,
  },
  // the Boot Hill road: from the bridge along the ledge between the butte and the draw, through the cemetery pass
  {
    id: 'boot_hill_road',
    pts: [
      [93.2, 179.1],
      [96, 179],
      [110, 184],
      [118, 191],
      [123, 196.5],
      [127, 201],
      [133, 206],
      [139, 212],
      [143, 220],
      [146, 229],
    ],
    width: 4.2,
    wear: 0.8,
  },
];

/** Trampled yards: towns and camps. */
export const PADS_WORN: { x: number; z: number; r: number; wear: number }[] = [
  { x: 228, z: 88, r: 46, wear: 0.42 },
  { x: 197, z: 118, r: 20, wear: 0.5 },
  // the toll yard at the Coach Bridge, and the turning ground on the far side
  { x: 147, z: 126, r: 11, wear: 0.45 },
  { x: 93, z: 180, r: 9, wear: 0.4 },
  // the relay cabin under Telegraph Hill
  { x: 113, z: 58.5, r: 8, wear: 0.4 },
  // the Pruitt yard, and the firing line at her bottle fence
  { x: 146.5, z: 69.5, r: 9, wear: 0.42 },
  { x: 150, z: 80, r: 5.5, wear: 0.36 },
  // the Longrope's two heads
  { x: 375.5, z: 77, r: 7, wear: 0.4 },
  { x: 437.6, z: 228.5, r: 4.5, wear: 0.4 },
  // the Hollis yard
  { x: 295, z: 430, r: 10, wear: 0.4 },
  // the Lazy K yard, and the ground round the Rim Race arch
  { x: 438, z: 244, r: 26, wear: 0.26 },
  { x: 412, z: 263, r: 9, wear: 0.4 },
];

interface Seg {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  half: number;
}

const GRID = 25;
const N = Math.ceil((ZONE + 120) / GRID);
let grid: Seg[][] | null = null;

function index(): Seg[][] {
  if (grid) return grid;
  grid = Array.from({ length: N * N }, () => []);
  for (const r of ROADS) {
    for (let i = 0; i < r.pts.length - 1; i++) {
      const a = r.pts[i]!;
      const b = r.pts[i + 1]!;
      const s: Seg = { ax: a[0], az: a[1], bx: b[0], bz: b[1], half: r.width / 2 };
      const pad = s.half + 14;
      const x0 = Math.floor((Math.min(a[0], b[0]) - pad + 60) / GRID);
      const x1 = Math.floor((Math.max(a[0], b[0]) + pad + 60) / GRID);
      const z0 = Math.floor((Math.min(a[1], b[1]) - pad + 60) / GRID);
      const z1 = Math.floor((Math.max(a[1], b[1]) + pad + 60) / GRID);
      for (let z = Math.max(0, z0); z <= Math.min(N - 1, z1); z++) for (let x = Math.max(0, x0); x <= Math.min(N - 1, x1); x++) grid[z * N + x]!.push(s);
    }
  }
  return grid;
}

/** Distance to the edge of the nearest road: negative on the road, capped at +14. */
export function roadEdge(x: number, z: number): number {
  const g = index();
  const cx = Math.floor((x + 60) / GRID);
  const cz = Math.floor((z + 60) / GRID);
  if (cx < 0 || cz < 0 || cx >= N || cz >= N) return 14;
  let best = 14;
  for (const s of g[cz * N + cx]!) {
    const dx = s.bx - s.ax;
    const dz = s.bz - s.az;
    const t = Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / (dx * dx + dz * dz || 1)));
    const d = Math.hypot(x - (s.ax + dx * t), z - (s.az + dz * t)) - s.half;
    if (d < best) best = d;
  }
  return best;
}

/**
 * The mask the terrain shader reads: R = how worn the ground is (0..1),
 * G = height of the road there / 512 so a trail on the rim does not paint the
 * canyon floor beneath it, B = on a wagon road, where across it a point lies
 * (0.5 on the centre line, RUT_SPAN metres from 0 to 1; 0 off the road). The
 * shader cuts the wheel ruts from B, so they stay sharp however coarse the mask.
 */
export const RUT_SPAN = 12;

// The cattle cut across the wagon road, between the trough and the rail.
// Wear only: no wheel ruts, and the ranch's existing pasture stays seeded.
export const BARN_PATH: Road = {
  id: 'barn_path', width: 1.8, wear: 0.96,
  pts: [[430, 237], [429.3, 245], [429.1, 251], [428.6, 255.5], [427.2, 259.7], [424.1, 264.3], [422.2, 267.8]],
};

/**
 * The Tin Hand's three yards in the canyon: the fire's place, the wall's radius, which way the gate lies, and the tents.
 * Their floors and the ways across them are painted in the mask below, so they are the canyon's own mud, trodden, with
 * its cracks closing under the boots. (Laid over it as strips of their own they were a cloth on the ground.)
 */
export interface CampYard {
  x: number;
  z: number;
  r: number;
  gate: number;
  tents: [number, number][];
}
export const CAMP_YARDS: Record<'east' | 'basin' | 'west', CampYard> = {
  east: { x: 392, z: 196, r: 13.5, gate: -Math.PI / 2, tents: [[392.6, 205.6], [382.4, 197.4], [401.8, 198.2]] },
  basin: { x: 264, z: 270, r: 12.6, gate: -0.72, tents: [[256.2, 276.2], [266.6, 259.8], [273.6, 267.6]] },
  west: { x: 128, z: 378, r: 13, gate: -0.61, tents: [[124.2, 387.4], [119.2, 373.2], [118.6, 382.0]] },
};

/** One way in a yard, from the gate or a tent (t = 0) to the ring round the fire (t = `length`). */
export interface CampWay {
  /** Which way it leaves the fire, and how far out it begins. */
  a: number;
  outer: number;
  length: number;
  width: number;
  seed: number;
  /** How far its middle lies to the side at `t`: nobody walks a straight line. */
  side(t: number): number;
}
export function campWays(y: CampYard): CampWay[] {
  const way = (a: number, outer: number, seed: number, width: number, bend: number): CampWay => {
    const length = outer - 1.22;
    return { a, outer, length, width, seed, side: (t) => -0.14 * Math.sin(t * 1.45) + bend * Math.sin((t / length) * Math.PI) - (seed === 708 ? Math.max(0, 2.5 - t) * 0.24 : 0) };
  };
  return [
    way(y.gate, y.r + 3.5, 708, 1, -0.23),
    ...y.tents.map(([tx, tz], i) => way(Math.atan2(tz - y.z, tx - y.x), Math.hypot(tx - y.x, tz - y.z) - 1.35, 719 + i, i === 0 ? 0.86 : 0.68, i === 0 ? 0.46 : -0.64)),
  ];
}
/** A place on a way: `t` metres in from its outer end, `off` metres to the side of its middle. */
export function onWay(y: CampYard, w: CampWay, t: number, off = 0): [number, number] {
  const u = Math.cos(w.a);
  const v = Math.sin(w.a);
  const s = w.side(t) + off;
  return [y.x + (w.outer - t) * u + s * v, y.z + (w.outer - t) * v - s * u];
}

export function buildRoadMask(heightAt: (x: number, z: number) => number): THREE.CanvasTexture {
  const S = 1024;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const ctx = cv.getContext('2d')!;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, S, S);
  const k = S / ZONE;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.globalCompositeOperation = 'lighten';
  for (const pass of [0, 1]) {
    for (const r of [...ROADS, BARN_PATH]) {
      const wear = r.wear ?? 1;
      for (let i = 0; i < r.pts.length - 1; i++) {
        const a = r.pts[i]!;
        const b = r.pts[i + 1]!;
        const y = (heightAt(a[0], a[1]) + heightAt(b[0], b[1])) / 2;
        const g = Math.round(Math.max(0, Math.min(255, (y / 512) * 255)));
        // pass 0: a wide soft shoulder; pass 1: the packed centre
        const red = Math.round((pass === 0 ? 110 : 255) * wear);
        ctx.strokeStyle = `rgb(${red},${g},0)`;
        ctx.lineWidth = (r.width + (pass === 0 ? 3.5 : -1.2)) * k;
        ctx.beginPath();
        ctx.moveTo(a[0] * k, a[1] * k);
        ctx.lineTo(b[0] * k, b[1] * k);
        ctx.stroke();
      }
    }
  }
  // trampled ground where people live
  for (const p of PADS_WORN) {
    const y = heightAt(p.x, p.z);
    const g = Math.round(Math.max(0, Math.min(255, (y / 512) * 255)));
    const grad = ctx.createRadialGradient(p.x * k, p.z * k, p.r * k * 0.55, p.x * k, p.z * k, p.r * k);
    grad.addColorStop(0, `rgb(${Math.round(255 * p.wear)},${g},0)`);
    grad.addColorStop(1, `rgb(0,${g},0)`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(p.x * k, p.z * k, p.r * k, 0, Math.PI * 2);
    ctx.fill();
  }
  // the camps in the canyon: a floor trodden all round the fire, and the ways to the gate and the tents
  for (const y of Object.values(CAMP_YARDS)) {
    const g = Math.round((heightAt(y.x, y.z) / 512) * 255);
    const grad = ctx.createRadialGradient(y.x * k, y.z * k, 2 * k, y.x * k, y.z * k, y.r * 0.95 * k);
    grad.addColorStop(0, `rgb(150,${g},0)`);
    grad.addColorStop(0.55, `rgb(92,${g},0)`);
    grad.addColorStop(1, `rgb(0,${g},0)`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(y.x * k, y.z * k, y.r * 0.95 * k, 0, Math.PI * 2);
    ctx.fill();
    for (const w of campWays(y))
      for (const [wide, red] of [[2.6, 60], [1.7, 120], [0.9, 190]] as const) {
        ctx.strokeStyle = `rgb(${red},${g},0)`;
        ctx.lineWidth = wide * w.width * k;
        ctx.beginPath();
        for (let t = 0; t <= w.length; t += 0.5) {
          const [px, pz] = onWay(y, w, t);
          ctx.lineTo(px * k, pz * k);
        }
        ctx.stroke();
      }
  }
  // wagon roads: a ramp across each one, so the shader knows how far off the centre line it is
  const cv2 = document.createElement('canvas');
  cv2.width = cv2.height = S;
  const c2 = cv2.getContext('2d')!;
  c2.fillStyle = '#000';
  c2.fillRect(0, 0, S, S);
  c2.lineCap = 'round';
  for (const r of ROADS) {
    if (r.width < 5 || r.id === 'main_street') continue;
    for (let i = 0; i < r.pts.length - 1; i++) {
      const a = r.pts[i]!;
      const b = r.pts[i + 1]!;
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const nx = -(b[1] - a[1]) / len;
      const nz = (b[0] - a[0]) / len;
      const half = RUT_SPAN / 2;
      const grad = c2.createLinearGradient((a[0] - nx * half) * k, (a[1] - nz * half) * k, (a[0] + nx * half) * k, (a[1] + nz * half) * k);
      grad.addColorStop(0, '#000');
      grad.addColorStop(1, '#fff');
      c2.strokeStyle = grad;
      c2.lineWidth = 4.2 * k;
      c2.beginPath();
      c2.moveTo(a[0] * k, a[1] * k);
      c2.lineTo(b[0] * k, b[1] * k);
      c2.stroke();
    }
  }
  const img = ctx.getImageData(0, 0, S, S);
  const ramp = c2.getImageData(0, 0, S, S).data;
  for (let i = 0; i < ramp.length; i += 4) img.data[i + 2] = ramp[i]!;
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.NoColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.flipY = false;
  return tex;
}
