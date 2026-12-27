import { instancePieces } from './instance-pieces.ts';

// Every piece has a silhouette for shadows and a starting shape for the field.
// Permanent batches and close pieces on the roof path keep all their levels.
// Keep the Halt intact for the cart and crane beside the train. Its markers
// and the hitching rail are built once at every level, outside the field.
export const splitPacks = [
  'street', 'wagons', 'lamps', 'lift', 'livery', 'mine', 'mission',
  'paper', 'perdition', 'graves', 'saloon', 'silver', 'plants',
];
const early = new Set([
  'barrel', 'bench', 'crate', 'lantern', 'street_lamp', 'hitch', 'saddle', 'skull',
  // The camera can pass these while looking back from the last coach.
  'pear_1', 'pear_2', 'pear_3', 'skirt',
  // The camp and the weeds beside the Halt (halt-stages.ts).
  'weeds', 'fire_stones', 'fire_logs', 'fire_coals',
  ...instancePieces.values(),
]);

type Piece = { levels: number[][] };

// Only the field and distance-driven parts can change shape after assembly.
const distant = new Set(['graves', 'livery', 'mission', 'paper', 'perdition', 'saloon', 'silver', 'lift', 'mine', 'plants']);
export function firstLevel(pack: string, name: string, def: Piece): number {
  if (def.levels.length < 3 || early.has(name)) return 0;
  return distant.has(pack) ? 2 : 1;
}
