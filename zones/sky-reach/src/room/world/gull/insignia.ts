import { SIDES } from '../kitewick/craft.ts';

export type Point = [number, number];
export interface Scrap {
  dye: number;
  edge: Point[];
}

export const ivory = 0xffedbe;
export const gold = 0xffb541;
export const wine = 0x892435;
export const pitch = 0x352338;

/** Flat pattern, from x = -1 to 1, y pointing up. The Gull breaks a
 * setting sun with its wings, dropping an ember into the wind below. */
export function insignia(): Scrap[] {
  const pieces: Scrap[] = [];
  const cut = (dye: number, ...edge: Point[]) => { pieces.push({ dye, edge }); };
  const disk = (r: number, y: number) => Array.from({ length: 16 }, (_, i): Point => {
    const a = (i - 0.5) * Math.PI / 8;
    return [r * Math.cos(a), y + r * Math.sin(a)];
  });
  cut(gold, ...disk(0.319, 0.055));
  cut(pitch, ...disk(0.254, 0.055));
  for (const s of SIDES) {
    const wing = (dye: number, ...edge: Point[]) => cut(dye, ...edge.map(([x, y]): Point => [x * s, y]));
    wing(ivory, [0.013, -0.03], [0.302, 0.172], [0.489, 0.167], [0.107, -0.134]);
    wing(ivory, [0.301, 0.172], [0.596, 0.222], [0.591, 0.086], [0.351, 0.063]);
    wing(ivory, [0.596, 0.222], [1, 0.357], [0.591, 0.086]);
    wing(ivory, [0.363, 0.054], [0.576, 0.05], [0.569, -0.045], [0.267, -0.038]);
    wing(ivory, [0.576, 0.05], [0.866, 0.116], [0.569, -0.045]);
    wing(gold, [0.333, -0.069], [0.554, -0.081], [0.531, -0.152], [0.255, -0.141]);
    wing(gold, [0.554, -0.081], [0.721, -0.03], [0.531, -0.152]);
    wing(gold, [0.311, 0.28], [0.381, 0.355], [0.361, 0.277]);
    wing(gold, [0.338, -0.204], [0.457, -0.222], [0.511, -0.271], [0.394, -0.255]);
  }
  cut(ivory, [-0.144, -0.075], [-0.057, 0.124], [0.076, 0.139], [0.126, -0.104], [-0.005, -0.258]);
  cut(gold, [-0.067, 0.127], [-0.166, 0.047], [-0.063, 0.057]);
  cut(pitch, [-0.038, 0.078], [0.034, 0.097], [-0.019, 0.031]);
  cut(gold, [0, -0.201], [0.073, -0.308], [0, -0.435], [-0.073, -0.308]);
  return pieces;
}

function area(poly: Point[]): number {
  let twice = 0;
  for (let i = 0; i < poly.length; i++) {
    const [x, y] = poly[i], [u, v] = poly[(i + 1) % poly.length];
    twice += x * v - y * u;
  }
  return twice;
}

/** Cut each gore’s triangles into dyes. Every piece of the motif
 * replaces the cloth beneath it. There are no overlaid decals.
 * Patterns are made of convex shapes and laid down in sewing order. */
function bisect(edge: Point[], a: Point, b: Point): Point[][] {
  const side = (p: Point) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
  let p = edge[edge.length - 1], h = side(p);
  const inside: Point[] = [], outside: Point[] = [];
  for (const q of edge) {
    const k = side(q);
    if (k * h < 0) {
      const f = h / (h - k);
      const point: Point = [p[0] + f * (q[0] - p[0]), p[1] + f * (q[1] - p[1])];
      inside.push(point);
      outside.push(point);
    }
    if (k >= 0) inside.push(q);
    if (k <= 0) outside.push(q);
    p = q;
    h = k;
  }
  return [inside, outside];
}

export function patchwork(pattern: Scrap[]): (cloth: Scrap) => Scrap[] {
  const patches = pattern.map(({ edge, dye }) => {
    const xs = edge.map(p => p[0]), ys = edge.map(p => p[1]);
    return { edge: area(edge) > 0 ? edge : edge.slice().reverse(), dye,
      x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
  });
  return cloth => {
    const xs = cloth.edge.map(p => p[0]), ys = cloth.edge.map(p => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    let pieces = [cloth];
    for (const patch of patches) {
      if (x1 <= patch.x0 || x0 >= patch.x1 || y1 <= patch.y0 || y0 >= patch.y1) continue;
      const next: Scrap[] = [];
      for (const part of pieces) {
        let inner = part.edge;
        const offcuts: Scrap[] = [];
        for (let i = 0; i < patch.edge.length && inner.length >= 3; i++) {
          const [inside, outside] = bisect(inner, patch.edge[i], patch.edge[(i + 1) % patch.edge.length]);
          if (outside.length >= 3) offcuts.push({ dye: part.dye, edge: outside });
          inner = inside;
        }
        if (inner.length < 3 || Math.abs(area(inner)) < 1e-8) next.push(part);
        else next.push({ edge: inner, dye: patch.dye }, ...offcuts);
      }
      pieces = next;
    }
    return pieces;
  };
}
