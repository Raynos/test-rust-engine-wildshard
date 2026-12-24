import type { LevelCtx } from './ctx.ts';
import { mul, rgb } from './geo.ts';
import { WORLD_HALF as H } from '../core/constants.ts';

/** Metres that each block stays inside its house: upper floors stand back by up to 0.9 m. And below its roof. */
const INSIDE = 1, UNDER_ROOF = 0.4;
/** The largest blocks of a level stand at every distance; the others leave with the floors (geo.ts CITY). */
const KEEP = 26;
/** Lit windows: most are warm, the others have a colour of the level's signs. */
const WARM = [rgb(0xffc978), rgb(0xffb050), rgb(0xffe0b0)], WARM_SHARE = 0.7, LIT = 1.3, ROW = 1.5;

/**
 * What is left of a level once its houses have left: a plain block in each house, so nobody sees it near by. From
 * outside only the outer 60 m of a level show, and the towers behind; of the level under the open sky all shows. The light
 * of the signs is on the blocks, as on every wall, and the sides that show from outside have a few rows of lit windows.
 */
export function silhouette(c: LevelCtx): void {
  if (c.g.hidden) return;
  // What stands on the street and is as large as a house.
  const houses = c.colliders.filter((b) => b.y - b.hy < c.y0 + 1 && b.hy >= 3 && Math.min(b.hx, b.hz) >= 3);
  const covers = (a: typeof houses[0], b: typeof houses[0]): boolean => a.rotY === 0 && b.rotY === 0 && a.hy >= b.hy - 0.1 && Math.abs(a.x - b.x) + b.hx <= a.hx + 0.1 && Math.abs(a.z - b.z) + b.hz <= a.hz + 0.1;
  const shown: { size: number; lay: (from: (build: () => void) => void) => void }[] = [];
  houses.forEach((b, n) => {
    if (houses.some((a, k) => k !== n && covers(a, b) && !(covers(b, a) && k > n))) return;
    const deep = H - Math.max(Math.abs(b.x) + b.hx, Math.abs(b.z) + b.hz), h = Math.min(c.y1, b.y + b.hy) - c.y0 - UNDER_ROOF;
    if (c.level < 9 && deep > 60 && h < 33) return;
    const paint = c.theme.walls[n % c.theme.walls.length];
    shown.push({ size: Math.max(b.hx, b.hz) * h * (h >= 33 ? 3 : 1), lay: (from) => {
    from(() => c.g.box('facade', b.x, c.y0 + h / 2, b.z, (b.hx - INSIDE) * 2, h, (b.hz - INSIDE) * 2, paint, { rotY: b.rotY, params: [1 + n % 900, c.theme.litFrac, 0, 0], v0: c.y0, skip: 32 }));
    const cs = Math.cos(b.rotY), sn = Math.sin(b.rotY), tower = h >= 33;
    for (const [side, [lx, lz]] of [[1, 0], [-1, 0], [0, 1], [0, -1]].entries()) {
      const nx = lx * cs + lz * sn, nz = lz * cs - lx * sn, out = lx ? b.hx : b.hz, wide = ((lx ? b.hz : b.hx) - INSIDE) * 2;
      // Metres from the zone's middle towards the border that this side looks at.
      const to = nx * b.x + nz * b.z + out;
      if (!tower && to < (c.level < 9 ? H - 60 : 0)) continue;
      for (let k = 0, rows = tower ? 4 : h > 12 && c.level < 9 ? 2 : 1; k < rows; k++) {
        const luck = (v: number): number => { const t = Math.sin(n * 12.9898 + side * 78.233 + k * 37.719 + v * 4.581) * 43758.5453; return t - Math.floor(t); };
        const w = Math.min(wide - 0.4, wide * (0.3 + 0.4 * luck(0))), along = (luck(1) - 0.5) * (wide - w - 0.4), y = c.y0 + Math.min(h - ROW, 2.5 + Math.floor(((k + luck(2)) / rows) * (h / 3)) * 3);
        if (w < 1 || y < c.y0 + 1) continue;
        const x = b.x + nx * (out - INSIDE + 0.05) + nz * along, z = b.z + nz * (out - INSIDE + 0.05) - nx * along, dx = (nz * w) / 2, dz = (-nx * w) / 2;
        const color = luck(3) < WARM_SHARE ? WARM[Math.floor(luck(4) * WARM.length)] : c.theme.neon[Math.floor(luck(4) * c.theme.neon.length)][0];
        from(() => c.g.quad('solid', [x - dx, y - ROW / 2, z - dz], [x + dx, y - ROW / 2, z + dz], [x + dx, y + ROW / 2, z + dz], [x - dx, y + ROW / 2, z - dz], mul(color, 0.5), 0, undefined, [LIT, 0, 0, 0]));
      }
    }
    } });
  });
  shown.sort((p, q) => q.size - p.size).forEach(({ lay }, k) => lay((build) => (k < KEEP ? c.g.always(build) : c.g.stay(build))));
}
