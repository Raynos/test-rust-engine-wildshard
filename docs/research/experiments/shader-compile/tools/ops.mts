import { GRAPH_OPS } from '/Users/raynos/projects/games/wildshard/shard-format/src/format/materialGraph.ts';
import { GRAPH_STYLE_OPS } from '/Users/raynos/projects/games/wildshard/shard-format/src/format/graph-style-ops.ts';
const all = { ...GRAPH_OPS, ...GRAPH_STYLE_OPS }; console.log(Object.keys(GRAPH_OPS).length, Object.keys(GRAPH_STYLE_OPS).length);
console.log(Object.entries(all).map(([k, o]: any) => k + ':' + o.cost + (o.sampler||o.samplers ? 's' : '') + (o.places ? '[' + [].concat(o.places).join('|') + ']' : '')).join('  ')); console.log(JSON.stringify(Object.values(all)[3], (k, v) => typeof v === 'function' ? 'fn' : v));
