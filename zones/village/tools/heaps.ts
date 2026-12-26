// The two hay carts and the three haystacks: a hidden core throws the heap's shadow. Says where a core shows. node tools/heaps.ts <pack>
import { fileURLToPath } from 'node:url';
import { readPack, type OpenPack } from '@engine2/sdk/read';

const HEAPS = { cart: 2, haystack: 3 }, CLOSE = 0.002;     // metres

/** Boxes in the zone's own metres, one for each copy, as [least x, y, z, most x, y, z]. */
function boxes(open: OpenPack, name: string): number[][] {
  const { pack } = open;
  return pack.instances.filter((i) => pack.meshes[i.mesh].name === name).flatMap((i) => {
    const pos = open.f32(pack.meshes[i.mesh].pos, 3), xf = open.f32(i.xf, 12);
    return Array.from({ length: i.xf.n }, (_, k) => {
      const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
      for (let p = 0; p < pos.length; p += 3) for (let c = 0; c < 3; c++) {
        const r = k * 12 + c * 4, v = xf[r] * pos[p] + xf[r + 1] * pos[p + 1] + xf[r + 2] * pos[p + 2] + xf[r + 3];
        box[c] = Math.min(box[c], v); box[c + 3] = Math.max(box[c + 3], v);
      }
      return box;
    });
  });
}

/** The load of a cart ends on its boards, whose tops are so far above its wheels' foot. */
const BOARDS = 0.875;
function hanging(open: OpenPack): string[] {
  const { pack } = open, feet = pack.instances.filter((i) => pack.meshes[i.mesh].name === 'cart straw').flatMap((i) => { const xf = open.f32(i.xf, 12); return Array.from({ length: i.xf.n }, (_, k) => xf[k * 12 + 7]); });
  return boxes(open, 'cart straw').flatMap((box, i) => (box[1] - feet[i] < BOARDS - 0.01 ? [`cart ${i}: its hay hangs to ${(box[1] - feet[i]).toFixed(3)} m, and the boards are at ${BOARDS}`] : []));
}

/** Every core lies inside its skin, on the same foot. */
export function heapFaults(open: OpenPack, say: (line: string) => void = () => {}): string[] {
  const faults = hanging(open);
  for (const [name, count] of Object.entries(HEAPS)) {
    const skins = boxes(open, `${name} straw`), cores = boxes(open, `${name} core`);
    if (skins.length !== count || cores.length !== count) { faults.push(`${name}: ${skins.length} skins and ${cores.length} cores, not ${count} of each`); continue; }
    skins.forEach((skin, i) => {
      const core = cores[i], room = core.map((v, c) => c < 3 ? v - skin[c] : skin[c] - v), text = room.map((v) => v.toFixed(3)).join(' ');
      say(`${name} ${i}: room inside the skin, least x y z, most x y z: ${text}`);
      if (Math.min(...room) < -CLOSE) faults.push(`${name} ${i}: the core sticks out by ${(-Math.min(...room)).toFixed(3)} m`);
      if (Math.abs(room[1]) > CLOSE) faults.push(`${name} ${i}: the core's foot is ${room[1].toFixed(3)} m above the skin's`);
    });
  }
  return faults;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const faults = heapFaults(readPack(process.argv[2]), console.log);
  for (const f of faults) console.log(`FAULT ${f}`);
  process.exitCode = faults.length ? 1 : 0;
}
