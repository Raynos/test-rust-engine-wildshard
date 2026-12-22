import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RedFormat, UnsignedByteType, Vector3, Vector4 } from 'three';
import { Rng } from '../../util/rng.ts';
import type { IslandDef } from '../island.ts';
import { roads } from './routes.ts';
import type { Trail } from './routes.ts';

/** Narrowed handcarts on bridges, full-size four wheelers outside the
 * office, at the fields and by the croft. Round off the axle turns. */
function route(pts: Trail['pts']) {
  const path = pts.map(([x, z]) => new Vector3(x, 0, z));
  const n = path.length - 1;
  const ends = path.map((_, i) => path[Math.min(i + 1, n)].clone().sub(path[Math.max(i - 1, 0)]).normalize());
  const curve = [path[0]];
  for (let j = 1; j <= n; j++) {
    const p = path[j - 1], q = path[j], d = p.distanceTo(q);
    const steps = Math.ceil(d / .31);
    for (let i = 1; i <= steps; i++) {
      const t = i / steps, u = 1 - t;
      curve.push(p.clone().lerp(q, t * t * (3 - 2 * t))
        .addScaledVector(ends[j - 1], d * t * u * u).addScaledVector(ends[j], -d * u * t * t));
    }
  }
  return curve;
}

function paint(data: Uint8Array, scale: number, width: number, left: number, north: number, rng: Rng, road: Trail) {
  const curve = route(road.pts);
  const last = curve.length - 1;
  const gauge = road.w < 2.2 ? .73 : road.w > 2.7 ? .869 : .926;
  const phase = rng.range(0, 6.28);
  function press(x: number, z: number, r: number, pressure: number) {
    const u = scale * (x - left) - .5, v = scale * (z - north) - .5;
    const radius = r * scale, r2 = radius * radius;
    for (let j = Math.ceil(v - radius); j <= v + radius; j++) {
      for (let i = Math.ceil(u - radius); i <= u + radius; i++) {
        const radial = ((i - u) ** 2 + (j - v) ** 2) / r2;
        if (radial >= 1) continue;
        const at = j * width + i;
        const fresh = pressure * (1 - radial) ** 2;
        data[at] = Math.max(data[at], Math.round(Math.min(1, fresh) * 255));
      }
    }
  }
  for (const sign of [-1, 1]) {
    let along = 0;
    for (let j = 1; j <= last; j++) {
      const p = curve[j - 1], q = curve[j];
      const d = q.clone().sub(p).normalize();
      const len = q.distanceTo(p), steps = Math.ceil(len * scale);
      const scatter = rng.range(-.51, .51);
      for (let i = 0; i < steps; i++) {
        const s = i * len / steps, t = along + s;
        const bias = Math.sin(phase + t * .71) * .054 + Math.sin(phase + t * 1.37) * .018;
        const axle = bias + gauge * sign;
        const x = p.x + s * d.x + axle * d.z, z = p.z + s * d.z - axle * d.x;
        const pressure = .66 + .21 * Math.sin(t * 1.37 + phase) + .19 * Math.cos(t * 3.473 + sign);
        const load = pressure * Math.min(1, j * .225, (last - j + 1) * .225);
        press(x, z, rng.range(.14, .178), load * rng.range(.84, 1.21));
        press(x, z, rng.range(.33, .51), load * .31);
        if (rng.chance(.41)) press(x + scatter * d.z, z - scatter * d.x, rng.range(.07, .16), load * .36);
      }
      along += len;
    }
  }
}

export interface Tread {
  plate: DataTexture;
  uv: Vector4;
}

/** One cropped R8 imprint per road island. The shoulders of the rut
 * share the underlying gravel, wet patches, normal and shadow. */
export function tread(def: IslandDef): Tread | undefined {
  const paths = roads[def.id]?.filter(path => path.cart);
  if (!paths?.length) return;
  const points = paths.flatMap(path => path.pts);
  const x = points.map(p => p[0]), z = points.map(p => p[1]);
  const left = Math.floor(Math.min(...x)) - 2, north = Math.floor(Math.min(...z)) - 2;
  const dx = Math.ceil(Math.max(...x)) + 2 - left, dz = Math.ceil(Math.max(...z)) + 2 - north;
  const scale = Math.min(24, Math.floor(2048 / Math.max(dx, dz)));
  const width = dx * scale, height = dz * scale;
  const data = new Uint8Array(width * height);
  const rng = new Rng(def.seed * 1879 + 19);
  for (const path of paths) paint(data, scale, width, left, north, rng, path);
  const plate = new DataTexture(data, width, height, RedFormat, UnsignedByteType);
  plate.name = def.id + ' wheel tracks';
  plate.generateMipmaps = true;
  plate.magFilter = LinearFilter;
  plate.minFilter = LinearMipmapLinearFilter;
  plate.needsUpdate = true;
  return { plate, uv: new Vector4(left + def.x, north + def.z, scale / width, scale / height) };
}
