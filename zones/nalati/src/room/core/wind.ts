// One wind (V2-BUILD 7.3): a single function of place and time, written once,
// here, in a small part of GLSL that the shaders compile as it stands and that
// this module turns into JavaScript for the processor, so the two cannot differ.
// No three.js: the weather (src/play/skylife.ts) and the tests use it in node.
//
// The wind blows one way everywhere: a direction that turns slowly, and a base
// strength, both set by the weather each frame. Across it run gust fronts:
// bands about 60 m deep, one every 150 m, travelling downwind at 9 m/s. Each
// front has its own strength, waxes and wanes along its length, and its line
// bends a little, so no two pass a place alike. A gust raises the speed by the
// gust gain (base * (1 + gain * gust)).
//
// The four numbers the shaders get (uniform vec4 uWind) and the clock (uniform
// float uWindT) are the four numbers and the clock the processor evaluates
// with: WindField keeps them rounded to 32-bit floats, as the GPU holds them.
//
//   x  direction east (unit with z)    z  base strength, m/s
//   y  direction south (unit with x)   w  gust gain (0.8 calm, more in a storm)
//
// Readers: grass, trees and banners, cloth, the mane, smoke, rain, dust, the
// eagle, the wind's sound, the clouds; scent through scentFactor() below.

/**
 * The source both sides use. It is held to a part of GLSL that reads the same
 * as JavaScript once the types are dropped: float functions of floats and one
 * vec4 read by component, float locals, arithmetic, and the built-ins named in
 * BUILTINS. transpile() refuses anything else.
 */
export const WIND_FIELD_GLSL = /* glsl */ `
// The strength of the gust front over a place, 0 (none) to 1 (a full gust).
float windGustAt(float x, float z, float t, vec4 W) {
  float s = x * W.x + z * W.y;
  float c = z * W.x - x * W.y;
  float u = s - 9.0 * t;
  float n = floor(u / 150.0);
  float k = u - n * 150.0;
  float bend = 9.0 * sin(c * 0.023 + 6.2831853 * fract(n * 0.7548777));
  float q = (k - 75.0 - bend) / 30.0;
  float shape = (1.0 - smoothstep(0.55, 1.0, q)) * smoothstep(-1.0, 0.15, q);
  float front = 0.6 + 0.4 * (0.5 + 0.5 * sin(6.2831853 * fract(n * 0.618034)));
  float along = 0.7 + 0.3 * sin(c * 0.019 + 6.2831853 * fract(n * 0.381966 + t * 0.004));
  return shape * front * along;
}

// The wind's speed over a place, m/s.
float windSpeedAt(float x, float z, float t, vec4 W) {
  return W.z * (1.0 + W.w * windGustAt(x, z, t, W));
}
`;

/**
 * The shaders' side: the uniforms, the source, and the forms the surfaces call.
 * The marks round it let the gate's probe (tools/gate/checks/wind.mjs) lift it
 * out of a live material's shader and run it as the GPU does.
 */
export const WIND_GLSL = /* glsl */ `
// <one wind>
uniform vec4 uWind;   // xy direction (unit), z base strength m/s, w gust gain
uniform float uWindT; // the wind's clock, s
${WIND_FIELD_GLSL}
float windGust(vec2 xz) { return windGustAt(xz.x, xz.y, uWindT, uWind); }
float windSpeed(vec2 xz) { return windSpeedAt(xz.x, xz.y, uWindT, uWind); }
// the way it blows times its speed, m/s
vec2 windAt(vec2 xz) { return uWind.xy * windSpeed(xz); }
// strength in the units V1's shaders were tuned in (V1 held 0.5, a calm day of 2.5 m/s), capped for the eye
float windLevel(float speed) { return min(speed / 5.0, 1.8); }
// </one wind>
`;

/** m/s that the shaders' old unit of strength stands for (0.5 of it = 2.5 m/s). */
export const WIND_UNIT = 5;
/** Gust fronts travel downwind at this speed, m/s. */
export const FRONT_SPEED = 9;
/** One front every this many metres along the wind. */
export const FRONT_SPACING = 150;

// ---------------------------------------------------------------- the transpile

const BUILTINS: Record<string, (...a: number[]) => number> = {
  sin: Math.sin,
  cos: Math.cos,
  exp: Math.exp,
  sqrt: Math.sqrt,
  abs: Math.abs,
  floor: Math.floor,
  min: Math.min,
  max: Math.max,
  fract: (x) => x - Math.floor(x),
  clamp: (x, a, b) => Math.min(Math.max(x, a), b),
  mix: (a, b, t) => a * (1 - t) + b * t,
  smoothstep: (e0, e1, x) => {
    const t = Math.min(Math.max((x - e0) / (e1 - e0), 0), 1);
    return t * t * (3 - 2 * t);
  },
};

type V4 = { x: number; y: number; z: number; w: number };
type FieldFn = (x: number, z: number, t: number, W: V4) => number;

/**
 * GLSL (the part above) to JavaScript: types dropped, nothing else changed.
 * Every name must be a built-in, a function of the source, one of its
 * parameters or locals; a vec4 may only be read by component. Anything else
 * (a vec2, a swizzle, a loop, a uniform) throws, so the two sides stay one text.
 */
export function transpile(src: string): Record<string, FieldFn> {
  const code = src.replace(/\/\/[^\n]*/g, '');
  const fns: string[] = [];
  const known = new Set<string>(['return', ...Object.keys(BUILTINS)]);
  const js = code
    .replace(/\bfloat\s+(\w+)\s*\(([^)]*)\)/g, (_m, name: string, params: string) => {
      fns.push(name);
      known.add(name);
      const ps = params.split(',').map((p) => {
        const m = /^\s*(float|vec4)\s+(\w+)\s*$/.exec(p);
        if (!m) throw new Error(`wind: parameter "${p.trim()}" of ${name} is not a float or a vec4`);
        known.add(m[2]);
        return m[2];
      });
      return `function ${name}(${ps.join(', ')})`;
    })
    .replace(/\bfloat\s+(\w+)\s*=/g, (_m, name: string) => {
      known.add(name);
      return `const ${name} =`;
    });
  for (const m of js.matchAll(/(\.?)\b([A-Za-z_]\w*)\b/g)) {
    const [, dot, id] = m;
    if (id === 'function' || id === 'const') continue;
    if (dot) {
      if (!/^[xyzw]$/.test(id)) throw new Error(`wind: ".${id}" is not one component of a vec4`);
      continue;
    }
    if (!known.has(id)) throw new Error(`wind: "${id}" is not in the part of GLSL the processor can read`);
  }
  if (/[?[\]]|\+\+|--|\bfor\b|\bwhile\b|\bif\b/.test(js)) throw new Error('wind: no branches, loops or arrays in the field');
  const names = Object.keys(BUILTINS);
  const make = new Function(...names, `"use strict";\n${js}\nreturn { ${fns.join(', ')} };`);
  return make(...names.map((n) => BUILTINS[n])) as Record<string, FieldFn>;
}

const F = transpile(WIND_FIELD_GLSL);
/** The source's functions, as JavaScript. */
export const windGustAt: FieldFn = F.windGustAt;
export const windSpeedAt: FieldFn = F.windSpeedAt;

// ---------------------------------------------------------------- the field

const f32 = Math.fround;

export interface WindVec {
  x: number;
  z: number;
}

/**
 * The wind now. The weather sets it once a frame (set()); everything else
 * reads it. W and t are exactly what the shaders get: the game copies them
 * into uWind and uWindT after the weather's step.
 */
export class WindField {
  /** The uniform's four numbers, as 32-bit floats. */
  readonly W: V4 = { x: 1, y: 0, z: 2.5, w: 0.8 };
  /** The wind's clock, s, as a 32-bit float. */
  t = 0;
  /** The direction it blows, radians (0 = +z, PI/2 = +x), as set. */
  angle = Math.PI / 2;

  /** angle: the way it blows (x = sin, z = cos); base m/s; gain of a full gust; t the clock (s). */
  set(angle: number, base: number, gain: number, t: number): void {
    this.angle = angle;
    this.W.x = f32(Math.sin(angle));
    this.W.y = f32(Math.cos(angle));
    this.W.z = f32(Math.max(0, base));
    this.W.w = f32(Math.max(0, gain));
    this.t = f32(t);
  }

  /** The gust front over (x, z), 0..1. */
  gust(x: number, z: number): number {
    return windGustAt(f32(x), f32(z), this.t, this.W);
  }

  /** The speed over (x, z), m/s. */
  speed(x: number, z: number): number {
    return windSpeedAt(f32(x), f32(z), this.t, this.W);
  }

  /** The wind over (x, z), m/s, the way it blows. */
  at(x: number, z: number, out: WindVec = { x: 0, z: 0 }): WindVec {
    const s = this.speed(x, z);
    out.x = this.W.x * s;
    out.z = this.W.y * s;
    return out;
  }

  /**
   * Scent (V2-BUILD 7.6): how far a smell carries from (fx, fz) to a nose at
   * (tx, tz), as a factor on the still-air distance: 1.6 when the wind blows
   * straight from the one to the other, 0.6 straight the other way, 1 across
   * it or in still air (under 0.5 m/s). The hook for the noticing service
   * (order 7.6), which does not exist yet.
   */
  scentFactor(fx: number, fz: number, tx: number, tz: number): number {
    const dx = tx - fx;
    const dz = tz - fz;
    const d = Math.hypot(dx, dz);
    const s = this.speed(fx, fz);
    if (d < 1e-6 || s < 0.5) return 1;
    const along = (this.W.x * dx + this.W.y * dz) / d; // -1 upwind .. 1 downwind
    const still = Math.min(1, (s - 0.5) / 1.5);
    return 1 + still * (along > 0 ? 0.6 * along : 0.4 * along);
  }
}
