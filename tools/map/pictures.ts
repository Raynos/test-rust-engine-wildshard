// The map's pictures: each kind of zone from straight above, with light from the north-west, as on paper maps.
//
//   cargo run --release -p format --example above -- <folder> <zone.wshard>...
//   node tools/map/pictures.ts <folder> [--big <other folder>]
//
// The first line looks at the zones' files, without a graphics card. This one lights what that found, writes
// `menu/above.webp` in the zone's folder, 512 x 512, and `map.txt` beside it, which has what the map has to know before the pictures are
// there: a colour, the roads inside, how high things stand and where one can stand. `wshard traits` takes that along, and `tables` puts those of all zones together. `--big` leaves 1024 x 1024 PNGs for looking at.
// It needs `cwebp` (brew install webp).
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { encodePng } from '../../packages/sdk/src/png.ts';

const [folder, ...more] = process.argv.slice(2), big = more[0] === '--big' ? more[1] : undefined;
if (!folder) throw new Error('Usage: pictures.ts <folder with *.above> [--big <folder>]');
const zones = process.env.ZONES ?? join(import.meta.dirname, '../../zones'), SIDE = 2048, CELL = 562.5, STEP = CELL / SIDE, SIZE = 512, QUALITY = 88, TOPS = 32;
/** Towards the sun: from the north-west, 40 degrees up. North is -z. */
const SUN = [-0.542, 0.643, -0.542] as const;
/** What the sun and the open sky give, linear. */
const WARM = [1.02, 0.95, 0.82], COOL = [0.44, 0.52, 0.64];
/** Where the middle of the brightness ends up, linear, and how far a zone may be brightened or darkened for it. */
const MIDDLE = 0.17, LEAST = 0.6, MOST = 5;
/** A shadow's edge gets softer over so many metres of height, and ends after so many steps. */
const SOFT = 1.2, REACH = 420;

const linear = Float32Array.from({ length: 256 }, (_, i) => (i / 255) ** 2);
const srgb = (v: number): number => Math.round(255 * Math.min(1, Math.max(0, v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)));
interface Layer { u8: Uint8Array; s8: Int8Array; y: Float32Array }
const layer = (b: Buffer, at: number): Layer => {
  const own = new Uint8Array(b.subarray(at, at + SIDE * SIDE * 12)).buffer;                // it has to begin at a multiple of 4
  return { u8: new Uint8Array(own), s8: new Int8Array(own), y: new Float32Array(own) };
};

/** How much of the sun comes to each column, 0 to 1, from the heights alone. */
function sunOn(height: Float32Array): Float32Array {
  const out = new Float32Array(SIDE * SIDE), long = Math.max(Math.abs(SUN[0]), Math.abs(SUN[2])), dx = SUN[0] / long, dz = SUN[2] / long, up = (SUN[1] / long) * STEP;
  let top = -Infinity;
  for (const y of height) top = Math.max(top, y);
  for (let z = 0; z < SIDE; z++) for (let x = 0; x < SIDE; x++) {
    const at = z * SIDE + x, y0 = height[at]! + 0.15;
    let open = 1;
    for (let k = 1; k < REACH && open > 0; k++) {
      const px = Math.round(x + dx * k), pz = Math.round(z + dz * k), y = y0 + up * k;
      if (px < 0 || pz < 0 || px >= SIDE || pz >= SIDE || y > top) break;
      open = Math.min(open, 1 - (height[pz * SIDE + px]! - y) / SOFT);
    }
    out[at] = Math.min(1, Math.max(0, open));
  }
  return out;
}

/** Linear colours of the picture at full size. */
function light(solid: Layer, clear: Layer): Float32Array {
  const n = SIDE * SIDE, height = new Float32Array(n), out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) height[i] = solid.u8[i * 12 + 7]! & 1 ? solid.y[i * 3 + 2]! : -1e3;
  const sun = sunOn(height);
  const lit = (l: Layer, i: number, shade: number, to: number[]): void => {
    const p = i * 12, x = l.s8[p + 4]! / 127, z = l.s8[p + 5]! / 127, y = Math.sqrt(Math.max(0, 1 - x * x - z * z)), sky = l.u8[p + 6]! / 255, glow = 16 * (l.u8[p + 3]! / 255) ** 2;
    const direct = Math.max(0, x * SUN[0] + y * SUN[1] + z * SUN[2]) * shade, done = (l.u8[p + 7]! & 2) !== 0;
    for (let k = 0; k < 3; k++) {
      const c = linear[l.u8[p + k]!]!, own = Math.min(1, c * glow);
      to[k] = done ? own * (0.75 + 0.25 * shade) : c * (WARM[k]! * direct * 1.25 + COOL[k]! * (0.35 + 0.65 * sky)) + own * 0.5;
    }
  };
  const a = [0, 0, 0], b = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    if (solid.u8[i * 12 + 7]! & 1) lit(solid, i, sun[i]!, a);
    else [a[0], a[1], a[2]] = [0.012, 0.03, 0.055];                                          // nothing down there
    const over = (clear.u8[i * 12 + 7]! & 1) !== 0 && clear.y[i * 3 + 2]! > height[i]!;
    if (over) {
      lit(clear, i, sun[i]!, b);
      for (let k = 0; k < 3; k++) a[k] = a[k]! * 0.45 + b[k]! * 0.55;
    }
    out.set(a, i * 3);
  }
  return out;
}

/** Means of squares of `by` x `by`. */
function smaller(from: Float32Array, side: number, by: number): Float32Array {
  const n = side / by, out = new Float32Array(n * n * 3);
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) for (let k = 0; k < 3; k++) out[(Math.floor(y / by) * n + Math.floor(x / by)) * 3 + k]! += from[(y * side + x) * 3 + k]! / (by * by);
  return out;
}
const brightness = (p: Float32Array, i: number): number => 0.2126 * p[i * 3]! + 0.7152 * p[i * 3 + 1]! + 0.0722 * p[i * 3 + 2]!;

/** All kinds end up about as bright, and nothing is quite black or quite white. */
function print(p: Float32Array): { data: Uint8Array; mean: number[] } {
  const n = p.length / 3, all = Float32Array.from({ length: n }, (_, i) => brightness(p, i)).sort(), by = Math.min(MOST, Math.max(LEAST, MIDDLE / Math.max(1e-4, all[n >> 1]!)));
  const data = new Uint8Array(n * 4), mean = [0, 0, 0];
  for (let i = 0; i < n; i++) {
    const l = brightness(p, i) * by, shown = (l * (1 + l / 2.6)) / (1 + l), k = l > 0 ? (shown * by) / l : 0;
    for (let c = 0; c < 3; c++) {
      const v = Math.min(1, p[i * 3 + c]! * k * 0.96 + 0.006);
      data[i * 4 + c] = srgb(v);
      mean[c]! += v / n;
    }
    data[i * 4 + 3] = 255;
  }
  return { data, mean };
}

/** Leaves out points of a line that lie within `off` metres of what is left. */
function plain(points: [number, number][], off: number): [number, number][] {
  if (points.length < 3) return points;
  const [a, b] = [points[0]!, points.at(-1)!], [dx, dz] = [b[0] - a[0], b[1] - a[1]], long = Math.hypot(dx, dz) || 1;
  let far = 0, at = 0;
  points.forEach((p, i) => { const d = Math.abs((p[0] - a[0]) * dz - (p[1] - a[1]) * dx) / long; if (d > far && i) [far, at] = [d, i]; });
  return far <= off ? [a, b] : [...plain(points.slice(0, at + 1), off).slice(0, -1), ...plain(points.slice(at), off)];
}

type Stand = [number, number] | null;
/** In a wood, where less than half of the squares have clear ground, a level place far over a clear one near by is a tree's top. */
function ground(stands: Stand[]): Stand[] {
  if (stands.filter(Boolean).length > stands.length / 2) return stands;
  return stands.map((s, i) => {
    const x = i % TOPS, z = Math.floor(i / TOPS);
    return s && stands.some((o, k) => o && Math.abs(k % TOPS - x) <= 3 && Math.abs(Math.floor(k / TOPS) - z) <= 3 && o[0] < s[0] - 12) ? null : s;
  });
}

const DIGITS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const work = mkdtempSync(join(tmpdir(), 'above-'));
let bytes = 0;
try {
  if (big) mkdirSync(big, { recursive: true });
  for (const file of readdirSync(folder).filter((f) => f.endsWith('.above')).sort()) {
    const name = file.slice(0, -'.above'.length), raw = readFileSync(join(folder, file)), told = JSON.parse(readFileSync(join(folder, `${name}.json`), 'utf8')) as { routes: { width: number; points: [number, number][] }[]; tops: (number | null)[]; stands: Stand[] };
    if (raw.length !== SIDE * SIDE * 24) throw new Error(`${file} isn't ${SIDE} x ${SIDE} columns in two layers`);
    const whole = light(layer(raw, 0), layer(raw, SIDE * SIDE * 12)), { data, mean } = print(smaller(whole, SIDE, SIDE / SIZE)), png = join(work, `${name}.png`), out = join(zones, name, 'menu', 'above.webp');
    mkdirSync(join(zones, name, 'menu'), { recursive: true });
    writeFileSync(png, encodePng({ data, width: SIZE, height: SIZE }));
    if (big) writeFileSync(join(big, `${name}.png`), encodePng({ data: print(smaller(whole, SIDE, 2)).data, width: 1024, height: 1024 }));
    const run = spawnSync('cwebp', ['-quiet', '-m', '6', '-sharp_yuv', '-q', String(QUALITY), png, '-o', out], { stdio: 'inherit' });
    if (run.status !== 0) throw new Error(`cwebp failed: ${run.error?.message ?? run.status}. It comes with: brew install webp`);
    // Roads as one line for `Path2D`, in metres from the zone's middle; heights in 64 steps, rounded up.
    const roads = told.routes.map((r) => plain(r.points, 0.6).map(([x, z], i) => `${i ? 'L' : 'M'}${Math.round(x)} ${Math.round(z)}`).join('')).join(''), there = told.tops.filter((t) => t !== null), low = Math.floor(Math.min(...there)), step = Math.ceil((Math.max(...there) - low) / 63 * 100) / 100;
    if (told.tops.length !== TOPS * TOPS || told.stands.length !== TOPS * TOPS) throw new Error(`${name}.json has ${told.tops.length} heights`);
    const digit = (t: number): string => DIGITS[Math.min(63, Math.max(0, Math.ceil((t - low) / step)))]!, tops = told.tops.map((t) => (t === null ? '.' : digit(t))).join('');
    const stands = ground(told.stands).map((s) => (s === null ? '..' : digit(s[0]) + DIGITS[s[1]]!)).join('');
    // Which build it shows: tools/world/test/rooms.test.ts compares it, so a map of an older zone doesn't go out.
    const print = join(zones, name, 'fingerprint.json'), build = existsSync(print) ? `build ${createHash('sha256').update(readFileSync(print)).digest('hex').slice(0, 16)}\n` : '';
    writeFileSync(join(zones, name, 'map.txt'), `map 1\ncolour #${mean.map((v) => srgb(v).toString(16).padStart(2, '0')).join('')}\nwide ${Math.max(...told.routes.map((r) => r.width), 0)}\nroads ${roads}\nlow ${low}\nstep ${step}\ntops ${tops}\nstands ${stands}\n${build}`);
    bytes += statSync(out).size;
    console.log(`${name}: ${(statSync(out).size / 1024).toFixed(0)} KB, road ${roads.length} letters, ${low} m to ${Math.max(...there)} m`);
  }
} finally { rmSync(work, { recursive: true, force: true }); }
console.log(`all: ${(bytes / 1024).toFixed(0)} KB`);
if (bytes > 1e6) throw new Error('The pictures are over 1 MB together. Lower QUALITY');
