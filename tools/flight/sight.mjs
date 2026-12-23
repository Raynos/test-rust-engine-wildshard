// What does a line of sight through a place of a zone meet, in the zone's own pack? For holes a flight reports.
//
//   node sight.mjs <pack with its roads> [--cell 0,-2] --at 245,-20,-1100 [--at ...] [--eye x,y,z] [--away 800] [--list]
//   node sight.mjs <pack with its roads> --gates
//
// --at     a place on the line, in metres. With --cell in the world's metres (cells stand 562.5 m apart), without in the zone's own.
// --eye    the eye, in the same metres: one line for each place, and what it meets, in order. Without it, eyes stand all round, --away
//          metres off (every 5 degrees, 15, 40, 80 and 160 m high), and the lines are counted that meet nothing.
// --gates  asks for places under and beside the four gates, 5 m inside the line where the zone ends and the roads begin.
//
// It reads the pack, so the finest shape: a line that is open here is open at every step. One that meets something here and is open in the
// game was opened by the cook or by what leaves far away. Things that move, that are see-through or that have left at the eye's distance
// don't count, nor do faces that show their back. A line that reaches the cell under the level of the roads (0 m) is taken as shut by the
// neighbour's land. Exit code: 0 all shut, 2 something open, 1 wrong use.
import { readFileSync } from 'node:fs';

const PITCH = 562.5, HALF = PITCH / 2, args = process.argv.slice(2), file = args.shift(), at = [], opt = {};
const three = (t, n = 3) => { const v = String(t).split(',').map(Number); if (v.length !== n || v.some((x) => !Number.isFinite(x))) fail(`"${t}" is not ${n} numbers with commas`); return v; };
function fail(why) { console.error(`${why}\nnode sight.mjs <pack> [--cell x,z] --at x,y,z [--eye x,y,z] [--away metres] [--list] | --gates`); process.exit(1); }
if (!file) fail('no pack given');
while (args.length) { const w = args.shift(); if (w === '--at') at.push(three(args.shift())); else if (w === '--cell') opt.cell = three(args.shift(), 2); else if (w === '--eye') opt.eye = three(args.shift()); else if (w === '--away') opt.away = Number(args.shift()); else if (w === '--list' || w === '--gates') opt[w.slice(2)] = true; else fail(`${w}?`); }
const away = opt.away ?? 800, own = (v) => (opt.cell ? [v[0] - opt.cell[0] * PITCH, v[1], v[2] - opt.cell[1] * PITCH] : v), spots = at.map((v) => [v.join(' '), own(v)]);
if (opt.gates) for (const [side, x, z] of [['north', 0, -1], ['east', 1, 0], ['south', 0, 1], ['west', -1, 0]]) for (const s of [-40, -30, -20, -10, 0, 10, 20, 30, 40]) for (const y of [-7, -20, -40]) spots.push([`${side}, ${s} m along, ${y} m`, [x * 245 + (z ? s : 0), y, z * 245 + (x ? s : 0)]]);
if (!spots.length) fail('no place given');

const lines = [];
for (const [name, p] of spots) {
  const eyes = opt.eye ? [own(opt.eye)] : Array.from({ length: opt.gates ? 24 : 72 }, (_, k) => k * (opt.gates ? 15 : 5)).flatMap((a) => (opt.gates ? [40, 160] : [15, 40, 80, 160]).map((h) => [p[0] + Math.sin(a * Math.PI / 180) * away, h, p[2] + Math.cos(a * Math.PI / 180) * away]));
  for (const o of eyes) {
    const d = p.map((v, k) => v - o[k]); let into = 0, out = Infinity;
    for (const k of [0, 2]) { if (!d[k]) continue; const a = (-HALF - o[k]) / d[k], b = (HALF - o[k]) / d[k]; into = Math.max(into, Math.min(a, b)); out = Math.min(out, Math.max(a, b)); }
    lines.push({ name, o, d, into, out, under: into > 0 && o[1] + d[1] * into < 0, far: Math.hypot(...d), t: out, meets: [] });
  }
}

const buf = readFileSync(file), n = buf.readUInt32LE(8), pack = JSON.parse(buf.subarray(16, 16 + n)), base = Math.ceil((16 + n) / 16) * 16;
const cut = (r, w) => buf.buffer.slice(buf.byteOffset + base + r.at, buf.byteOffset + base + r.at + r.n * w * 4), f32 = (r, w) => new Float32Array(cut(r, w)), u32 = (r) => new Uint32Array(cut(r, 1));
for (const g of pack.instances) {
  const look = pack.materials[g.material], m = pack.meshes[g.mesh]; if (g.mover >= 0 || (look.alpha && !['opaque', 'mask'].includes(look.alpha)) || (pack.spaces && pack.spaces[g.space]?.name !== 'outside')) continue;
  const some = lines.filter((l) => !l.under && !(g.far === 'none' && !(g.gone >= l.far))); if (!some.length) continue;
  const p = f32(m.pos, 3), idx = u32(m.idx), xf = f32(g.xf, 12), both = look.side === 'double' || look.double === true;
  for (let c = 0; c < xf.length; c += 12) {
    const w = new Float64Array(p.length), low = [Infinity, Infinity, Infinity], high = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < p.length; i += 3) for (let r = 0; r < 3; r++) { const v = xf[c + r * 4] * p[i] + xf[c + r * 4 + 1] * p[i + 1] + xf[c + r * 4 + 2] * p[i + 2] + xf[c + r * 4 + 3]; w[i + r] = v; if (v < low[r]) low[r] = v; if (v > high[r]) high[r] = v; }
    const here = some.filter((l) => { let a = 0, b = opt.eye ? l.out : l.t; for (let k = 0; k < 3; k++) { const q = (low[k] - .01 - l.o[k]) / l.d[k], r = (high[k] + .01 - l.o[k]) / l.d[k]; a = Math.max(a, Math.min(q, r)); b = Math.min(b, Math.max(q, r)); } return a <= b; });
    if (here.length) for (let t = 0; t < idx.length; t += 3) {
      const [a, b, e] = [idx[t] * 3, idx[t + 1] * 3, idx[t + 2] * 3], ux = w[b] - w[a], uy = w[b + 1] - w[a + 1], uz = w[b + 2] - w[a + 2], vx = w[e] - w[a], vy = w[e + 1] - w[a + 1], vz = w[e + 2] - w[a + 2], nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, nn = nx * nx + ny * ny + nz * nz; if (!nn) continue;
      for (const l of here) {
        const den = nx * l.d[0] + ny * l.d[1] + nz * l.d[2]; if (!den) continue; const back = den > 0 && !both; if (back && !opt.eye) continue;
        const T = (nx * (w[a] - l.o[0]) + ny * (w[a + 1] - l.o[1]) + nz * (w[a + 2] - l.o[2])) / den; if (T <= 0 || T >= (opt.eye ? l.out : l.t)) continue;
        const hx = l.o[0] + l.d[0] * T - w[a], hy = l.o[1] + l.d[1] * T - w[a + 1], hz = l.o[2] + l.d[2] * T - w[a + 2], q = ((hy * vz - hz * vy) * nx + (hz * vx - hx * vz) * ny + (hx * vy - hy * vx) * nz) / nn, r = ((uy * hz - uz * hy) * nx + (uz * hx - ux * hz) * ny + (ux * hy - uy * hx) * nz) / nn;
        if (q < 0 || r < 0 || q + r > 1) continue; if (opt.eye) l.meets.push({ T, name: m.name, back }); if (!back && T < l.t) { l.t = T; l.met = m.name; }
      }
    }
  }
}
const spot = (l, T) => l.o.map((v, k) => (v + l.d[k] * T).toFixed(1)).join(' ');
let open = 0;
for (const [name] of spots) {
  const all = lines.filter((l) => l.name === name), shut = all.filter((l) => l.under).length, free = all.filter((l) => !l.under && !l.met); open += free.length;
  if (opt.eye) {
    const l = all[0]; console.log(`${name}: ${l.under ? "shut by the neighbour's land" : l.met ? `meets ${l.met} at ${spot(l, l.t)}` : `OPEN, leaves the cell at ${spot(l, l.out)}`}`);
    for (const x of l.meets.sort((a, b) => a.T - b.T).slice(0, opt.list ? 100 : 8)) console.log(`   ${(x.T * l.far).toFixed(1).padStart(8)} m  ${x.back ? 'back of ' : ''}${x.name}`);
  } else if (!opt.gates || free.length) {
    console.log(`${name}: ${free.length} of ${all.length - shut} lines open (${shut} more shut by the neighbour's land)`);
    if (opt.list) for (const l of free) console.log(`   from ${spot(l, 0)}, leaves the cell at ${spot(l, l.out)}`);
  }
}
console.log(open ? `${open} lines open` : 'all shut'); process.exit(open ? 2 : 0);
