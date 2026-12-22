// Camp fires, from the room's src/render/firebed.ts: twisting tongues rooted between the timbers, and sparks. Its thin smoke is left out.
import { BufferAttribute, BufferGeometry, type Texture } from 'three';
import { surface, wgsl, type SurfaceMaterial } from '@engine2/sdk';
import { WIND, f } from './common.ts';
import { flameGeometry } from '../src/room/render/firebed.ts';

const lean = `vec2f(${f(WIND.x * (0.2 + 0.8 * WIND.gust))}, ${f(WIND.z * (0.2 + 0.8 * WIND.gust))})`;
/** `aFlame`: how high up its own tongue, its phase, its speed, and what it is: 0 tongue, 1 core, 2 spark (then 2 + how high it flies / 10). */
export const fire = wgsl({
  name: 'dunes_fire', textures: ['noise'], extra: ['aFlame'], maxOffset: 2,
  code: /* wgsl */ `
fn move_dunes_fire(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f {
  let h = v.extra.x; let phase = v.extra.y + v.time * v.extra.z; let kind = v.extra.w; let wind = ${lean};
  if (kind < 1.5) { let w = phase - 7.6 * h; let turn = vec2f(sin(w) + 0.47 * cos(w * 1.65), cos(w * 0.73 + v.extra.y)); let grow = 0.18 * sin(phase * 0.78) + 0.13 * cos(phase * 1.27) + 0.11 * sin(phase * 0.43); let o = turn * (0.014 + 0.059 * h) + wind * h * h * 0.4; return vec3f(o.x, h * 0.75 * grow, o.y); }
  let life = fract(v.time * v.extra.z + 0.11 * v.extra.y); let rise = (1.0 - (1.0 - life) * (1.0 - life)) * (kind - 2.0) * 10.0; let o = wind * rise * (0.17 + life * life * 0.35) + life * vec2f(0.18 * sin(phase * 11.0), 0.25 * cos(phase * 7.0)); return vec3f(o.x, rise, o.y) * min(1.0, 1.9 / max(0.01, length(vec3f(o.x, rise, o.y))));
}
fn surface_dunes_fire(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {
  let h = p.extra.x; let kind = p.extra.w; let phase = p.extra.y + p.time * p.extra.z; var heat = 0.0; var a = 0.0;
  let r = mat3x2f(vec2f(0.53, 0.0), vec2f(0.0, 0.49), vec2f(0.53, 0.0)); let uv = r * p.pos - vec2f(0.0, 0.71 * p.time); let dx = r * p.ddx_pos; let dy = r * p.ddy_pos;
  let curl = ws_tex(m, $noise, uv * 1.46, dx * 1.46, dy * 1.46).rg; let cut = ws_tex(m, $noise, uv * 1.77 + curl * 0.32, dx * 1.77, dy * 1.77).r;
  if (kind < 1.5) {
    heat = clamp((1.0 - h) * 0.7 + 0.35 * kind - 0.12 * sin(phase - 7.6 * h), 0.0, 1.0); a = (0.54 + 0.24 * kind) * smoothstep(0.01, 0.12, h) * (1.0 - smoothstep(0.49, 1.0, h));
    a *= (1.0 - smoothstep(0.36, 0.96, h + (cut - 0.45) * 1.35)) * smoothstep(-0.38, 0.45, dot(p.nrm, p.view)) * smoothstep(0.17, 0.46, cut);
  } else { let life = fract(p.time * p.extra.z + 0.11 * p.extra.y); heat = (1.0 - life) * 0.91; a = 1.56 * smoothstep(0.05, 0.18, life) * (1.0 - smoothstep(0.45, 1.0, life)); }
  heat = clamp(heat + 0.45 * (curl.x - 0.5) + 0.63 * (cut - 0.5), 0.0, 1.0); a *= 1.0 - smoothstep(65.0, 95.0, p.dist);
  let c = mix(mix(vec3f(0.63, 0.043, 0.006), vec3f(1.42, 0.37, 0.025), smoothstep(0.07, 0.55, heat)), vec3f(2.12, 1.37, 0.52), smoothstep(0.59, 1.0, heat));
  var s: Surface; s.color = c; s.alpha = clamp(a, 0.0, 1.0); s.nrm = p.nrm; s.rough = 1.0; s.glow = vec3f(0.0); s.metal = 0.0; s.lit = 1.0; return s;
}`,
});
export const fireMaterial = (noise: Texture): SurfaceMaterial => surface(fire, { noise } as any, { name: 'flames', alpha: 'add', side: 'double' });

/** The room's flame, standing as it would without its dance. */
export function flames(): BufferGeometry {
  const from = flameGeometry(), P = from.getAttribute('position'), T = from.getAttribute('aStem'), Q = from.getAttribute('aSeed'), pos: number[] = [], extra: number[] = [], nrm: number[] = [], of = new Map<number, number>(), index: number[] = [];
  const point = (i: number): number => {
    let k = of.get(i); if (k !== undefined) return k; of.set(i, (k = of.size)); const kind = Q.getZ(i), h = P.getY(i), x = P.getX(i), z = P.getZ(i);
    if (kind < 1.5) {
      const rad = T.getW(i) * Math.pow(Math.max(0, 1 - h), 0.83) * (0.54 + 0.46 * Math.min(1, h / 0.18)), a = 2 * h, ex = x, ez = z * 0.72, l = Math.hypot(ex, 0.12, ez);
      pos.push(T.getX(i) * (1 - 0.72 * h) + (Math.cos(a) * ex - Math.sin(a) * ez) * rad, 0.11 + h * T.getZ(i), T.getY(i) * (1 - 0.72 * h) + (Math.sin(a) * ex + Math.cos(a) * ez) * rad); nrm.push(ex / l, 0.12 / l, ez / l);
      extra.push(h, Q.getX(i) % 62.83, Q.getY(i), kind);
    } else { pos.push(T.getX(i) + x * T.getW(i), 0.16 + h * 0.033, T.getY(i) + z * T.getW(i)); nrm.push(0, 1, 0); extra.push(0, Q.getX(i), Q.getY(i), 2 + T.getZ(i) / 10); }
    return k;
  };
  const I = from.index!; for (let t = 0; t < I.count; t += 3) if (Q.getZ(I.getX(t)) < 2.5) for (let c = 0; c < 3; c++) index.push(point(I.getX(t + c)));
  const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(Float32Array.from(pos), 3)); g.setAttribute('normal', new BufferAttribute(Float32Array.from(nrm), 3)); g.setAttribute('aFlame', new BufferAttribute(Float32Array.from(extra), 4)); g.setIndex(index); g.name = 'flames'; return g;
}
