// The clouds' shade in the land's picture: its fourth channel never touches 0 or 255, which the cook takes for the edges of holes, and there is sun
// and shade in it. node tools/shade.ts <pack>
import { fileURLToPath } from 'node:url';
import { readPack, type OpenPack } from '@engine2/sdk/read';
import { CHANNEL } from '../parts/shade.ts';

export function shadeFaults(open: OpenPack, say: (line: string) => void = () => {}): string[] {
  const faults: string[] = [], land = open.pack.textures.filter((t) => t.name === 'land colour');
  if (land.length !== 1) return [`${land.length} pictures called "land colour", not one`];
  const at = open.u8(land[0].rgba, 4), n = at.length / 4; let least = 255, most = 0, half = 0, all = 0;
  for (let i = 3; i < at.length; i += 4) { const v = at[i]; least = Math.min(least, v); most = Math.max(most, v); if (v <= CHANNEL.half + 5) half++; if (v >= CHANNEL.all - 5) all++; }
  say(`the land's fourth channel goes from ${least} to ${most}; ${(half / n * 100).toFixed(1)} % lies in full shade, ${(all / n * 100).toFixed(1)} % in full sun`);
  if (least < CHANNEL.half || most > CHANNEL.all) faults.push(`the land's fourth channel goes from ${least} to ${most}, and only ${CHANNEL.half} to ${CHANNEL.all} are the shade's`);
  if (half < 0.02 * n || all < 0.02 * n) faults.push(`the land has hardly any ${half < 0.02 * n ? 'shade' : 'sun'}`);
  return faults;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const faults = shadeFaults(readPack(process.argv[2]), console.log);
  for (const f of faults) console.log(`FAULT ${f}`);
  process.exitCode = faults.length ? 1 : 0;
}
