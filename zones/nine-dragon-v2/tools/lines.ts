// The lamps that lie as long lines in the damp paving of every street but the Night Market (whose own are tools/lying.ts): the room picks at most 16 for each of these districts by hand, in their look.ts, and `lines()` in its src/look/light/lines.ts
// draws them. Here are the same picks, out of the same lamps, into assets/lines.json: for each district the box that its damp ground lies in, and eight numbers a lamp, its place, its reach, its colour times its power, and how wide a thing shines.   node tools/lines.ts
import { readFileSync, writeFileSync } from 'node:fs';
import { room, type Lamp } from '../src/room.ts';

type Line = { at: readonly number[]; colour: readonly number[]; power: number; reach: number; wide: number };
const read = (f: string): any => JSON.parse(readFileSync(new URL(`../assets/${f}`, import.meta.url), 'utf8'));
const strongest = (all: readonly Lamp[], most: number): Line[] => all.filter((l) => l.kind !== 'room').sort((a, b) => b.power - a.power).slice(0, most).map((l) => ({ ...l, wide: l.kind === 'sign' ? .7 : .22 }));
const times = (all: Line[], power: number, o: { colour?: readonly [number, number, number]; wide?: number; thin?: number } = {}): Line[] => all.map((l) => ({ ...l, power: l.power * power, colour: l.colour.map((c, i) => c * (o.colour?.[i] ?? 1)), wide: o.wide ?? l.wide * (o.thin ?? 1) }));
const warm = (all: readonly Lamp[]): Line[] => times(strongest(all.filter((l) => l.kind !== 'sign' && l.colour[1] > .4), 14), .2).map((l) => ({ ...l, colour: [1, .66, .36] }));
/** the pink fish on the river's far bank, which hangs on the ferry's house there: src/shaders/city.ts has its lamps too */
const fish = (): number[] => { const r = read('river.json') as number[]; for (let i = 0; i < r.length; i += 7) if (r[i + 3]! > 3 && r[i + 5]! > 2 * r[i + 4]! && r[i]! > -42) return r.slice(i, i + 3); throw new Error('no pink lamp on the far bank in assets/river.json'); };
/** the middles of the Kitchen Line's stalls: x and z */
const COOKS = [[-164.6, -34.6, 50], [-166.9, -30.6, 62], [-168.8, -26.4, 62], [-170.7, -22.2, 66], [-179, 3.55, 180], [-182.35, 6.9, -90], [-180.1, 10.25, 0], [-139.8, -49.9, -90], [-139.8, -46.1, -90]].map(([x, z, turn]) => [x! + Math.sin(turn! * Math.PI / 180), z! + Math.cos(turn! * Math.PI / 180)] as const);
const colourful = ({ colour: c }: Lamp): number => (Math.max(...c) - Math.min(...c)) / Math.max(...c);

const PICKS: Record<string, (all: Lamp[]) => Line[]> = {
  riverside: (all) => { const near = all.filter((l) => l.kind !== 'room' && l.at[0] < -50); return [...[40, 34, 9.5].flatMap((p) => near.filter((l) => l.power === p)).slice(0, 15).map((l) => ({ ...l, ...(l.colour[1] < .3 ? { power: l.power * .24 } : { power: l.power * .36, colour: [1, .55, .2] }), wide: .12 })), { at: fish(), colour: [1, .12, .3], power: 30, reach: 8, wide: .1 }]; },
  'riverside-street': (all) => times(strongest(all, 12), .6, { wide: .14 }),
  'red-door': (all) => all.filter((l) => l.kind === 'lamp' && l.colour[2] < .45 && l.power >= 13 && l.power <= 22).sort((a, b) => a.colour[1] - b.colour[1] || b.power - a.power).slice(0, 16).map((l) => ({ ...l, power: l.power * .8, wide: .14 })),
  'hum-street': (all) => times([...strongest(all.filter((l) => l.at[2] < -158.3), 7), ...strongest(all.filter((l) => l.kind === 'sign' && l.at[2] < -139.9 && l.at[2] >= -158.3), 5)], .6, { colour: [1, .82, .55] }),
  'dragon-gate': (all) => { const out: Lamp[] = []; for (const l of all.filter((l) => l.kind !== 'room' && l.at[1] > 251.6 && l.at[1] < 256 && l.at[0] > -18.6 && l.at[0] < 14 && l.at[2] > 85 && l.at[2] < 105 && l.power >= 20).sort((a, b) => colourful(b) * Math.sqrt(b.power) - colourful(a) * Math.sqrt(a.power))) if (out.length < 16 && out.every((q) => Math.hypot(q.at[0] - l.at[0], q.at[2] - l.at[2]) > 2.5)) out.push(l); return out.map((l) => ({ ...l, power: l.power * .6, wide: l.kind === 'sign' ? .7 : .25 })); },
  // (these hang in the room's look.ts, not in its shapes: src/dressed.ts, MORE)
  'black-streets': () => (read('more-lamps.json')['black-streets'] as Lamp[]).filter((l) => l.at[1] < 28).slice(0, 16).map((l) => ({ ...l, power: l.power * (l.colour[2] > l.colour[0] ? .5 : 2.8), wide: .11 })),
  'kitchen-line': (all) => { const near = (l: Lamp): number => Math.min(...COOKS.map(([x, z]) => Math.hypot(l.at[0] - x, l.at[2] - z))) + (l.at[1] > 254 ? 99 : 0); return times(all.filter((l) => l.kind === 'lamp').sort((a, b) => near(a) - near(b)).slice(0, 16).map((l) => ({ ...l, wide: .1 })), .25, { colour: [1, .68, .45] }); },
  'engine-row': (all) => all.filter((l) => l.at[0] > -229.6 && l.at[1] < 455.51 && l.colour[0] >= l.colour[2]).sort((a, b) => b.power - a.power).slice(0, 14).map((l) => ({ ...l, power: Math.min(l.power, 22) * .25, wide: .5 })),
  foundry: (all) => times(strongest(all, 14), .5, { thin: .6 }),
  'foundry-rolls': (all) => times(strongest(all, 10), .2, { thin: .16 }),
  'station-road': (all) => times(strongest(all.filter((l) => l.at[1] > 251 && l.at[1] < 257), 14), .3, { colour: [1, .8, .6] }).map((l) => ({ ...l, colour: [1, l.colour[1]!, l.colour[2]!] })),
  // (its own metres; `moved` below brings them to the city's)
  'the-well': (all) => { const turn = (l: Lamp): number => Math.atan2(l.at[0], l.at[2]) * 180 / Math.PI, near = all.filter((l) => l.at[1] > 1 && l.at[1] < 6.5 && turn(l) < 6 && turn(l) > -62 && Math.hypot(l.at[0], l.at[2]) < 41.5); return [...near.filter((l) => l.kind === 'sign'), ...near.filter((l) => l.kind !== 'sign').sort((a, b) => b.power - a.power)].slice(0, 14).map((l) => ({ ...l, power: l.kind === 'sign' ? Math.max(8, l.power * .65) : l.power * .24, wide: l.kind === 'sign' ? .3 : .14 })); },
  'west-market': warm, 'porters-row': warm,
};
const out: { district: string; box: number[]; first: number; many: number }[] = [], lamps: number[] = [], round = (v: number): number => +v.toFixed(3);
for (const [path, draw] of Object.entries(room.districts) as [string, (o: { phone: boolean }) => any][]) {
  const district = path.split('/').at(-2)!, pick = PICKS[district]; if (!pick) continue;
  const d = draw({ phone: false }), at = [d.at?.x ?? 0, d.at?.y ?? 0, d.at?.z ?? 0], g = d.look.wet.build(), P = g.getAttribute('position'), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (let i = 0; i < P.count; i++) [P.getX(i), P.getY(i), P.getZ(i)].forEach((v, a) => { lo[a] = Math.min(lo[a]!, v + at[a]!); hi[a] = Math.max(hi[a]!, v + at[a]!); });
  const lines = pick(d.lamps ?? []); out.push({ district, box: [...lo.map((v) => round(v - .1)), ...hi.map((v) => round(v + .1))], first: lamps.length / 8, many: lines.length });
  for (const l of lines) lamps.push(...l.at.map((v, a) => round(v + (district === 'black-streets' || (district === 'riverside' && l.reach === 8 && l.power === 30) ? 0 : at[a]!))), l.reach, ...l.colour.map((c) => round(c * l.power)), round(l.wide));
}
if (out.length !== Object.keys(PICKS).length) throw new Error(`only ${out.length} of ${Object.keys(PICKS).length} districts found`);
writeFileSync(new URL('../assets/lines.json', import.meta.url), `${JSON.stringify({ districts: out, lamps })}\n`);
console.table(out.map((o) => ({ ...o, box: o.box.map(Math.round).join(' ') }))); console.log(lamps.length / 8, 'lamps');
