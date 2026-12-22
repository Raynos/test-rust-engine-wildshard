// From the trailer: hub/modules/trees/shapes.js at shard-showcase@65485a9eae81. Changed: `many` asks for more or fewer leaves with the same area.
// Trees grown in code: limbs that fork, and real leaves in clumps at the
// ends of them, each lit by the round of its own clump and of the whole crown.
import * as THREE from 'three';
import { Mesher, hex } from './mesh.js';
import { noise2, rng } from './rng.js';

const V = THREE.Vector3;

export const KINDS = {
  oak: { height: 11, trunk: 0.5, fork: 0.26, spread: 0.95, limbs: 6, depth: 4, clump: 1.65, flat: 0.72, leaves: 520, leaf: 0.24, colors: [0x2c4a1a, 0x4b6e24, 0x6e8a2e], bark: 0x5d4a38, dome: [4.3, 0.93, 0.36, 34] },
  linden: { height: 9.5, trunk: 0.3, fork: 0.3, spread: 0.7, limbs: 6, depth: 4, clump: 1.3, flat: 0.85, leaves: 470, leaf: 0.2, colors: [0x37591e, 0x5a7f2a, 0x869c38], bark: 0x6a5a48, dome: [2.9, 0.97, 0.26, 32] },
  apple: { height: 4.6, trunk: 0.17, fork: 0.32, spread: 1.0, limbs: 5, depth: 3, clump: 0.85, flat: 0.8, leaves: 330, leaf: 0.13, colors: [0x41611f, 0x6a8a30, 0x8aa045], bark: 0x6b5846, dome: [1.75, 0.95, 0.38, 20], fruit: [0xb5281a, 0.055, 1] },
  poplar: { height: 15, trunk: 0.26, fork: 0.12, spread: 0.2, limbs: 15, depth: 2, clump: 0.95, flat: 1.5, leaves: 420, leaf: 0.17, colors: [0x3b5f20, 0x5f8230, 0x84983e], bark: 0x75695a, crown: [0.25, 1.2, 0.25] },
  bush: { height: 1.7, trunk: 0.05, fork: 0.06, spread: 1.1, limbs: 7, depth: 2, clump: 0.5, flat: 0.8, leaves: 330, leaf: 0.1, colors: [0x35571f, 0x55772a, 0x7b8f38], bark: 0x59483a, crown: [1.1, 0.7, 1.1] },
};

/** where the limbs go and where clumps of leaves sit, the same at every level of detail */
function skeleton(k, seed) {
  const r = rng(seed), limbs = [], clumps = [], H = k.height;
  const grow = (from, dir, length, radius, depth) => {
    const pts = [[from.x, from.y, from.z, radius]]; let p = from.clone(), d = dir.clone();
    const n = depth === k.depth ? 5 : 4;
    for (let i = 1; i <= n; i++) {
      d.add(new V(r.range(-1, 1), r.range(-0.25, 0.7), r.range(-1, 1)).multiplyScalar(0.2)).normalize();
      p = p.clone().addScaledVector(d, length / n); pts.push([p.x, p.y, p.z, radius * (1 - 0.45 * i / n)]);
    }
    limbs.push({ pts, depth });
    if (depth <= 1) { clumps.push({ at: p, size: k.clump * r.range(0.7, 1.2) }); return; }
    const kids = depth === k.depth ? k.limbs : r.int(2, 3);
    for (let i = 0; i < kids; i++) {
      const a = (i + r.range(-0.3, 0.3)) / kids * 6.283 + depth, t = depth === k.depth ? r.range(0.45, 1) : 1, q = pts[Math.round(t * n)];
      const side = new V(Math.cos(a), 0, Math.sin(a)), up = r.range(0.35, 0.9);
      const nd = d.clone().multiplyScalar(0.55).addScaledVector(side, k.spread * r.range(0.7, 1.2)).add(new V(0, up * 0.5, 0)).normalize();
      grow(new V(q[0], q[1], q[2]), nd, length * r.range(0.55, 0.82), q[3] * 0.72, depth - 1);
    }
    if (depth <= 2 && r() < 0.7) clumps.push({ at: new V(...pts[n - 1]), size: k.clump * r.range(0.6, 0.9) });
  };
  if (k === KINDS.poplar) {
    limbs.push({ pts: [0, 1, 2, 3, 4, 5, 6].map((i) => [0.15 * noise2(i, seed.length), i / 6 * H * 0.93, 0.15 * noise2(i + 9, seed.length), k.trunk * (1 - i / 6.6)]), depth: 9 });
    for (let i = 0; i < 46; i++) { const t = 0.13 + 0.84 * i / 45, a = i * 2.4, w = Math.sin(Math.min(1, t * 1.35) * 2.2) * 1.15 * r.range(0.5, 1.1); clumps.push({ at: new V(Math.cos(a) * w, t * H, Math.sin(a) * w), size: k.clump * r.range(0.75, 1.15) * (1.1 - t * 0.45) }); }
  } else if (k === KINDS.bush) {
    for (let i = 0; i < 11; i++) { const a = r() * 6.28, d = 0.75 * Math.sqrt(r()); clumps.push({ at: new V(Math.cos(a) * d, r.range(0.4, 1.35) * (1.1 - d * 0.5), Math.sin(a) * d), size: k.clump * r.range(0.8, 1.2) }); }
    for (let i = 0; i < 5; i++) { const a = i * 1.3; limbs.push({ pts: [[0, 0, 0, 0.05], [Math.cos(a) * 0.3, 0.6, Math.sin(a) * 0.3, 0.03]], depth: 1 }); }
  } else grow(new V(0, -0.2, 0), new V(0.04, 1, 0.02), H * (k.fork + 0.12), k.trunk, k.depth);
  if (k.dome) {
    // fill the crown out to a round: the limbs alone end at one height, like a parasol
    const [R, up, low, n] = k.dome; let cx = 0, cz = 0; for (const c of clumps) { cx += c.at.x / clumps.length; cz += c.at.z / clumps.length; }
    const mass = Array.from({ length: 5 }, (_, i) => ({ a: i * 1.257 + r.range(-0.4, 0.4), y: r.range(0.25, 0.8), s: r.range(0.22, 0.5) }));
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n, a = i * 2.4 + r.range(-0.3, 0.3), ring = Math.sqrt(Math.max(0, 1 - (t * 1.5 - 0.5) ** 2)) * (t < 0.34 ? 0.82 + 0.5 * t : 1);
      let push = 0.68 + r.range(-0.1, 0.1); for (const m of mass) push += m.s * Math.max(0, Math.cos(a - m.a)) ** 3 * Math.max(0, 1 - Math.abs(t - m.y) * 2.2);
      clumps.push({ at: new V(cx + Math.cos(a) * ring * R * push, H * (low + (up - low) * t + r.range(-0.05, 0.05)), cz + Math.sin(a) * ring * R * push), size: k.clump * r.range(0.75, 1.2) });
    }
  }
  const mid = new V(); for (const c of clumps) mid.add(c.at); mid.multiplyScalar(1 / clumps.length); mid.y -= H * 0.08;
  let far = 0; for (const c of clumps) far = Math.max(far, c.at.distanceTo(mid));
  return { limbs, clumps, mid, far };
}

/** level 0 near (folded leaves), 1 middle, 2 far (few big leaves) */
export function tree(kind, seed, level, many = 1) {
  const k = KINDS[kind], s = skeleton(k, seed), r = rng(seed + level), wood = new Mesher(), p = [], n = [], c = [], x = [], idx = [];
  const bark = hex(k.bark), sides = [7, 5, 4][level];
  for (const l of s.limbs) {
    if (level === 2 && l.depth < k.depth - 1) continue; if (level === 1 && l.depth < 1) continue;
    const pts = l.pts.map((q) => [...q]);
    if (l.depth === k.depth || l.depth === 9) { pts[0][3] *= 1.5; pts.splice(1, 0, [pts[0][0], pts[0][1] + 0.45, pts[0][2], l.pts[0][3] * 1.08]); }
    wood.tube(pts, l.depth >= k.depth - 1 ? sides : Math.max(3, sides - 3), bark, { tip: bark.map((v) => v * 1.15), seed: l.pts[0][0] * 3 + l.depth, rough: 0.16, cap: false, extra: () => 0 });
  }
  const cols = k.colors.map((h) => hex(h)), per = Math.round(k.leaves * [1, 0.3, 0.07][level] * many), size = (k.leaf * [1, 1.75, 3.6][level]) / Math.sqrt(many), q = new THREE.Quaternion(), out = new V(), a = new V();
  for (const cl of s.clumps) {
    const hue = r(), count = Math.round(per * (cl.size / k.clump) ** 2);
    for (let i = 0; i < count; i++) {
      // most leaves on the shell of the clump, some inside
      out.set(r.gauss(), r.gauss(), r.gauss()).normalize(); const rad = cl.size * (0.35 + 0.65 * r() ** 0.45);
      const at = out.clone().multiplyScalar(rad); at.y *= k.flat; at.add(cl.at); if (at.y < 0.15) at.y = 0.15 + r() * 0.2;
      const crown = at.clone().sub(s.mid), open = Math.min(1, crown.length() / s.far);
      const N = out.clone().multiplyScalar(0.75).addScaledVector(crown.clone().normalize(), 0.75).add(new V(0, 0.28, 0)).normalize();
      q.setFromUnitVectors(new V(0, 1, 0), new V(r.range(-0.8, 0.8), 1, r.range(-0.8, 0.8)).addScaledVector(out, 0.8).normalize());
      const turn = r() * 6.28, cs = Math.cos(turn), sn = Math.sin(turn), L = size * r.range(0.7, 1.25), W = L * (level === 2 ? 0.46 : 0.34);
      const t = Math.min(1, Math.max(0, hue * 0.55 + r() * 0.35 + (out.y * 0.5 + 0.5) * 0.3 - 0.1)) * 1.999, e = Math.floor(t), g = t - e, col = cols[e].map((v, j) => (v + (cols[e + 1][j] - v) * g));
      const shade = (0.42 + 0.58 * open ** 1.4) * (0.6 + 0.4 * rad / cl.size) * (0.78 + 0.22 * (out.y * 0.5 + 0.5)) * r.range(0.85, 1.15);
      const base = p.length / 3, put = (u, v, w) => { a.set(u * cs - v * sn, w, u * sn + v * cs).applyQuaternion(q).add(at); p.push(a.x, a.y, a.z); n.push(N.x, N.y, N.z); c.push(col[0] * shade, col[1] * shade, col[2] * shade); x.push(1 + hue); };
      put(-L * 0.5, 0, 0); put(0, W, level ? 0 : L * 0.1); put(0, -W, level ? 0 : L * 0.1); put(L * 0.5, 0, -L * 0.06);
      idx.push(base, base + 2, base + 1, base + 2, base + 3, base + 1);
    }
  }
  const leaf = new THREE.BufferGeometry();
  leaf.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); leaf.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
  leaf.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); leaf.setAttribute('extra', new THREE.Float32BufferAttribute(x, 1)); leaf.setIndex(idx); leaf.computeBoundingSphere();
  return { wood: wood.geometry(), leaf };
}
