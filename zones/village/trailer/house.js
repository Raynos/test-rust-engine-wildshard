// From the trailer: hub/modules/village/house.js at shard-showcase@65485a9eae81. Changed: far fewer triangles. The roof's straw is a picture, with some real straws on it; walls and roofs are coarser.
// Thatched houses: stone foot, timber frame, limewashed walls, deep straw roof.
import { tint, hex } from './mesh.js';
import { noise2, rng, smooth } from './rng.js';

const OAK = hex(0x5b4330), OLD = hex(0x7a6350), STONE = [hex(0xa29682), hex(0x8b8272), hex(0xb3a58c)], GLASS = hex(0x1b2226), IRON = hex(0x2a2a2c);
const WALLS = [0xe9dcc0, 0xe4d2ad, 0xdcc3a0, 0xefe6d2, 0xd9b98f], SHUTTERS = [0x4f6f78, 0x7d3b2c, 0x52683b, 0x8a6a34, 0x3f5a6b];
const STRAW = hex(0xb08f56), STRAW2 = hex(0x8a6e44), RIDGE = hex(0x9c7b45);

/** What stands in a flower box: the film's own leaves and flowers, thrown with its own dice. Each is a box with broad worn edges; what the wall and the box below hide is left out, 26 triangles of 44. */
function flowers(r, m, hw, hh, put) {
  for (let i = 0; i < 46; i++) {
    const x = r.range(-hw, hw), z = 0.24 + r.range(-0.12, 0.16), y = 0.1 - hh + r() * 0.2, f = r() < 0.55, c = f ? hex(r.pick([0xd8342c, 0xe9e2d6, 0xd85a8a, 0xe7b02c])) : hex(0x4d7a2a, r.range(0.7, 1.2)), s = f ? 0.035 : 0.045, e = tint(c, 1.12);
    const at = (a, b, d) => put(x + a * s, y + b * s, z + d * s), one = (k, ...p) => m.face(p.map((q) => at(...q)), k);
    one(c, [-0.5, -0.2, 1], [0.5, -0.2, 1], [0.5, 0.2, 1], [-0.5, 0.2, 1]); one(c, [-0.5, 0.7, 0.5], [0.5, 0.7, 0.5], [0.5, 0.7, -0.5], [-0.5, 0.7, -0.5]);
    one(c, [1, -0.2, 0.5], [1, -0.2, -0.5], [1, 0.2, -0.5], [1, 0.2, 0.5]); one(c, [-1, -0.2, -0.5], [-1, -0.2, 0.5], [-1, 0.2, 0.5], [-1, 0.2, -0.5]);
    one(e, [1, 0.2, 0.5], [1, 0.2, -0.5], [0.5, 0.7, -0.5], [0.5, 0.7, 0.5]); one(e, [-1, 0.2, -0.5], [-1, 0.2, 0.5], [-0.5, 0.7, 0.5], [-0.5, 0.7, -0.5]); one(e, [0.5, -0.7, 0.5], [1, -0.2, -0.5], [1, -0.2, 0.5]); one(e, [-0.5, -0.7, 0.5], [-1, -0.2, 0.5], [-1, -0.2, -0.5]);
    one(e, [-0.5, 0.2, 1], [0.5, 0.2, 1], [0.5, 0.7, 0.5], [-0.5, 0.7, 0.5]); one(e, [-0.5, -0.7, 0.5], [0.5, -0.7, 0.5], [0.5, -0.2, 1], [-0.5, -0.2, 1]);
    one(e, [0.5, -0.2, 1], [1, -0.2, 0.5], [1, 0.2, 0.5], [0.5, 0.2, 1]); one(e, [-1, -0.2, 0.5], [-0.5, -0.2, 1], [-0.5, 0.2, 1], [-1, 0.2, 0.5]);
    one(e, [0.5, 0.2, 1], [1, 0.2, 0.5], [0.5, 0.7, 0.5]); one(e, [-1, 0.2, 0.5], [-0.5, 0.2, 1], [-0.5, 0.7, 0.5]); one(e, [0.5, -0.7, 0.5], [1, -0.2, 0.5], [0.5, -0.2, 1]); one(e, [-0.5, -0.2, 1], [-1, -0.2, 0.5], [-0.5, -0.7, 0.5]);
  }
}

/** one room-block: walls from -w..w by -d..d, roof along x. m = { wall, stone, wood, straw, straws } meshers */
function block(m, r, o) {
  const { w, d, h, pitch, seed, wall, door = null, windows = [], half = true, foot = 0.55, shutter, skip = [], bloom = null } = o;
  const rise = d * Math.tan(pitch);
  // foot of rough stones, a little proud of the wall
  for (const [ax, az, bx, bz, side] of [[-w, d, w, d, 'f'], [w, -d, -w, -d, 'b'], [w, d, w, -d, 'r'], [-w, -d, -w, d, 'l']]) {
    if (skip.includes(side)) continue;
    const L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L;
    // A stone's back faces the house and is left out. At a corner you see round it, so there only what faces both walls goes; beside the door it stays whole.
    const back = (c) => { if (door && side === 'f' && Math.abs(-w + c - door.x) < 1.2) return null; const e = c < 0.75 ? 1 : c > L - 0.75 ? -1 : 0, k = e ? Math.SQRT1_2 : 1; return [k * (uz + e * ux), 0, k * (e * uz - ux)]; };
    for (let row = 0, y = -0.35; row < 3; row++) { const hh = [0.36, 0.3, 0.26][row]; let t = -0.1 + r() * 0.2;
      while (t < L) { const l = r.range(0.28, 0.6), c = t + l / 2;
        if (!(door && side === 'f' && Math.abs(-w + c - door.x) < 0.6 && y > -0.2)) m.stone.stone(ax + ux * c + uz * -0.02, y + hh / 2, az + uz * c + ux * 0.02, side === 'f' || side === 'b' ? l * 0.56 : 0.2, hh * 0.58, side === 'f' || side === 'b' ? 0.2 : l * 0.56, tint(r.pick(STONE), r.range(0.8, 1.15)), { seed: seed + t * 7 + row, detail: row ? 2 : 1, sharp: 0.55, hidden: back(c) });
        t += l; }
      y += hh; }
  }
  // walls, in strips so the limewash swells and sags
  const strip = (A, B, y0, topAt) => { const n = Math.ceil(Math.hypot(B[0] - A[0], B[1] - A[1]) / 0.45), rows = 7; let prev = null; const L = Math.hypot(B[0] - A[0], B[1] - A[1]), nx = (B[1] - A[1]) / L, nz = -(B[0] - A[0]) / L;
    for (let i = 0; i <= n; i++) { const t = i / n, x = A[0] + (B[0] - A[0]) * t, z = A[1] + (B[1] - A[1]) * t, top = topAt(t), col = []; for (let j = 0; j <= rows; j++) { const y = y0 + (top - y0) * j / rows, b = 0.035 * noise2(x * 1.3 + z * 1.1 + seed, y * 1.4 + seed); col.push(m.wall.v(x - nx * b, y, z - nz * b, tint(wall, 0.96 + 0.08 * noise2(x * 3 + seed, y * 3 + z)), [-nx, 0, -nz])); }
      if (prev) for (let j = 0; j < rows; j++) m.wall.quad(prev[j], col[j], col[j + 1], prev[j + 1]); prev = col; } };
  strip([-w, d], [w, d], foot - 0.15, () => h + 0.1); strip([w, -d], [-w, -d], foot - 0.15, () => h + 0.1);
  strip([w, d], [w, -d], foot - 0.15, (t) => h + rise * (1 - Math.abs(t * 2 - 1))); strip([-w, -d], [-w, d], foot - 0.15, (t) => h + rise * (1 - Math.abs(t * 2 - 1)));
  // frame: posts, rails, braces, proud of the wall
  const wood = (a, b, t = 0.17, k = 1) => m.wood.beam(a, b, t, t * 0.9, tint(OAK, r.range(0.8, 1.2) * k), { bevel: 0.012, wobble: 0.02, seed: seed + a[0] * 3 + b[1] });
  const e = 0.03, y0 = foot - 0.02;
  if (half) {
    for (const s of [-1, 1]) {
      const z = s * (d + e), n = Math.max(2, Math.round(w * 2 / 1.9));
      wood([-w, y0, z], [w, y0, z], 0.19); wood([-w, h, z], [w, h, z], 0.2);
      for (let i = 0; i <= n; i++) { const x = -w + 2 * w * i / n; if (s > 0 && door && Math.abs(x - door.x) < 0.62) continue; if (windows.some((q) => q.z === s && Math.abs(x - q.x) < 0.55)) continue; wood([x, y0, z], [x, h, z], i === 0 || i === n ? 0.21 : 0.15); }
      for (const q of [-1, 1]) wood([q * w * 0.98, h - 0.1, z], [q * (w - 1.0), y0 + 0.1, z], 0.13);
      const x = s * (w + e);
      wood([x, y0, -d], [x, y0, d], 0.19); wood([x, h, -d], [x, h, d], 0.2);
      for (const q of [-1, 1]) { wood([x, y0, q * d], [x, h, q * d], 0.21); wood([x, h, q * d * 0.96], [x, h + rise * 0.94, 0.04 * q], 0.17); wood([x, h, q * d * 0.5], [x, y0, q * d * 0.5], 0.14); }
      wood([x, h, 0], [x, h + rise * 0.9, 0], 0.15); wood([x, h + rise * 0.42, -d * 0.58], [x, h + rise * 0.42, d * 0.58], 0.13);
    }
  }
  // door: boards, frame, step, latch
  if (door) { const x = door.x, z = d + 0.05, c = hex(shutter, 0.9);
    m.wood.box(x, 1.02, z - 0.03, 0.5, 1.02, 0.05, tint(OAK, 0.4)); for (let i = 0; i < 5; i++) m.wood.box(x - 0.38 + i * 0.19, 1.0, z + 0.03, 0.09, 0.97, 0.03, tint(c, r.range(0.85, 1.1)), { bevel: 0.008 });
    for (const y of [0.45, 1.55]) m.wood.box(x, y, z + 0.07, 0.42, 0.05, 0.015, IRON, { bevel: 0.005 });
    wood([x - 0.58, 0, z + 0.02], [x - 0.58, 2.1, z + 0.02], 0.17); wood([x + 0.58, 0, z + 0.02], [x + 0.58, 2.1, z + 0.02], 0.17); wood([x - 0.72, 2.12, z + 0.03], [x + 0.72, 2.12, z + 0.03], 0.2);
    m.stone.box(x, 0.02, d + 0.5, 0.75, 0.1, 0.4, tint(STONE[0], 0.95), { bevel: 0.04, wobble: 0.05, seed }); m.wood.stone(x + 0.36, 1.0, z + 0.1, 0.035, 0.035, 0.035, IRON, { detail: 1, sharp: 0.1 }); }
  // windows: dark glass in four panes, shutters, a sill with flowers
  for (const q of windows) {
    const side = q.side ?? 0, along = q.x, y = q.y ?? 1.45, hw = q.w ?? 0.36, hh = q.h ?? 0.42;
    const at = (x, yy, z, hx, hy, hz, c, to = m.wood, opt = { bevel: 0.008 }) => (q.z ? to.box(along + x * q.z, yy, q.z * (d + z), hx, hy, hz, c, opt) : to.box(side * (w + z), yy, along - x * side, hz, hy, hx, c, opt));
    at(0, y, 0.0, hw, hh, 0.03, GLASS, m.glass); at(0, y, 0.04, 0.02, hh, 0.015, tint(OLD, 1.2)); at(0, y, 0.04, hw, 0.02, 0.015, tint(OLD, 1.2));
    for (const s of [-1, 1]) { at(s * (hw + 0.05), y, 0.05, 0.06, hh + 0.1, 0.05, tint(OAK, 1.1)); for (let i = 0; i < 3; i++) at(s * (hw + 0.2 + i * 0.12), y, 0.07 + 0.01 * i, 0.055, hh + 0.04, 0.02, tint(hex(shutter), r.range(0.85, 1.12))); at(s * (hw + 0.32), y + 0.22, 0.105, 0.17, 0.035, 0.012, tint(hex(shutter), 0.75)); at(s * (hw + 0.32), y - 0.22, 0.105, 0.17, 0.035, 0.012, tint(hex(shutter), 0.75)); }
    at(0, y + hh + 0.06, 0.06, hw + 0.12, 0.06, 0.06, tint(OAK, 1.1)); at(0, y - hh - 0.06, 0.1, hw + 0.14, 0.05, 0.12, tint(OAK, 1.1));
    if (q.box !== false) { at(0, y - hh - 0.02, 0.24, hw + 0.02, 0.09, 0.1, tint(OLD, 0.9));
      for (let i = 0; i < 12; i++) { const x = r.range(-hw, hw), zz = 0.24 + r.range(-0.12, 0.16), yy = y - hh + 0.1 + r() * 0.2, f = r() < 0.55, c = f ? hex(r.pick([0xd8342c, 0xe9e2d6, 0xd85a8a, 0xe7b02c])) : hex(0x4d7a2a, r.range(0.7, 1.2)), s = f ? 0.055 : 0.08; void [x, zz, yy, c, s]; }
      if (bloom) flowers(bloom(), m.wood, hw, hh, (x, yy, zz) => (q.z ? [along + x * q.z, y + yy, q.z * (d + zz)] : [side * (w + zz), y + yy, along - x * side])); }
  }
}

/** Metres of roof that the picture of its straw covers. */
const THATCH = 1.6;
/** Takes shapes and keeps none. */
const NOTHING = { v: () => 0, tri() {}, quad() {} };
/** a straw roof over -w..w along x, eaves at d, as a thick quilt with real straws on it */
function thatch(m, r, { w, d, h, pitch, seed, over = 0.62, end = 0.5, dormer = [], hip = 0.5 }) {
  // Straws have dice of their own. The house's are still thrown as often as before, or its barrel, bench and stones would move.
  const own = rng(`straw ${seed}`), throws = (count, n) => [[r, count, NOTHING], [own, n, m.straws]];
  const rise = d * Math.tan(pitch), T = 0.42, nU = Math.ceil((w + end) * 2 / 0.5), nV = 9, L = w + end, c = Math.cos(pitch), s = Math.sin(pitch);
  const slope = (d + over) / c;
  // point on the top face of the quilt: u along -1..1, v 0 ridge .. 1 eave, side ±1
  const face = (u, v, side, lift = 0) => {
    const eu = Math.abs(u), x = u * L, pull = hip * smooth(0.72, 1, eu) * Math.max(0, 1 - v) ** 1.2; // the ends lean in at the top
    const sag = -0.14 * (1 - u * u) * (1 - v) - 0.07 * Math.sin(v * 3.1), round = T * 0.75 * smooth(0.9, 1, v) ** 2 + 0.3 * smooth(0.93, 1, eu) ** 2;
    let y = h + rise + T / c - v * slope * s + sag - round + 0.035 * noise2(x * 1.3 + seed, v * 5) + lift * c, z = side * (v * slope * c + lift * s);
    for (const q of dormer) if (q.side === side) { const k = Math.exp(-(((x - q.x) / 0.62) ** 4)) * smooth(0.35, 0.8, v); y += k * 0.62; z += side * k * 0.05; }
    y += 0.12 * Math.exp(-((v * 9) ** 2)); // the ridge is fatter
    return [x - Math.sign(u) * pull, y, z];
  };
  for (const side of [-1, 1]) {
    const grid = [];
    for (let j = 0; j <= nV; j++) { const row = [], v = j / nV; for (let i = 0; i <= nU; i++) { const u = i / nU * 2 - 1, q = face(u, v, side), k = 0.75 + 0.3 * noise2(q[0] * 0.9 + seed, v * 3) - 0.2 * (v > 0.96 ? 1 : 0); row.push(m.thatch.uv(m.thatch.v(...q, tint(STRAW2, k), null), (q[0] + seed * 0.37) / THATCH, (v * slope + side * 0.6) / THATCH)); } grid.push(row); }
    for (let j = 0; j < nV; j++) for (let i = 0; i < nU; i++) { const a = grid[j][i], b = grid[j][i + 1], e = grid[j + 1][i + 1], f = grid[j + 1][i]; if (side > 0) m.thatch.quad(a, f, e, b); else m.thatch.quad(a, b, e, f); }
    // underside and the cut edge of the eave
    const low = []; for (let i = 0; i <= nU; i++) { const u = i / nU * 2 - 1, q = face(u, 1, side); low.push([m.straw.v(q[0], q[1], q[2], tint(STRAW2, 0.95), null), m.straw.v(q[0], q[1] - T * 0.45, q[2] - side * 0.14, tint(STRAW2, 0.8), null), m.straw.v(q[0] * 0.97, h + 0.12, side * (d - 0.1), tint(STRAW2, 0.3), null)]); }
    m.eaves?.push(low.map((ids) => ids.map((k) => m.straw.p.slice(k * 3, k * 3 + 3))));
    for (let i = 0; i < nU; i++) for (let j = 0; j < 2; j++) { const a = low[i][j], b = low[i + 1][j], e = low[i + 1][j + 1], f = low[i][j + 1]; if (side > 0) m.straw.quad(a, f, e, b); else m.straw.quad(a, b, e, f); }
    // straws: each a thin blade lying down the slope and coming to a point, the last ones past the eave
    for (const [r, count, to] of throws(Math.round(L * slope * 14), Math.round(L * slope * 14))) for (let i = 0; i < count; i++) {
      const u = r() * 2 - 1, v = Math.min(1, r() * 1.03), len = r.range(0.22, 0.5), p = face(u, v, side, 0.005 + r() * 0.035), q = face(u + r.range(-0.02, 0.02), Math.min(1.07, v + len / slope), side, 0.0 + r() * 0.05), wd = r.range(0.009, 0.02);
      const course = 0.86 + 0.16 * smooth(0.2, 0.9, (v * 6 + noise2(u * 9 + seed, 1) * 0.3) % 1), k = r.range(0.72, 1.3) * course, col = r() < 0.16 ? tint(hex(0xd9bd80), k) : r() < 0.2 ? tint(STRAW2, k * 0.8) : tint(STRAW, k), n = [0, c, side * s];
      const a = to.v(p[0] - wd, p[1], p[2], tint(col, 0.8), n), b = to.v(p[0] + wd, p[1], p[2], tint(col, 0.8), n), e = to.v(q[0], q[1], q[2], col, n); to.tri(a, e, b);
    }
    // a fringe at the eave: the film's own straws, thin and many. Broad ones were a row of teeth. First the last bundles of the slope, blunt and reaching past the edge, then what hangs from it.
    for (let i = 0, n = Math.round(L * 2 * 24); i < n; i++) for (let k = 0; k < 7; k++) r();
    const straw = (k) => (own() < 0.16 ? tint(hex(0xd9bd80), k) : own() < 0.2 ? tint(STRAW2, k * 0.8) : tint(STRAW, k));
    for (let i = 0, n = Math.round(L * 2 * 80); i < n; i++) {
      const u = (i + own()) / n * 2 - 1, v = own.range(0.88, 1), len = own.range(0.22, 0.5), p = face(u, v, side, 0.015 + own() * 0.04), q = face(u + own.range(-0.02, 0.02), Math.min(1.075, v + len / slope), side, own() * 0.05), wd = own.range(0.006, 0.013), col = straw(own.range(0.72, 1.3)), n2 = [0, c, side * s];
      const a = m.straws.v(p[0] - wd, p[1], p[2], tint(col, 0.8), n2), b = m.straws.v(p[0] + wd, p[1], p[2], tint(col, 0.8), n2), e = m.straws.v(q[0] + wd * 0.6, q[1], q[2], col, n2), f = m.straws.v(q[0] - wd * 0.6, q[1], q[2], col, n2); if (side > 0) m.straws.quad(a, f, e, b); else m.straws.quad(a, b, e, f);
    }
    // The wisps are as thin, but stay at any distance.
    for (const [to, many] of [[m.straws, 70], [m.wisps, 20]]) for (let i = 0, n = Math.round(L * 2 * many); i < n; i++) {
      const u = (i + own()) / n * 2 - 1, p = face(u, own.range(0.96, 1), side, 0.015), k = own.range(0.6, 1.2), wd = own.range(0.006, 0.013), dy = own.range(0.14, 0.34), n2 = [0, 0.4, side];
      const a = to.v(p[0] - wd, p[1], p[2], tint(STRAW, k), n2), b = to.v(p[0] + wd, p[1], p[2], tint(STRAW, k), n2), e = to.v(p[0] + own.range(-0.05, 0.05), p[1] - dy, p[2] - side * own.range(-0.02, 0.1), tint(STRAW2, k), n2); if (side > 0) to.tri(a, e, b); else to.tri(a, b, e);
    }
    // the ridge roll, cut in scallops and pinned with hazel rods
    const R = 12; for (let i = 0; i < R * 3; i++) { const u0 = (i / (R * 3) * 2 - 1) * 0.97, u1 = ((i + 1) / (R * 3) * 2 - 1) * 0.97, cut = (u) => 0.15 + 0.05 * Math.abs(Math.sin((u + 1) * R * 0.5 * Math.PI)); const a = face(u0, 0, side, 0.07), b = face(u1, 0, side, 0.07), e = face(u1, cut(u1), side, 0.07), f = face(u0, cut(u0), side, 0.07), e2 = face(u1, cut(u1), side, 0), f2 = face(u0, cut(u0), side, 0); const col = tint(RIDGE, 0.85 + 0.25 * noise2(i * 1.7, seed)), pts = side > 0 ? [a, f, e, b] : [a, b, e, f], lip = side > 0 ? [f, f2, e2, e] : [f, e, e2, f2]; m.straw.face(pts, col); m.straw.face(lip, tint(col, 0.6)); }
    for (const v of [0.05, 0.115]) { let last = null; for (let i = 0; i <= 7; i++) { const q = face((i / 7 * 2 - 1) * 0.96, v, side, 0.1); if (last) m.wood.beam(last, q, 0.03, 0.03, tint(OLD, 0.9), { bevel: 0.006 }); last = q; } }
  }
  // gable ends of the quilt
  for (const e of [-1, 1]) { let prev = null; for (let j = -nV; j <= nV; j++) { const side = j < 0 ? -1 : 1, v = Math.abs(j) / nV, q = face(e, v, side), y2 = q[1] - T / c * (1 - 0.35 * v), a = m.straw.v(...q, tint(STRAW, 0.8), null), b = m.straw.v(q[0] - e * 0.06, y2, q[2] * 0.97, tint(STRAW2, 0.55), null), x2 = m.straw.v(e * (w - 0.05), y2 + 0.04, q[2] * 0.93, tint(STRAW2, 0.3), null); if (prev) { if (e < 0) { m.straw.quad(prev[0], prev[1], b, a); m.straw.quad(prev[1], prev[2], x2, b); } else { m.straw.quad(prev[0], a, b, prev[1]); m.straw.quad(prev[1], b, x2, prev[2]); } } prev = [a, b, x2]; }
    for (const [r, count, to] of throws(70, 160)) for (let i = 0; i < count; i++) { const side = r.sign(), v = r(), p = face(e, v, side), k = r.range(0.6, 1.15), y = p[1] - r() * T * 0.8, x = p[0] + e * 0.01, l = r.range(0.1, 0.26), wd = 0.014, n = [e, 0.2, 0]; const a = to.v(x, y + wd, p[2], tint(STRAW, k), n), b = to.v(x, y - wd, p[2], tint(STRAW, k), n), q = to.v(x + e * l * 0.5, y - l * 0.5, p[2] + side * l * 0.6, tint(STRAW2, k), n); to.tri(a, b, q); to.tri(a, q, b); } }
  return face;
}

function chimney(m, r, x, z, base, top, seed) {
  for (let y = base; y < top; y += 0.24) for (const [dx, dz, hx, hz] of (Math.round(y / 0.24) % 2 ? [[-0.2, 0.24, 0.24, 0.14], [0.24, 0.2, 0.16, 0.2], [0.2, -0.24, 0.24, 0.14], [-0.24, -0.2, 0.16, 0.2]] : [[0.2, 0.24, 0.24, 0.14], [0.24, -0.2, 0.16, 0.2], [-0.2, -0.24, 0.24, 0.14], [-0.24, 0.2, 0.16, 0.2]])) m.stone.box(x + dx, y + 0.12, z + dz, hx, 0.118, hz, tint(r.pick(STONE), r.range(0.75, 1.1)), { bevel: 0.03, wobble: 0, seed: seed + y * 5 });
  m.stone.box(x, top + 0.06, z, 0.52, 0.07, 0.52, tint(STONE[1], 0.85), { bevel: 0.03, wobble: 0.03, seed }); m.stone.box(x, top + 0.14, z, 0.24, 0.02, 0.24, [0.015, 0.013, 0.012]);
  for (const s of [-1, 1]) m.stone.tube([[x + s * 0.17, top + 0.1, z, 0.13], [x + s * 0.17, top + 0.5, z, 0.1]], 9, hex(0xa65a38), { cap: false });
  return [x, top + 0.5, z];
}

/** a whole house about 0,0 with its door facing +z. Returns the chimney's mouth. */
export function house(m, r, o) {
  const seed = r() * 100, wall = hex(r.pick(WALLS)), shutter = r.pick(SHUTTERS), w = o.w / 2, d = o.d / 2, h = o.h ?? 2.75, pitch = o.pitch ?? 0.88;
  const windows = [];
  for (let x = -w + 1.1; x < w - 0.8; x += 1.9) { if (Math.abs(x - (o.door ?? 0)) > 1.35) windows.push({ x, z: 1, box: r() < 0.7 }); }
  for (let x = -w + 1.3; x < w - 0.9; x += 2.4) windows.push({ x, z: -1, box: false });
  windows.push({ x: 0.3, side: 1, box: false }, { x: -0.3, side: -1, box: r() < 0.5 }, { x: 0, side: 1, y: h + 0.75, w: 0.24, h: 0.28, box: false }, { x: 0, side: -1, y: h + 0.75, w: 0.24, h: 0.28, box: false });
  block(m, r, { w, d, h, pitch, seed, wall, shutter, door: { x: o.door ?? 0 }, windows, bloom: o.bloom });
  thatch(m, r, { w, d, h, pitch, seed });
  const rise = d * Math.tan(pitch), cx = (o.chimney ?? 0.55) * w;
  if (o.wing) { // a lower part built on at the back
    const ww = o.wing / 2, wd = d * 0.82;
    m.turn(o.wingAt ?? -w * 0.4, 0, -d - ww + 0.7, Math.PI / 2, () => {
      block(m, r, { w: ww, d: wd, h: h - 0.45, pitch: pitch - 0.05, seed: seed + 9, wall, shutter, windows: [{ x: -0.2, z: 1, box: false }, { x: 0.1, side: 1, box: false }], skip: ['l'] });
      thatch(m, r, { w: ww, d: wd, h: h - 0.45, pitch: pitch - 0.05, seed: seed + 9, end: 0.45 });
    });
  }
  if (o.lean) { // an open shelter at one end, with firewood
    const s = Math.sign(o.lean), x0 = s * w, x1 = s * (w + 2.1);
    for (const z of [-d + 0.3, d - 0.3]) m.wood.beam([x1, 0, z], [x1, 1.95, z], 0.15, 0.15, tint(OLD, 0.9), { wobble: 0.03 });
    m.wood.beam([x1, 1.95, -d], [x1, 1.95, d], 0.14, 0.14, tint(OLD, 0.9));
    for (let i = 0; i < 15; i++) { const z = -d - 0.1 + i * (2 * d + 0.2) / 14; m.wood.beam([x0, 2.75, z], [x1 + s * 0.35, 1.9, z + r.range(-0.03, 0.03)], 2 * d / 14.5, 0.04, tint(OLD, r.range(0.7, 1.15)), { wobble: 0.02, seed: i }); }
    for (let row = 0; row < 6; row++) for (let i = 0; i < 13; i++) { const z = -d + 0.5 + i * 0.2 + (row % 2) * 0.1; if (z > d - 0.5) continue; const c = tint(hex(0x9a7a55), r.range(0.7, 1.15)), x = s * (w + 0.75); m.wood.tube([[x - 0.42, 0.12 + row * 0.17, z, 0.085], [x + 0.42 + r.range(-0.05, 0.05), 0.12 + row * 0.17, z, 0.085]], 7, tint(OAK, 0.9), { tip: tint(OAK, 0.8) }); m.wood.stone(x + s * 0.43, 0.12 + row * 0.17, z, 0.012, 0.075, 0.075, tint(c, 1.2), { detail: 1, sharp: 0.1 }); }
  }
  return chimney(m, r, cx, d * 0.18, h + rise * 0.55, h + rise + 1.15, seed);
}
