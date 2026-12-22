// How far each island has been moved from where the chart has it, in metres [east, south].
//
// Everything that stands on an island is written in chart coordinates (the x and z you read off the map) and goes
// through layout.ts `on` or `pin`, which add the island's move. So to move an island, write its move here: its land,
// pads, trails, buildings, people, things to find, lairs, docks, moorings and calm water all go with it. What
// belongs to the open sea or the Dry Deep stays: afterwards check sea lanes, race rings, risers and the roots below.
//
// Even numbers only: the land is baked on a 2 m grid, and an even move bakes the very same island.
// tests/island-moves.test.ts moves islands about and checks that what stands on them went along.
import { ASIDE, travel } from '../../travel.ts';
export const MOVES: Readonly<Record<string, readonly [number, number]>> = travel.on ? ASIDE : {};
