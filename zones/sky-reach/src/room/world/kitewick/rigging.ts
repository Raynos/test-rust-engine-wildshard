import type { Vector3 } from 'three';
import { hexRgb, KIND } from '../../util/meshBuilder.ts';
import type { Kind, MeshBuilder } from '../../util/meshBuilder.ts';
import { PI, P, V, ease, TAU } from './craft.ts';
import type { RigPose } from './craft.ts';
import { detail } from '../artDistance.ts';

const { sin, cos } = Math;
type Run = { start: number; a: Vector3; b: Vector3; n: number; sides: number; radius: number; drop: number; bound: boolean };
type Pennant = { start: number; tip: Vector3; side: number; span: number; width: number; phase: number; n: number; center: boolean; vane: boolean };

/**
 * The yards and the line ends use actual seam coordinates each frame.
 * Reuse the canvas buffer. One draw includes all moving timber, rope
 * and pennants, leaving static blocks and cleats with the buildings.
 */
export function rigging(b: MeshBuilder, index: (panel: number, u: number, v: number) => number) {
  const knots: Array<{ i: number; point: Vector3 }> = [];
  const lines: Run[] = [];
  const pennants: Pennant[] = [];

  function vertex(color: number, kind: Kind, shade: number, cloth = false): void {
    const [r, g, bl] = hexRgb(color);
    b.rawVertex(0, 0, 0, 0, 1, 0, r, g, bl, shade, kind, 0, 0, cloth ? 0.57 : 0, undefined, cloth ? 16 : 0);
  }

  function rope(a: Vector3, c: Vector3, radius: number, drop: number, bound = false): void {
    const sides = radius > 0.08 ? 6 : 4;
    const n = bound ? 5 : 7;
    lines.push({ start: b.vertexCount, a, b: c, n, sides, radius, drop, bound });
    for (let i = 0; i <= n; i++) {
      const end = (bound && (i === 0 || i === n)) || i === 1 || i === n - 1;
      const base = b.vertexCount;
      for (let j = 0; j < sides; j++) {
        vertex(end ? P.gold : radius > 0.08 ? P.oil : P.oak, end ? KIND.metal : KIND.plain, j < 2 ? 0.88 : 1);
        if (i === 0) continue;
        const p = base + j, q = base + (j + 1) % sides;
        b.rawTri(p - sides, q - sides, p);
        b.rawTri(p, q - sides, q);
      }
    }
  }

  function streamer(tip: Vector3, side: number, span: number, width: number, phase: number, center: boolean): void {
    const vane = span < 5;
    const n = vane ? 9 : 30;
    pennants.push({ start: b.vertexCount, tip, side, span, width, phase, n, center, vane });
    for (let i = 0; i <= n; i++) {
      const base = b.vertexCount;
      const color = vane ? (i === 5 ? P.ivory : P.gold) : [2, 4, 21, 25].includes(i) ? P.ivory : i === 24 || i === 5 ? P.gold : P.red;
      for (let j = 0; j < 3; j++) {
        vertex(j === 0 && i < n ? P.brick : color, KIND.plain, j === 1 ? 1 : 0.91, true);
      }
      if (i === 0) continue;
      for (let j = 0; j < 2; j++) {
        const p = base + j;
        b.rawTri(p - 3, p - 2, p);
        b.rawTri(p, p - 2, p + 1);
      }
    }
  }

  const head = V(0, 0, -11.6);
  const beak = V(0, 3.48, 17.47);
  for (let panel = 0; panel < 4; panel++) {
    const s = panel % 2 ? 1 : -1;
    const d = panel >= 2 ? 1 : -1;
    const knot = (u: number, v: number) => {
      const point = V(0, 0, 0);
      knots.push({ i: index(panel, u, v), point });
      return point;
    };
    const center = knot(0, 0), peak = knot(0, 1), luff = knot(1, 1), tip = knot(1, 0);
    const shoulder = knot(0.5, 0);
    const foot = V(s * 9.65, 3.44, d * 4.05);
    const brace = detail(b, 'throughMid');
    rope(center, shoulder, 0.104, 0);
    rope(shoulder, tip, 0.094, 0);
    rope(tip, luff, 0.09, 0);
    // The line remains under tension between the reinforced corners
    // while the mouths of the eight scallops fill with air.
    let clew = peak;
    for (let i = 1; i <= 8; i++) {
      const next = i === 8 ? luff : knot(i / 8, 1);
      rope(clew, next, .072, 0, true);
      if (i % 2 === 0 && i !== 8) {
        streamer(next, s, (i === 4 ? 3.1 : 2.35) * (d < 0 ? .82 : 1), .54, 4.7 * i + s * d, d > 0);
      }
      clew = next;
    }
    rope(peak, center, 0.11, 0);
    rope(peak, d < 0 ? head : beak, 0.07, 0.07);
    rope(foot, shoulder, 0.057, 0.31);
    brace();
    // A line paid out by each drum as the tips sweep past the rail.
    rope(V(s * 24.39, 2.85, d * 2.76), tip, 0.072, 0.38);
    if (panel >= 2) {
      streamer(peak, s, s === 1 ? 17.6 : 13.2, 1.46, s * 1.48, true);
      streamer(tip, s, s === 1 ? 14.5 : 16.5, 1.24, s * 2.13, false);
    } else {
      streamer(tip, s, 8.9, 0.57, s * 2.13 + 1.5, false);
    }
  }

  const a = V(0, 0, 0), c = V(0, 0, 0), d = V(0, 0, 0), x = V(0, 0, 0), z = V(0, 0, 0);
  const up = V(0, 1, 0), forward = V(0, 0, 1);
  const sn = new Float32Array(12), cs = new Float32Array(12);
  for (let j = 0; j < 12; j++) {
    sn[j] = sin(j * TAU / 12);
    cs[j] = cos(j * TAU / 12);
  }

  return (points: Float32Array, pos: Float32Array, normal: Float32Array): RigPose => (time, f, wind, drop = 0) => {
    for (const k of knots) {
      k.point.fromArray(points, k.i);
      k.point.y -= 0.038;
    }
    head.y = 17.13 + (11.76 - drop) * ease(0, 0.48, f);
    for (const line of lines) {
      const { sides, n, radius } = line;
      let offset = line.start * 3;
      a.copy(line.a);
      c.copy(line.b);
      d.subVectors(c, a);
      const length = d.length();
      if (length > 1e-5) d.multiplyScalar(1 / length);
      else d.copy(up);
      x.crossVectors(d, Math.abs(d.y) < 0.98 ? up : forward).normalize();
      z.crossVectors(d, x);
      const sag = line.drop * Math.min(1, length * 0.29) * (1.08 - 0.5 * f);
      for (let i = 0; i <= n; i++) {
        const u = Math.min(i, n - i);
        const t = line.bound ? (i <= 2 ? 0 : 1) + (i <= 2 ? 1 : -1) * u * .036 : i / n;
        const ox = a.x + t * (c.x - a.x);
        const oy = a.y + t * (c.y - a.y) - 4 * sag * t * (1 - t);
        const oz = a.z + t * (c.z - a.z);
        const r = (line.bound && u < 2 ? 2.43 : u === 0 ? 1.44 : 1) * Math.min(radius, length);
        for (let j = 0; j < 12; j += 12 / sides) {
          const nx = x.x * cs[j] + z.x * sn[j], ny = x.y * cs[j] + z.y * sn[j], nz = x.z * cs[j] + z.z * sn[j];
          pos[offset] = ox + nx * r;
          pos[offset + 1] = oy + ny * r;
          pos[offset + 2] = oz + nz * r;
          normal[offset] = nx;
          normal[offset + 1] = ny;
          normal[offset + 2] = nz;
          offset += 3;
        }
      }
    }
    for (const p of pennants) {
      const { tip, n, side, center, phase, vane } = p;
      let offset = 3 * p.start;
      const spread = ease(center ? 0.59 : 0.41, 0.96, f);
      const scale = 0.17 + spread * 0.83;
      const length = p.span * spread;
      // The wind turns the streamers along the outer spar. Keep their
      // sweep in the vertical plane, inside the shipping channel.
      const sweep = center ? 0 : PI - (p.width < 1 ? .61 : .29) * ease(.38, .803, wind);
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const wave = 3.85 * time - t * 9 + phase;
        const flutter = sin(wave * 1.87 - 2.4 * t);
        // The little ribbons stream away from the sail on short
        // swivels. At rest their tails hang below the cuff.
        const dx = vane ? .35 * t : center ? 6.2 * t : 1.18 * sin(PI * t) + t * 1.19;
        const fx = tip.x + side * (spread * dx + 0.71 * sin(wave) * wind * t * scale);
        const fy = vane ? tip.y - (.93 + .64 * (1 - spread)) * t
          + t * wind * scale * (.43 * sin(wave + 2.14) + .15 * flutter) : tip.y - (1 - spread) * t * 1.18 + (center ? 1.28 : -2.3 + length * sin(sweep)) * t * spread
          + (1.38 * sin(wave + 2.14) + 0.28 * flutter) * t * wind * scale;
        const fz = tip.z + length * t * (vane ? (center ? .96 : -.96) : cos(sweep)) + t * 0.26 * (1 - spread) * (0.6 + sin(wave + 1.63));
        const roll = (center ? 0.42 : 1.12) + t * (1.42 * sin(phase + 4.5 * t + 2.9 * time) + 0.35 * flutter) * wind;
        const nx = sin(roll), ny = cos(roll);
        const width = 0.5 * p.width * scale * (0.34 + 0.69 * ease(0, 0.24, t) - 0.47 * ease(0.8, 1, t));
        const notch = ease(vane ? .7 : .87, 1, t) * (vane ? .55 * (center ? 1 : -1) : 1.24) * scale;
        for (let j = -1; j <= 1; j++) {
          pos[offset] = fx + j * ny * width;
          pos[offset + 1] = fy - j * nx * width + (j === 0 ? 0.12 * width : 0);
          pos[offset + 2] = fz - (j === 0 ? notch : 0);
          normal[offset] = nx;
          normal[offset + 1] = ny;
          normal[offset + 2] = -0.21 * sin(wave);
          offset += 3;
        }
      }
    }
  };
}
