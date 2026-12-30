// A block of what stands once is a bundle: up to some hundred loose pieces in 50 m, from a stool to a wall 80 m long. All of them left together at 222 m, however large they are, and where nothing of the plain city stands behind,
// a wall of 500 dots was gone from one step to the next. So the large pieces of a bundle are a block of their own, `once large …`, which leaves when its largest piece is too small to miss. They are moved, not doubled.
// Not every bundle: each costs triangles from afar. assets/large.json has those that show the largest holes from the most places of the ways, the worst first. Whoever has room at the market adds the next from assets/large-later.json.
import { Matrix4, type BufferGeometry, type InstancedMesh } from 'three';
import { far, leavingOf } from '@engine2/sdk';
import copies from '../assets/large-copies.json' with { type: 'json' };
import large from '../assets/large.json' with { type: 'json' };
import { bySide } from './little.ts';

/** `dots`: so many dots high something is noticed when it goes; `rows`: dots that a metre has 1 m off, on a computer's canvas of 1,964 rows and 60 degrees; `last`: m, no piece stays longer than across the whole city */
export const LARGE = { dots: 10, rows: 1701, last: 800 } as const;
/** m: how far off something `wide` metres wide is noticed. By its second longest side: a pipe is long, but a dot thick */
export const noticed = (wide: number): number => wide * LARGE.rows / LARGE.dots;
export const LARGE_OF: ReadonlySet<string> = new Set(large);
/** The pieces of `g` that are still noticed where their bundle is gone, and how wide the widest is; and the rest */
export function largeOf(g: BufferGeometry, gone: number): { large: BufferGeometry | null; widest: number; rest: BufferGeometry | null } { let widest = 0; const by = bySide(g, (wide) => { const is = noticed(wide) > gone; if (is) widest = Math.max(widest, wide); return is; }); return { ...by, widest }; }
/** For a block of them that reaches `reach` metres from its middle: when the nearest of the widest is too small */
export const largeGoes = (widest: number, reach: number): { thin: number; gone: number } => { const gone = Math.ceil(Math.min(LARGE.last, noticed(widest)) + reach); return { thin: Math.floor(gone * .8), gone }; };

/** Copies all left at 176 m, however large. These kinds stay until their largest piece is too small to miss: those with the most dots of holes for a triangle, most of them within 10 m of a way */
export const COPIES_OF: ReadonlySet<string> = new Set(copies);
/** Lets a kind of the list stay that long; any other is left as it is. The largest copy decides, as all of them have one end */
export function copyStays(o: InstancedMesh): void {
  if (!COPIES_OF.has(o.name)) return; let wide = 0, scale = 0; const m = new Matrix4();
  bySide(o.geometry, (w) => { wide = Math.max(wide, w); return true; }); for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); scale = Math.max(scale, m.getMaxScaleOnAxis()); }
  const was = leavingOf(o)!, gone = Math.ceil(Math.min(LARGE.last, noticed(wide * scale))); if (gone > was.gone!) far(o, 'none', { ...was, thin: Math.floor(gone * .8), gone });
}
