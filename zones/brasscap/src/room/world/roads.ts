// Wagon roads and foot trails. They are painted into the ground (a mask
// texture the terrain shader reads) and kept clear of scrub.
import * as THREE from 'three';
import { ZONE } from './layout.ts';
import { ROAD_Y, WAYS, travel } from '../../travel.ts';

export interface Road {
  id: string;
  /** Centreline, [x, z]. */
  pts: [number, number][];
  /** Full width in metres. */
  width: number;
  /** 1 = wagon road with ruts, 0.6 = worn footpath. */
  wear?: number;
  /** travel: its own height, and rock over it. */
  y?: number;
  under?: boolean;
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
  { id: 'livery_lane', pts: [[214, 99], [204, 108], [200, 112]], width: 5 },
  { id: 'east_lane', pts: [[228, 86], [258, 88], [286, 80]], width: 5, wear: 0.7 },
  // the long road east along the rim to the Lazy K and the east trail head
  {
    id: 'rim_east',
    pts: [
      [286, 80],
      [330, 62],
      [380, 50],
      [432, 44],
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
      [64, 65.5],
      [56, 61],
      [48.5, 55],
      [44, 49],
      [40, 43],
      [35, 38],
    ],
    width: 6,
  },
  // the footpath off the rim road to the Longrope tower
  { id: 'longrope_path', pts: [[371, 52.5], [372, 62], [373.6, 70], [376.6, 79.5]], width: 2.6, wear: 0.6 },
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

// travel: the four wide roads, the south one in two parts, because plants may grow on top of its tunnel
if (travel.on)
  for (const w of WAYS) {
    const pts: [number, number][] = [...w.land, w.rim], cut = w.gate === 'south' ? 3 : 0;
    if (cut) ROADS.push({ id: `way_${w.gate}_under`, pts: pts.slice(0, cut + 1), width: 14, y: ROAD_Y, under: true });
    ROADS.push({ id: `way_${w.gate}`, pts: pts.slice(cut), width: 14, y: ROAD_Y });
  }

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
  { x: 438, z: 244, r: 26, wear: 0.45 },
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
    if (r.under) continue;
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
    for (const r of ROADS) {
      const wear = r.wear ?? 1;
      for (let i = 0; i < r.pts.length - 1; i++) {
        const a = r.pts[i]!;
        const b = r.pts[i + 1]!;
        const y = r.y ?? (heightAt(a[0], a[1]) + heightAt(b[0], b[1])) / 2;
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
