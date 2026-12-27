# Signal Dunes

The clean-room Signal Dunes as an Engine 2 zone, world only. `source.json` names the room's commit.
`wshard build signal-dunes` makes it. There is one version, and it is the room.

## The edge (`src/edge.ts`)

Only the sand and the top row of the wall lie on the 250 m line, and that row takes the land's own
points exactly: a rounded copy opens gaps. All else stops 2 cm short. One of the 891 points still
differs, by 19 cm, at the south canyon mouth (x 69).

## Under the Sink (`src/undercroft.ts`)

The room's Undercroft, built by the room's own plan and models. As in the room, one is put on its landing at the Sink: here by
a door (E, or the button on a phone; `zone.winds.door`). The ropes at the landing and in the supply room lead out again.

| Place             | x, y, z       | From there                       |
| ----------------- | ------------- | -------------------------------- |
| Landing           | 64, -30, 86   | turn round, ramp down beside it  |
| Hall of Wardens   | 64, -38, 104  | east door, or west to Reliquary  |
| Reliquary         | 32, -38, 111  |                                  |
| Echoing Stair     | 79, -38, 130  | stair west along its south side  |
| Hidden Vault      | 32, -54, 135  |                                  |
| Choir Loft        | 45, -54, 149  | stair east, then its south-east  |
| Cantor's Chamber  | 64, -86, 172  | past the great glass, to the west |
| Supply room       | 33, -86, 171  | the deepest room                 |

- All five chords count as found: every door is open. The chimes hang high, as in the room before its wardens are beaten.
- The lamps are worked out at each point when the zone is built, by the room's own rule.
- Nothing of it is drawn from farther than 260 m.

## Left out, and open

- Storms, night, people and animals; the camels stand still.
- In the Undercroft: single grains of dust, chests, the counterweight's and the doors' movement, and one's lantern.
- Light shafts, contact shadows, footprints, blowing sand, smoke, and the painted market ground.
- The town's pool mirrors its palms and houses from a picture that the build paints, so people and camels don't show in it.
- The far rampart, the outer islands and the dunes past the square are a picture round the sky (`src/beyond.ts`): one can't go there.
- Those far pictures make the build slow: 258 s with them, 33 s before (27 December 2026). They are painted anew at every build, though they only
  change with the hour, the room's commit, `src/beyond.ts`, `src/haze.ts` and `around` in the kit. The kit keeps nothing between builds yet.
- The notice board is drawn with this machine's fonts: another machine may give other bytes.
- Sand and rock lie within 50 cm of each other in three places of 500 to 1,300 square metres.
