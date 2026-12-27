import type { SaveData } from '../../../cuts/types.ts';

export interface RailSite {
  camp: string;
  poi: string;
  kind: 'signal' | 'station' | 'camp';
  x: number;
  z: number;
  yaw: number;
  news: string;
}

// The guards stand up the line from the places they keep shut. Coordinates
// are the shack door, platform reference or cook fire, not the guard ring.
export const RAIL_SITES: readonly RailSite[] = [
  { camp: 'sorrow.east_portal', poi: 'east_portal', kind: 'signal', x: 435.5, z: 191.5, yaw: Math.PI / 2, news: 'East signal clear. The line crew is back.' },
  { camp: 'sorrow.west_portal', poi: 'west_portal', kind: 'signal', x: 106, z: 397.5, yaw: -Math.PI / 2, news: 'West signal clear. The stove is lit.' },
  { camp: 'sorrow.rail_guards', poi: 'brasscap_halt', kind: 'station', x: 264, z: 206, yaw: 0, news: 'Brasscap Halt is taking passengers.' },
  { camp: 'sorrow.narrows', poi: 'tin_camp_east', kind: 'camp', x: 392, z: 196, yaw: 0.7, news: 'The Narrows is open to freight.' },
  { camp: 'sorrow.widows_bend', poi: 'tin_camp_basin', kind: 'camp', x: 264, z: 270, yaw: 1.4, news: 'The wagons are back at Widow’s Bend.' },
  { camp: 'sorrow.gate_rock', poi: 'tin_camp_west', kind: 'camp', x: 128, z: 378, yaw: 2.1, news: 'The freight hands are cooking at Gate Rock.' },
];

export const siteByCamp = new Map(RAIL_SITES.map(s => [s.camp, s]));
export const siteByPoi = new Map(RAIL_SITES.map(s => [s.poi, s]));
export const guardFlag = (id: string) => 'rail:guard:' + id;
export const openFlag = (site: RailSite) => 'rail:open:' + site.poi;

export function railMask(flags: SaveData['flags']): number {
  let mask = 0;
  for (let i = 0; i < RAIL_SITES.length; i++) if (flags[openFlag(RAIL_SITES[i]!)]) mask |= 1 << i;
  return mask;
}
