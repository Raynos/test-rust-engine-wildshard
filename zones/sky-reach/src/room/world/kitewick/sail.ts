import { BufferAttribute, DoubleSide, DynamicDrawUsage, Mesh, Sphere } from 'three';
import type { Group } from 'three';
import { LAYER_SHADOW } from '../../../cuts/engine.ts';
import { makePropMaterial } from '../../render/materials.ts';
import { hexRgb, KIND, MeshBuilder } from '../../util/meshBuilder.ts';
import { PI, V, ease } from './craft.ts';
import type { RigPose } from './craft.ts';
import type { BoardPatch } from '../../game/data/journey.ts';
import { workshopLinen } from './shade.ts';
import { mending } from './mending.ts';
import type { Seam } from './mending.ts';
import { rigging } from './rigging.ts';
import { detail, packDetails } from '../artDistance.ts';
import type { TierSwitch } from '../artDistance.ts';

const N = 24, M = 16;
const sin = Math.sin, cos = Math.cos;
const seam = 0xa64532, wine = 0x8e3039, ochre = 0xf59834, linen = 0xffe6a9;
const rufous = 0xe14a32;
const fold = [0xfed08b, 0xffd897, 0xffdf9c, 0xffda9a];

/** One radial bolt. A point on a half-wing has coordinates u (mast to
 * outer spar) and v (spar to apex). The two hems close over the square
 * when the fore and aft yards swing up and join. */
function textile(i: number, j: number, aft: boolean): number {
  if (j === M - 1 || i === N - 1 || i === 0) return wine;
  if (j === M - 2 || i === N - 2 || j === 0) return ochre;
  if (i > 20) return rufous;
  if (j >= 11 && i % 4 === 1) return rufous;
  if (j >= 12 && i % 4 !== 3) return ochre;
  if ((i === 16 && j < 11) || (i === 19 && j < 8) || j === 13) return seam;
  if (i === 17 && j < 11 || i === 18 && j < 8) return linen;
  return fold[(i + (aft ? 2 : 0)) % fold.length];
}

/** Fixed topology. Only the shared knots move. Split render vertices at
 * dye boundaries and gather the same cloth normal on either side. */
export function canopy(parent: Group, chosen: () => BoardPatch | null = () => null, levels?: TierSwitch[], repair: () => Seam = () => 'whole'): RigPose {
  const needle = mending(repair);
  const b = new MeshBuilder();
  const refs: number[] = [];
  const sewn: number[] = [];
  const grid = 4 * (M + 1) * (N + 1);
  const samples: number[] = [];
  const face = (a: number, c: number, d: number, e: number, color: number, sss: number) => {
    const [r, g, bl] = hexRgb(color);
    const v0 = b.vertexCount;
    for (const j of [a, c, d, e]) {
      const shade = j === a || j === e ? 0.91 : 1;
      refs.push(j * 3);
      b.rawVertex(0, 0, 0, 0, 1, 0, r, g, bl, shade, KIND.plain, 0, 0, sss, undefined, 16);
    }
    b.rawTri(v0, v0 + 1, v0 + 2);
    b.rawTri(v0 + 2, v0 + 3, v0);
  };
  const stride = M + 1;
  const knot = (cell: number, u: number, v: number) => {
    const index = grid + samples.length / 5;
    samples.push(cell * 3, (1 - u) * (1 - v), u * (1 - v), (1 - u) * v, u * v);
    return index;
  };
  const vertex = () => b.vertexCount;
  // Each quarter has a pieced sun. Follow the same knots on the
  // rectangular outer border and put intermediate pins on radial seams.
  const cols = 14, rows = 11;
  const rims = [linen, ochre, rufous, wine, ochre, wine, rufous, wine, ochre, linen,
    ...Array<number>(5).fill(fold[1])];
  for (let panel = 0; panel < 4; panel++) {
    const start = panel * (N + 1) * stride;
    for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) {
      if (i < cols && j < rows) continue;
      const a = start + i * stride + j;
      const patch = panel === 0 && (i === 17 || i === 18) && j > 1 && j < 8;
      if (patch) sewn.push(b.vertexCount);
      const color = patch ? 0xf2bd73 : textile(i, j, panel >= 2);
      if ((panel === 1 || panel === 3) && (i === 14 || i === 15)) {
        needle.seam(a, panel === 3, i, j, M, color, knot, vertex, face);
        continue;
      }
      face(a, a + stride, a + stride + 1, a + 1, color, color === wine || color === seam ? 0.28 : 0.82);
    }
    const pin = (x: number, y: number) => {
      const a = N * x, c = M * y / (0.78 * (1 - x));
      const i = Math.floor(a), j = Math.floor(c);
      const u = a - i, v = c - j;
      return knot(start + i * stride + j, u, v);
    };
    let last: number[] = [];
    for (let i = 0; i <= cols + rows; i++) {
      const a = Math.min(cols, cols + rows - i), c = Math.min(rows, i);
      const x = a / N;
      const y = 0.78 * (1 - x) * c / M;
      const r = Math.hypot(x, y);
      const ray = Math.pow(0.5 + 0.5 * cos(Math.atan2(y, x) * 8), 2.3);
      const dirs = [0.086, 0.129 + 0.022 * ray, 0.173, 0.192, 0.203, 0.235, 0.264 + 0.162 * ray,
        0.277 + 0.164 * ray, 0.288 + 0.164 * ray, 0.302 + 0.164 * ray];
      // Intermediate rings keep the ragged paint and the broad folds
      // outside the applique following the actual bilinear surface.
      const inner = dirs[dirs.length - 1];
      for (let p = 1; p < 5; p++) dirs.push(inner + (r - inner) * p / 5);
      const next = [start, ...dirs.map((d) => pin(x * d / r, y * d / r)), start + a * stride + c];
      if (i) for (let j = 0; j < rims.length; j++) {
        const trim = i === 1 ? ochre : i === cols + rows ? wine : rims[j];
        face(last[j], last[j + 1], next[j + 1], next[j], trim, trim === wine ? 0.29 : 0.78);
      }
      last = next;
    }
  }
  const points = new Float32Array((grid + samples.length / 5) * 3);
  const normal = new Float32Array(points.length);
  const pins = new Float32Array(samples);
  const lines = rigging(b, (panel, u, v) => 3 * ((panel * (N + 1) + u * N) * stride + v * M));
  const fitting = detail(b, 'near');
  const shade = workshopLinen(b, sewn, chosen);
  fitting();
  const geo = b.build();
  levels?.push(packDetails(b, geo));
  const pos = geo.getAttribute('position') as BufferAttribute;
  const nm = new BufferAttribute(new Float32Array(pos.count * 3), 3);
  geo.setAttribute('normal', nm);
  pos.setUsage(DynamicDrawUsage);
  nm.setUsage(DynamicDrawUsage);
  const dress = lines(points, pos.array as Float32Array, nm.array as Float32Array);
  const colors = geo.getAttribute('color') as BufferAttribute;
  const workshop = shade(pos.array as Float32Array, nm.array as Float32Array, colors);
  geo.boundingSphere = new Sphere(V(0, 15, 0), 41);
  geo.boundingBox = null;
  // Rest coordinates are cut from each original bolt. Subsequent
  // movement deforms the cloth but leaves the dye where it was laid.
  const bolt = new Float32Array(pos.count * 3);
  for (let i = 0; i < refs.length; i++) {
    const j = refs[i] / 3;
    const pin = (j - grid) * 5;
    const cell = j < grid ? j : pins[pin] / 3;
    const panel = Math.floor(cell / ((N + 1) * stride));
    const u = Math.floor(cell / stride) % (N + 1) + (j < grid ? 0 : pins[pin + 2] + pins[pin + 4]);
    const v = cell % stride + (j < grid ? 0 : pins[pin + 3] + pins[pin + 4]);
    bolt[3 * i] = u / N * (panel % 2 ? 1 : -1);
    bolt[3 * i + 1] = v / M * (panel >= 2 ? 1 : -1);
    bolt[3 * i + 2] = panel + 1;
  }
  geo.setAttribute('aBolt', new BufferAttribute(bolt, 3));
  const mesh = new Mesh(geo, makePropMaterial({ side: DoubleSide, nearFade: true, sail: true }));
  mesh.name = 'Kitewick • four quarters of the sun';
  mesh.layers.enable(LAYER_SHADOW);
  parent.add(mesh);

  function sails(t: number, f: number, wind: number, drop = 0): void {
    const lift = ease(0.03, 0.48, f);
    const fan = ease(0.26, 0.91, f);
    const taut = ease(0.69, 1, f);
    const combine = ease(0.1, 0.57, f);
    const trailing = ease(0.34, 0.78, f);
    const gust = (0.24 * sin(1.3 * t) + 0.14 * sin(2.9 * t) + 0.84) * wind;
    let p = 0;
    for (let panel = 0; panel < 4; panel++) {
      const s = panel % 2 ? 1 : -1;
      const aft = panel >= 2;
      const direction = aft ? 1 : -1;
      for (let i = 0; i <= N; i++) {
        const u = i / N;
        const x = s * (3.15 + u * 6.65);
        const wave = t * 2.9 - s * u * 3.5;
        const tension = sin(PI * u);
        // The middle lifts first, the outer earing briefly lags its spar.
        const pull = ease(0.035 + u * 0.08, 0.48 + u * 0.31, f);
        const gather = (i % 2) * (1 - taut) * 0.1;
        const sx = s * 33 * u;
        const sx1 = x + (sx - x) * fan;
        for (let j = 0; j <= M; j++) {
          const v = j / M;
          const scallop = sin(8 * PI * u) ** 2 * sin(PI * u) * ease(.78, 1, v);
          const along = v * (1 - u) - .039 * taut * scallop;
          const camber = sin(v * PI);
          const roof = (3.54 + 1.03 * v + 0.52 * (1 - u) - 0.39 * camber - gather);
          const foldZ = direction * (3.67 + 4.45 * v);
          const waveY = sin(wave + 3.5 * v) * 0.22 + sin(wave * 2.5 - 4.6 * v) * 0.061;
          // Room for the topgallant, the high cross yard and the low bow.
          const high = 18.3 - u * 1.35 + (aft ? -9.24 : 11.2) * along
            - drop * (1.2 * u + (aft ? 0 : along));
          const liftY = pull + (lift - pull) * 0.2;
          const y = roof + (high - roof) * liftY;
          const baseZ = -7 * (1 - u) - 2.3 * u + (aft ? 23.1 : -4.6) * along;
          const slack = sin(PI * pull) * (0.8 * camber + 0.94 * tension);
          // A broad pulse of air starts at the mast, then travels
          // down the battens. Leave the common chord and peak pinned.
          const catchAt = .19 + .41 * u;
          const pulse = sin(PI * ease(catchAt, catchAt + .41, f));
          const flute = sin(PI * 8 * u) ** 2;
          const pressure = (1.32 + 3.04 * tension) * (.52 + .67 * gust);
          const inflate = (taut * (pressure + .38 * flute) + pulse * .97) * camber * (1 - u);
          const flounce = (0.13 * sin(u * PI * 12) ** 2 + 0.06) * (1 - lift);
          points[p++] = sx1 + s * (0.18 * inflate * u + 0.19 * sin(wave) * tension * wind * fan);
          points[p++] = y + inflate - 0.55 * slack - flounce + waveY * (0.3 + 0.7 * fan) * wind * (1 - u) * (0.1 + camber);
          // Clear the steep stern roofs vertically before drawing the
          // trailing hem out over them. The shared yard keeps its time.
          const spread = aft ? combine + v * (trailing - combine) : combine;
          points[p++] = foldZ + (baseZ - foldZ) * spread + inflate * 0.65 + slack * (aft ? 1 - 0.85 * v : 1);
        }
      }
    }

    // Central differences respect the folds. The earing is one point at
    // full extension, so take the chord a stitch inside the corner there.
    const di = stride * 3;
    for (let i = 0, j = 0; j < grid * 3; i++, j += 3) {
      const col = Math.floor(i / stride) % (N + 1);
      const row = i % stride;
      const a = col === 0 ? j : j - di;
      const c = col === N ? j : j + di;
      const q = col === N ? a : j;
      const d = row === 0 ? q : q - 3;
      const e = row === M ? q : q + 3;
      const ax = points[c] - points[a], ay = points[c + 1] - points[a + 1], az = points[c + 2] - points[a + 2];
      const dx = points[e] - points[d], dy = points[e + 1] - points[d + 1], dz = points[e + 2] - points[d + 2];
      const nx = ay * dz - az * dy, ny = az * dx - ax * dz, nz = ax * dy - ay * dx;
      const len = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
      normal[j] = nx * len;
      normal[j + 1] = ny * len;
      normal[j + 2] = nz * len;
    }
    // Bilinear weights on the knot grid transfer both the curl and
    // the hem normals into the appliqué, even with the yard reefed.
    for (let j = 0; j < pins.length; j += 5) {
      const a = pins[j], c = a + di;
      const w = pins[j + 1], x = pins[j + 2], y = pins[j + 3], z = pins[j + 4];
      for (let k = 0; k < 3; k++) {
        points[p] = w * points[a + k] + x * points[c + k] + y * points[a + k + 3] + z * points[c + k + 3];
        normal[p++] = w * normal[a + k] + x * normal[c + k] + y * normal[a + k + 3] + z * normal[c + k + 3];
      }
    }
    needle.dress(points, colors, t, f, wind);
    const dst = pos.array;
    const out = nm.array;
    for (let i = 0, j = 0; i < refs.length; i++, j += 3) {
      const r = refs[i];
      dst[j] = points[r];
      dst[j + 1] = points[r + 1];
      dst[j + 2] = points[r + 2];
      out[j] = normal[r];
      out[j + 1] = normal[r + 1];
      out[j + 2] = normal[r + 2];
    }
    dress(t, f, wind, drop);
    workshop(t, f, wind);
    pos.needsUpdate = nm.needsUpdate = true;
  }
  return sails;
}
