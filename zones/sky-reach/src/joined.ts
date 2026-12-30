// The world takes 1,000 lines of winds and marks of a zone. These lists keep Sky Reach under that: they leave out marks that hold nothing, and join others.
import type { Winds } from '@engine2/sdk';

/** Marks with nothing solid in them, by all solid triangles of the finished file, 0.8 m around and 1.6 m below: nobody can stand there. */
const EMPTY = [
  'lost below-goatfell-2', 'lost below-goatfell-3', 'lost below-goatfell-4', 'lost below-lanternwood-3', 'lost below-windfall-5', 'lost below-windfall-6',
  'lost below-windfall-7', 'lost below-southgate-1', 'lost below-eastmarch-1', 'lost below-eastmarch-3', 'lost below-thornlea-1', 'lost below-sunnock-2',
  'lost below-hollin-2', 'lost below-hollin-3', 'lost below-hollin-4', 'lost below-hollin-5', 'lost below-hollin-6', 'lost below-hollin-7',
  'lost below-hollin-8', 'lost below-brackenfold-3', 'lost below-eastwatch-1', 'lost below-eastwatch-3', 'lost below-eastwatch-4', 'lost below-galespine-1',
  'lost below-galespine-2', 'lost below-skyfold-1', 'lost below-road_4-1', 'lost below-road_8-2', 'lost below-road_1-1', 'lost below-road_1-2', 'lost below-road_1-3', 'lost below-low_14-1', 'lost below-low_14-2',
  'lost below-high_0-1', 'lost below-road_27-1', 'lost below-road_27-2', 'lost below-high_24-1', 'lost below-high_24-2',
  'hard stone-121', 'hard stone-213', 'hard stone-213-1', 'hard stone-353-1',
  // Not empty, but wholly in the mark under road_3.
  'lost hollow-3',
];
/** Stepping stones that share one hard mark. Whatever one can stand on in it had a hard mark before. A fall from one of them to another isn't taken back, so none
 * of these marks is taller than 19.5 m, and from every place in them a way leads out on foot. */
const JOINED = [
  '1 2 3', '4 19', '19-1 20', '26 27', '47 48', '53 53-1', '54 55', '60 61', '84 84-1', '85 86', '95 96', '103 105', '108 108-1', '111 112', '147 148', '156 157',
  '162 163', '166 167', '184-1 185', '199 200', '210 211', '227 227-1 228', '233 234', '246 250 247', '249 261 262', '251 252', '253 254 255 256', '263 264',
  '273 274', '278 280', '287 288', '303 304', '307 313', '309 390 391', '310 312', '314-1 316', '319 320', '326 327', '330 331', '338 339', '351 352',
  '368 369 370 371', '400 401 403 404', '406 407', '415 416', '429 431', '440 442', '446 446-1', '461 462', '467 468 469', '484 485', '494 495', '510 512',
  '513 514 515', '528 529',
].map((g) => g.split(' ').map((n) => `stone-${n}`));

type Drum = Parameters<Winds['hard']>[1];
const triple = ({ at }: Drum): [number, number, number] => at as [number, number, number];
/** The smallest upright drum round two. */
function round(a: Drum, b: Drum): Drum {
  const p = triple(a), q = triple(b), x = q[0] - p[0], z = q[2] - p[2], far = Math.hypot(x, z);
  const low = Math.min(p[1] - a.high, q[1] - b.high), top = Math.max(p[1] + a.high, q[1] + b.high), y = (low + top) / 2, high = (top - low) / 2;
  if (far + b.radius <= a.radius) return { at: [p[0], y, p[2]], radius: a.radius, high };
  if (far + a.radius <= b.radius) return { at: [q[0], y, q[2]], radius: b.radius, high };
  const radius = (far + a.radius + b.radius) / 2, k = (radius - a.radius) / far;
  return { at: [p[0] + x * k, y, p[2] + z * k], radius, high };
}

/** Takes a zone's marks and hands them on, without the empty ones. `done` puts down the joined ones, and fails if one that is named here is gone. */
export function fewer(to: Pick<Winds, 'lost' | 'hard'>): Pick<Winds, 'lost' | 'hard'> & { done(): void } {
  const empty = new Set(EMPTY), waits = new Map<string, Drum | undefined>(JOINED.flat().map((n) => [n, undefined]));
  const put = (kind: 'lost' | 'hard') => (name: string, o: Drum): void => {
    if (empty.delete(`${kind} ${name}`)) return;
    if (kind === 'hard' && waits.has(name)) waits.set(name, o);
    else to[kind](name, o);
  };
  return {
    lost: put('lost'), hard: put('hard'),
    done() {
      const gone = [...empty, ...[...waits].filter(([, o]) => !o).map(([n]) => n)];
      if (gone.length) throw new Error(`joined.ts names marks that are gone: ${gone.join(', ')}`);
      for (const names of JOINED) to.hard(names[0]!, names.map((n) => waits.get(n)!).reduce(round));
    },
  };
}
