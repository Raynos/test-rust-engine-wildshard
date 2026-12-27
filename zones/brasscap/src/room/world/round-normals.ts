/** Lets a frame through each time `ms` of work are done; never, if that is Infinity (behind the loading screen). */
export function breather(ms: number): () => Promise<void> | undefined {
  let start = performance.now();
  return () => {
    if (performance.now() - start < ms) return undefined;
    return new Promise((r) => setTimeout(() => {
      start = performance.now();
      r();
    }));
  };
}

/**
 * The ground's rounded normals, one to a vertex (x, y, z in a signed byte each): the mean of the
 * faces that meet there, by area. The rock is drawn by its true facets; these are for what is not
 * faceted in life, loose sand and scree, and for telling ground from wall without the answer
 * jumping from one triangle to the next. The baked chunks repeat a vertex where two meet, so the
 * sums are pooled by place first: no seam shows at a chunk's edge.
 *
 * Only `chunks` are worked out, in the order of their points; the rest of the list is left at nought.
 */
export async function roundedNormals(
  pos: Float32Array, idx: Uint16Array, chunks: { vo: number; v: number; io: number; i: number }[], breathe: ReturnType<typeof breather>,
): Promise<Int8Array> {
  const n = pos.length / 3;
  const acc = new Float32Array(n * 3);
  const inOrder = [...chunks].sort((a, b) => a.vo - b.vo);
  for (const c of inOrder) {
    for (let t = c.io; t < c.io + c.i; t += 3) {
      const a = (c.vo + idx[t]!) * 3;
      const b = (c.vo + idx[t + 1]!) * 3;
      const d = (c.vo + idx[t + 2]!) * 3;
      const ax = pos[a]!, ay = pos[a + 1]!, az = pos[a + 2]!;
      const ux = pos[b]! - ax, uy = pos[b + 1]! - ay, uz = pos[b + 2]! - az;
      const vx = pos[d]! - ax, vy = pos[d + 1]! - ay, vz = pos[d + 2]! - az;
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      acc[a] += nx, acc[a + 1] += ny, acc[a + 2] += nz;
      acc[b] += nx, acc[b + 1] += ny, acc[b + 2] += nz;
      acc[d] += nx, acc[d + 1] += ny, acc[d + 2] += nz;
    }
    const wait = breathe();
    if (wait) await wait;
  }
  // pool the sums of vertices that stand at one place (to a sixteenth of a metre), by a table of their places
  // (over the whole list in one go, with a Map for the places, all this held the picture 110 ms just after the title)
  const count = inOrder.reduce((s, c) => s + c.v, 0);
  const slots = 2 ** Math.ceil(Math.log2(Math.max(8, count * 2)));
  const place = new Int32Array(slots); // (a vertex and one, or nought)
  const key = new Float64Array(slots);
  const rep = new Uint32Array(n);
  for (const c of inOrder) {
    for (let i = c.vo; i < c.vo + c.v; i++) {
      const x = Math.round(pos[i * 3]! * 16) + 8192, y = Math.round(pos[i * 3 + 1]! * 16) + 4096, z = Math.round(pos[i * 3 + 2]! * 16) + 8192;
      const k = x * 1073741824 + y * 32768 + z;
      let s = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) >>> 0;
      s = (s ^ (s >>> 15)) & (slots - 1);
      while (place[s] && key[s] !== k) s = (s + 1) & (slots - 1);
      if (!place[s]) {
        place[s] = i + 1;
        key[s] = k;
        rep[i] = i;
      } else {
        const j = (rep[i] = place[s]! - 1);
        acc[j * 3] += acc[i * 3]!;
        acc[j * 3 + 1] += acc[i * 3 + 1]!;
        acc[j * 3 + 2] += acc[i * 3 + 2]!;
      }
    }
    const wait = breathe();
    if (wait) await wait;
  }
  const out = new Int8Array(n * 4);
  for (const c of inOrder) {
    for (let i = c.vo; i < c.vo + c.v; i++) {
      const j = rep[i]! * 3;
      const x = acc[j]!, y = acc[j + 1]!, z = acc[j + 2]!;
      const l = Math.hypot(x, y, z) || 1;
      out[i * 4] = Math.round((x / l) * 127);
      out[i * 4 + 1] = Math.round((y / l) * 127);
      out[i * 4 + 2] = Math.round((z / l) * 127);
    }
    const wait = breathe();
    if (wait) await wait;
  }
  return out;
}
