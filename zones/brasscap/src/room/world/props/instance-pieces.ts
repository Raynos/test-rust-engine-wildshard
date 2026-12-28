// The actual sources for geometry baked into permanent Dresser batches.
// Both placement and the download split read this map. A batch may use a
// piece from any pack, and its geometry cannot be replaced by the field.
export const instancePieces: ReadonlyMap<string, string> = new Map([
  ...[
    'grass_a', 'grass_b', 'grass_c', 'bunch', 'sage_a', 'sage_b', 'sage_c',
    'yucca', 'agave', 'ocotillo', 'juniper_a', 'juniper_b', 'juniper_c',
    'cottonwood_a', 'cottonwood_b', 'mesquite_a', 'mesquite_b', 'mesquite_c',
    'mine_set',
  ].map(name => [name, name] as const),
  ['tumble', 'tumbleweed'],
  ['cottonwood_c', 'cottonwood_a'],
  ['bh_cross', 'grave_cross'],
  ['bh_board', 'grave_board'],
  ['bh_stone', 'grave_stone'],
  ['bh_cairn', 'cairn'],
]);
