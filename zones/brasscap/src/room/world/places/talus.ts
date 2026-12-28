// A sloping bed of gravel, from the fracture in the cliff to the level wash.
// Each cross-section runs down the fall line. Both the collision skin and the
// resting angles of the loose stones come from the same triangles as the dirt.
import { Matrix4, Vector3 } from 'three';
import { Rng } from '../../core/noise.ts';
import type { Col, MeshBuilder } from '../../chars/build.ts';
import type { Dresser } from '../dress.ts';
import { slopeColour, talusBlock, weather } from '../props/talus-block.ts';
import type { Style } from '../props/talus-block.ts';
import type { V3 } from '../props/joinery.ts';

type Section = [rim: V3, foot: V3];
type Seat = { p: Vector3; normal: Vector3; across: Vector3 };

/**
 * How far down a bank a stone comes to rest that was let go at `v`: on to where the slope (the upright part of its normal,
 * at each v) is one a stone will lie on, and at the furthest to the toe. (Boulders the size of a cart clung to a face of
 * seventy-five degrees.)
 */
export function restingAt(v: number, upright: (v: number) => number): number {
  while (v < 0.82 && upright(v) < 0.6) v += 0.02;
  return v;
}

/**
 * The rounded normal at each corner of a bank, by the faces that meet there: the ground's material asks it what is rock
 * and what is sand (base/mat.ts). (Every corner said "level" once, so a face as steep as a cliff was painted as flat
 * sand, seen edge on: a pale smooth sheet between good rock on both sides.)
 */
export function lieOf(points: readonly Vector3[], faces: readonly number[]): Int8Array {
  const sum = points.map(() => new Vector3());
  for (let i = 0; i < faces.length; i += 3) {
    const [a, b, c] = [faces[i]!, faces[i + 1]!, faces[i + 2]!];
    const n = points[b]!.clone().sub(points[a]!).cross(points[c]!.clone().sub(points[a]!));
    if (n.y < 0) n.negate();
    for (const k of [a, b, c]) sum[k]!.add(n);
  }
  return new Int8Array(sum.flatMap((n) => [...n.normalize().multiplyScalar(127).toArray().map(Math.round), 4]));
}

export function bank(d: Dresser, sections: Section[], seed: number) {
  const r = new Rng(seed);
  const h = (x: number, z: number) => d.ground.heightAt(x, z);
  const rows = 5;
  const n = sections.length;
  const points: Vector3[] = [];
  const faces: number[] = [];
  for (let j = 0; j <= rows; j++) {
    for (const [rim, foot] of sections) {
      const a = new Vector3(...rim), b = new Vector3(...foot);
      const t = j / rows;
      const p = a.lerp(b, t);
      // A shallow hollow across the middle, easing into the flatter toe.
      p.y -= Math.sin(t * Math.PI) * ((rim[1] - foot[1]) * 0.105 + 0.42 * r.next());
      p.z += Math.sin(t * Math.PI) * 1.15;
      if (j === rows - 1) {
        p.y = foot[1] + (rim[1] - foot[1]) * 0.044;
        p.z += 0.26;
      }
      if (j === rows) p.z += 1.9;
      const i = points.push(p) - 1;
      if (i >= n && i % n) faces.push(i - n - 1, i - 1, i - n, i, i - n, i - 1);
    }
  }
  // Lay the floor's own map across the fan, with less open sky up under the
  // scarp. Match the four baked attributes along the toe (ambient, shine,
  // soil type, tone).
  const pos = new Float32Array(points.flatMap(p => p.toArray()));
  const att = new Uint8Array(points.length * 4);
  const index = new Uint32Array(faces);
  const sn = lieOf(points, faces);
  for (let i = 0; i < points.length; i++) {
    const t = Math.floor(i / n) / rows;
    att.set([Math.round(174 + t * 61), 21, 0, 112], i * 4);
    // (the toe feathers into level sand)
    if (t === 1) sn.set([0, 127, 0, 4], i * 4);
  }
  d.aprons.push({ pos, att, sn, index });
  d.physics.addTrimesh(pos, index);

  // u is a fractional section number, v runs from 0 at the rim to 1 in the wash.
  function seat(u: number, v: number): Seat {
    const x = Math.floor(u), z = Math.floor(v * rows);
    let s = u - x, t = v * rows - z;
    const i = x + z * n;
    const flip = s + t > 1;
    if (flip) { s = 1 - s; t = 1 - t; }
    const a = points[flip ? i + n + 1 : i]!;
    const across = points[flip ? i + n : i + 1]!.clone().sub(a);
    const down = points[flip ? i + 1 : i + n]!.clone().sub(a);
    const p = a.clone().addScaledVector(across, s).addScaledVector(down, t);
    const normal = down.cross(across).normalize();
    return { p, normal, across: across.normalize().multiplyScalar(flip ? -1 : 1) };
  }

  function stone(u: number, v: number, yaw: number, size: number, style: Style): void {
    const col = slopeColour(seat(u, 0).p.y);
    function lay(x: number, on: number, width: number, shape: Style, main: boolean) {
      const t = restingAt(on, (v) => seat(x, v).normal.y);
      const { p, normal, across } = seat(x, t);
      // The toe feathers into the baked wash. Once the stone is on the
      // wash, follow that ground instead of the buried lip of the apron.
      const floor = gravelHeight(h, p.x, p.z);
      const washed = t >= 0.74 && floor > p.y && floor - p.y < 1.25;
      if (washed) {
        const steep = h(p.x, p.z - 1) - h(p.x, p.z + 1) > 3;
        p.y = Math.min(floor - 0.09, p.y + (steep ? 0.12 : 1.25));
        normal.set(0, 1, 0);
      }
      const up = normal.clone().lerp(new Vector3(0, 1, 0), main ? 0.55 : 0.12).normalize();
      const forward = across.cross(up).normalize();
      const side = up.clone().cross(forward);
      const xf = new Matrix4().makeBasis(side, up, forward).setPosition(p.clone().addScaledVector(normal, -width * 0.12));
      const piece = r.int(1, 999999);
      const turn = main && shape !== 'boulder' ? yaw - new Rng(piece).range(0, 6.3) : r.range(-3, 3);
      const high = width * (shape === 'slab' ? 0.54 : r.range(0.64, 1));
      const depth = width * r.range(0.56, 0.91);
      const colour = weather(col, r, main);
      d.place(p.x, p.z, 0, m => {
        m.setMatrix(xf).rotate(r.range(-0.27, 0.23), turn, r.range(-0.42, 0.4));
        placeRock(d, m, p, piece, shape, width, high, depth, colour, main, washed);
      }, p.y);
    }
    lay(u, v, size, style, true);
    d.far(75, () => {
      for (let j = 0; j < 37; j++) {
        const t = j < 4 ? r.range(0.42, 0.73) : r.range(0.7, 0.96);
        const spread = r.range(-0.53, 0.53) * (t + 0.08);
        const width = j < 12 ? r.range(0.28, 0.52) : r.range(0.09, 0.29);
        lay(u + spread, t, width, r.chance(0.29) ? 'block' : 'boulder', false);
      }
    });
  }
  return { seat, stone };
}

function placeRock(d: Dresser, m: MeshBuilder, centre: Vector3, piece: number, style: Style,
  r: number, high: number, depth: number, colour: Col, main: boolean, onTerrain: boolean): void {
  const start = m.pos.length;
  // Pin the buried corners below the downhill side as well. The placed
  // aprons use their own triangles, independent of the ground height map.
  const pin = (pos: number[], from: number): void => {
    for (let i = from; i < pos.length; i += 3) {
      if (pos[i + 1]! < centre.y - high * 0.1) {
        pos[i + 1] = Math.min(pos[i + 1]!, d.ground.heightAt(pos[i]!, pos[i + 2]!) - 0.16 * r);
      }
    }
  };
  talusBlock(m, piece, style, r, high, depth, colour, main, onTerrain ? pin : undefined);
  if (main || r > 0.54) {
    const hull = m.pos.slice(start).map((v, i) => v - centre.getComponent(i % 3));
    d.physics.addHull(centre, new Float32Array(hull));
  }
}

type Fracture = [x: number, z: number, toeX: number, toeZ: number, strike: number, radius: number, style: Style, dustDepth?: number];

/** A fracture in an existing slope. The big blocks follow the bedding plane
 * with a little pitch; the smaller stones have rolled and turned in the wash. */
export function rubble(d: Dresser, seed: number, runs: Fracture[]): void {
  const rng = new Rng(seed);
  const h = (x: number, z: number) => d.ground.heightAt(x, z);
  for (const [x, z, tx, tz, strike, size, style, dustDepth = 0] of runs) {
    const dx = tx - x, dz = tz - z;
    const w = Math.hypot(dx, dz);
    const col = slopeColour(h(x, z) + rng.range(3, 18));
    const stone = (px: number, pz: number, r: number, shape: Style, main = false): void => {
      // The height map rounds a steep corner across a whole two-metre
      // cell. Seat gravel on the lower of the two possible diagonals.
      const y = main ? h(px, pz) : gravelHeight(h, px, pz);
      if (y > h(tx, tz) + (main ? 4.5 : 1.14)) return;
      const high = r * (shape === 'slab' ? 0.52 : rng.range(0.64, 0.94));
      const colour = weather(col, rng, main);
      const depth = r * rng.range(0.58, 0.87);
      // World's block has its own random turn. Leave it on the gravel,
      // but align a large broken face with the seam it came from.
      const piece = rng.int(1, 999999);
      const yaw = main && shape !== 'boulder' ? strike - new Rng(piece).range(0, 6.3) : rng.range(-3, 3);
      d.place(px, pz, 0, m => {
        m.rotate(0, strike, 0).rotate(main ? rng.range(0.12, 0.37) : rng.range(-0.36, 0.36), yaw - strike, rng.range(-0.38, 0.38));
        placeRock(d, m, new Vector3(px, y, pz), piece, shape, r, high, depth, colour, main, true);
      }, y - high * (main ? 0.21 : 0.09) - (main ? 0 : dustDepth));
    };
    stone(x, z, size, style, true);
    d.far(75, () => {
      for (let i = 0; i < 40; i++) {
        const t = i < 8 ? rng.range(0.28, 0.64) : rng.range(0.41, 1.24);
        const spread = rng.range(-1, 1) * size * (0.84 + t * 0.7);
        const r = i < 8 ? rng.range(0.27, 0.56) : rng.range(0.11, 0.31);
        stone(x + dx * t - dz * spread / w, z + dz * t + dx * spread / w,
          r * (1.12 - 0.26 * t), rng.chance(0.26) ? 'block' : 'boulder');
      }
    });
  }
}

function gravelHeight(h: (x: number, z: number) => number, x: number, z: number): number {
  const a = 2 * Math.floor(x / 2), b = 2 * Math.floor(z / 2);
  const u = (x - a) / 2, v = (z - b) / 2;
  const aa = h(a, b), ab = h(a, b + 2), ba = h(a + 2, b), bb = h(a + 2, b + 2);
  const twist = aa - ab - ba + bb;
  return aa + u * (ba - aa) + v * (ab - aa) + twist * (twist > 0 ? Math.max(0, u + v - 1) : Math.min(u, v));
}
