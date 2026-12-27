# Signal Dunes

The clean-room Signal Dunes as an Engine 2 zone, world only. `source.json` names the room's commit.
`wshard build signal-dunes` makes the full version, `--variant travel` the one for the grid.

## How it stands (2026-12-22)

- Newest packs: `out/signal-dunes.travel.wspack` 2ab820037fd28a5f, `out/signal-dunes.wspack`
  78e70533151c52f6 (built once, not cooked).
- **Fits the budget:** 77% of the triangles from 400 m, where 85% is the goal. No crack in 218 cuts.
- **Border:** with the road ring before the newest, near by only 18 cm was open, on the west at 91
  to 92 m. That was the ring's, and the newest ring repairs it, not cooked yet. At the 8 m step
  212 m of the south side opened, most likely the cook's fault. The next cook has to show both.

## The edge (`src/edge.ts`)

Only the sand and the top row of the wall lie on the 250 m line, and that row takes the land's own
points exactly: a rounded copy opens gaps. All else stops 2 cm short. One of the 891 points still
differs, by 19 cm, at the south canyon mouth (x 69).

## Under the Sink (`src/undercroft.ts`)

The travel version has the room's Undercroft, built by the room's own plan and models. The room puts one on its landing by a
touch at the Sink; here a well is open in the Sink's floor, and a stair goes down its east side.

| Place             | x, y, z       | From there                       |
| ----------------- | ------------- | -------------------------------- |
| Head of the stair | 66, -24, 98   | the Sink's floor, between posts  |
| Landing           | 64, -30, 86   | turn round, ramp down beside it  |
| Hall of Wardens   | 64, -38, 104  | east door, or west to Reliquary  |
| Reliquary         | 32, -38, 111  |                                  |
| Echoing Stair     | 79, -38, 130  | stair west along its south side  |
| Hidden Vault      | 32, -54, 135  |                                  |
| Choir Loft        | 45, -54, 149  | stair east, then its south-east  |
| Cantor's Chamber  | 64, -86, 172  | past the great glass, to the west |
| Supply room       | 33, -86, 171  | the deepest room                 |

- All five chords count as found: every door is open. The chimes hang high, as in the room before its wardens are beaten.
- The lamps are worked out at each point when the zone is built, by the room's own rule. The daylight under the eight bronze
  grilles is worked out in the shader, as in the room, and each has a beam of light (`shaders/beam.ts`).
- Nothing of it is drawn from farther than 260 m, and the mouth of the well from 700 m.

## Left out, and open

- Storms, night, people and animals; the camels stand still. The full version has no Undercroft.
- In the Undercroft: single grains of dust, chests, the counterweight's and the doors' movement, and one's lantern.
- Light shafts, contact shadows, footprints, blowing sand, smoke, and the painted market ground.
- The well pool mirrors only what is on screen.
- The notice board is drawn with this machine's fonts: another machine may give other bytes.
- Sand and rock lie within 50 cm of each other in three places of 500 to 1,300 square metres.
