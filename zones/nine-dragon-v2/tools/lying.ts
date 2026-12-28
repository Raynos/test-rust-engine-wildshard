// The lamps that lie in the damp paving of the Night Market, as the room lays them by hand (its src/districts/night-market/colours.ts): seven numbers each, place, colour and half its breadth.   node tools/lying.ts
import { writeFileSync } from 'node:fs';
import { room } from '../src/room.ts';

const { at } = Object.entries(room.districts as Record<string, (o: object) => any>).find(([k]) => k.includes('/night-market/'))![1]({ phone: false }), all = room.lying(at) as { at: number[]; colour: number[]; power: number; wide: number }[];
const rows = all.flatMap((l) => [...l.at, ...l.colour.map((c) => c * Math.min(1, l.power / 45) / Math.max(...l.colour, .01)), l.wide / 2].map((v) => +v.toFixed(4)));
writeFileSync(new URL('../assets/lying.json', import.meta.url), `${JSON.stringify(rows)}\n`); console.log(all.length, 'lamps round', at);
