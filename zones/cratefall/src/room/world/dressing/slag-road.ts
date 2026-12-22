import { Rng } from '../../core/util.ts';
import type { Geo } from '../../gfx/geo.ts';
import { T } from '../../gfx/textures.ts';
import { Raw } from '../props.ts';
import { SLAG_SUMPS } from '../slag-runoff.ts';
import type { Terrain } from '../terrain.ts';

export interface HaulSurface { vertices: number[]; indices: number[] }
interface Section { x: number; z: number; nx: number; nz: number; d: number }

/** Pitched freestone flags bedded in cinder. The outer courses fall to cast-iron inlets. */
export function slagRoad(g: Geo, terrain: Terrain, a: Section, b: Section, hw: number, index: number, surface: HaulSurface) {
  const r = new Rng(6814 + index);
  const raw = new Raw(g, false);
  const span = b.d - a.d;
  const inlets = SLAG_SUMPS.filter(s => Math.abs(s.x - a.x) < s.length + span + 1);
  function bed(t: number, off: number) {
    const x = (a.x + a.nx * off) * (1 - t) + (b.x + b.nx * off) * t;
    const z = (a.z + a.nz * off) * (1 - t) + (b.z + b.nz * off) * t;
    const camber = 1 - Math.pow(Math.min(1, Math.abs(off) / hw), 1.6);
    let sink = 0;
    for (const s of inlets) {
      const dx = x - s.x, dz = z - s.z;
      const radius = Math.hypot((dx * s.tx + dz * s.tz) / s.length, (dz * s.tx - dx * s.tz) / 0.98);
      sink = Math.max(sink, 0.021 * Math.max(0, 1 - radius * radius));
    }
    return { x, z, y: terrain.h(x, z) + 0.023 + 0.024 * camber - sink };
  }
  // One walkable skin bridges the narrow mortar joints and the grate slots.
  const first = surface.vertices.length / 3, across = 10;
  for (let k = 0; k <= 2; k++) for (let j = 0; j <= across; j++) {
    const p = bed(k / 2, hw * (2 * j / across - 1));
    surface.vertices.push(p.x, p.y + 0.013, p.z);
    if (j && k) {
      const right = first + k * (across + 1) + j, left = right - 1, near = left - across - 1;
      surface.indices.push(near, left, right, near, right, near + 1);
    }
  }
  for (let row = 0; row < 2; row++) {
    const near = row / 2 + 0.009 / span, far = (row + 1) / 2 - 0.009 / span;
    let start = -hw;
    while (start < hw - 0.001) {
      const gutter = start < -hw + 0.01 || start >= hw - 0.86;
      const width = gutter ? 0.84 : start < -hw + 0.88 && (row + index) % 2 ? 0.74 : r.range(1.24, 1.63);
      let end = Math.min(hw, start + width);
      if (!gutter && end > hw - 1.28) end = hw - 0.84;
      const u = start + 0.019, v = end - 0.019;
      // Replace one complete gutter flag with a socketed grate at each sump.
      const off = (u + v) / 2, first = bed(near, off), last = bed(far, off);
      const inlet = gutter && inlets.some(s => {
        const across = (s.x - first.x) * s.tz - (s.z - first.z) * s.tx;
        const along = (s.x - first.x) * s.tx + (s.z - first.z) * s.tz;
        return Math.abs(across) < 0.38 && along >= -0.009 && along < Math.hypot(last.x - first.x, last.z - first.z) + 0.009;
      });
      if (inlet) {
        const iron = { color: 0x62594a, layer: T.METAL, col: 'none' } as const;
        const at = (t: number, lateral: number): [number, number, number] => {
          const p = bed(t, lateral);
          return [p.x, p.y + 0.013, p.z];
        };
        for (const side of [u + 0.042, v - 0.042]) g.beam(at(near,side),at(far,side),0.084,0.048,iron);
        const count = Math.max(4, Math.round((far - near) * span / 0.145));
        for (let j = 0; j <= count; j++) {
          const t = near + 0.034 / span + (far - near - 0.068 / span) * j / count;
          g.beam(at(t,u + 0.08),at(t,v - 0.08),0.068,0.046,iron);
        }
        start = end;
        continue;
      }
      const chip = r.range(0.022, 0.095);
      const shade = r.range(0.80, 1.14), relief = r.range(0.009, 0.017);
      const tu = r.next(), tv = r.next();
      raw.mat(gutter ? 0x928675 : r.pick([0xb8ad99, 0x9f9382, 0xb6a38b, 0xa99e8d]), T.FREESTONE);
      const top: number[] = [], edge: number[] = [];
      for (const [t, off] of [[near, u + chip], [near + chip / span, u], [far, u],
        [far, v - chip], [far - chip / span, v], [near, v]]) {
        const p = bed(t, off), sx = Math.sign(off - (u + v) / 2), st = Math.sign(t - (near + far) / 2);
        const q = bed(t - st * 0.019 / span, off - sx * 0.019);
        const uv = off * 0.63 + tu, w = t * span * 0.63 + tv;
        top.push(raw.v(q.x, q.y + relief, q.z, 0, 1, 0, uv, w, shade));
        edge.push(raw.v(p.x, p.y - 0.013, p.z, 0, 1, 0, uv, w, shade * 0.68));
      }
      for (let j = 1; j < top.length - 1; j++) raw.tri(top[0], top[j], top[j + 1]);
      for (let j = 0; j < top.length; j++) {
        const k = (j + 1) % top.length;
        raw.quad(top[j], edge[j], edge[k], top[k]);
      }
      start = end;
    }
  }
}
