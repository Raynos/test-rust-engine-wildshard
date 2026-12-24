# What waits for the next cook

> Written by: Claude, 2026-12-24. All zones are cooked anew together, so that
> nobody downloads a zone twice. Whoever finds something for that cook adds it
> here, with its place and with what will prove it.

**Ready** means that the change is written; "branch" means that it isn't on main
yet. An entry leaves this list when its proof has run on the new file.

| No. | Zone | What | State |
| --- | --- | --- | --- |
| 1 | all | Truer blocks for pictures | ready, branch |
| 2 | Mossgate | Painter's noise twice as large | ready, branch |
| 3 | Sky Reach | Pond floors hold people | ready, branch |
| 4 | Sky Reach | The wall under the roads: its foot | main, d4bc8228 |
| 4 | Sky Reach | The same wall under the gates | ready, branch |
| 5 | Pine Hollow | Cliffs open at the back | ready but for one, branch |
| 6 | Brasscap | A strut of the Powder Hoist | to do |
| 7 | six zones | Leaves seen from behind, far off | cause to prove |
| 8 | Cratefall | Ridge of the long dark roof | to do |

## 1. Truer blocks for pictures

A block of 4 x 4 texels has one line through all four channels. Where channels
have nothing to do with each other, such as the two slopes of a relief, the block
shows as a flat square. `cook renew` now writes such blocks in whichever way is
nearest, mostly with a line of its own for one channel. The page's reader stays
as it is.

- **Place:** every tile that is under 28 dB in the cook's own blocks. Strongest in
  Cratefall's rock, dirt and grass reliefs and in Brasscap's `texture-1`.
- **Proof:** `cargo run --release -p cook --example blocks -- <packs>` finds no
  tile with a channel further off than before by more than 1 of 255. The tests
  `bends`, `cracks` and `puffs` pass on a Mac, as 8 of theirs need a graphics card.
  All others pass, and the page's reader gives the same 2,000,000 blocks as before. Then
  pairs of pictures of those reliefs from near by.
- **Megabytes:** 0.35 MB more over all zones, of which Signal Dunes 0.12, Cratefall
  0.11 and Brasscap 0.05. Measured on all pictures with such tiles, the large ones too.

## 2. Mossgate: the painter's noise twice as large

Its four channels are four noises, more than any block can hold, so entry 1 alone
leaves the squares. With twice the texels a block covers half as much ground. Every
other texel is the old one and those between are the mean.

- **Place:** the dam at the pond, where the squares are 43 cm wide.
- **Proof:** a pair of pictures of the dam from near by without squares, and one of
  the meadow in which nothing else has changed.

## 3. Sky Reach: pond floors hold people

In the room one wades 18 cm deep on a hidden floor. The cook took it away, since
only water is drawn there, and people walk on the bed, up to 3.9 m down.

- **Place:** The Windfall, around 18, 19.4, -70, 577 m2; and the pond of Lowmere,
  around 20, -190.8, -150.
- **Proof:** the cook no longer warns of either `shallows`, and a walk through both
  ponds stays 18 cm under the water and comes out on the bank.

The cook's warnings about `roots` (188 m2) and `root stems` (123 m2) need no cure:
nearly all of that is the underside of the islands' rock.

## 4. Sky Reach: the foot of the wall under the roads

Where the zone has no land at its edge, the rock under the road ended in a straight
cut. It now hangs in ledges and ends unevenly.

- **Place:** the border on all four sides, for one the north-east corner, from 190,
  -15, -190 towards 250, -30, -250.
- **Proof:** the twelve pairs of pictures already looked at, once more on the new
  file, and one from the road.
- **Better still, but no worse than online now:** in full sun the east wall looks
  like cut paper there.

**The same wall under the four gates.** It stops on both sides of each gate and never
closes below it. From below, one looks through under the road into the clouds. Now the
ledged wall goes on there, 25 cm out from the border, behind the gate's island and the
sill. This is ready on the branch.

- **Place:** the middle of each side, x or z = 250 or -250, from just under the road to
  the wall's foot. The opening along the side, 12 m down: north -22.5 to 10.4, east
  -13.1 to 10.6, south -7.5 to 7.9, west -10.5 to 10.4. Only the north gate has been
  seen open in pictures, from about y -13 to -58.
- **It should also cure** a dark wedge of the cliff that sticks out of the sill at the
  east gate, near 249, -0.1, -8, about 3 m long, and the ring's complaint about the
  south gate at 8.7, -3.8, 250.2.
- **Checked on made-up sides only:** a test sends rays at a wall with the four widths
  above. None goes through down to y -44, where the ragged foot may begin; with the old
  wall 5,720 go through at the north gate.
- **Proof:** the ring of Sky Reach on its real pack, without those two complaints and
  without a new one. Pictures of all four gates, old and new, from the zone's side and
  from the road's, 80 and 250 m away and below the road: no sky between the road and the
  foot, and on today's file the north gate shows its hole. A flight past all four.
- **Watch:** the rule holds for every zone with free rock on both sides of a gate. Run
  the ring for all ten zones and name those that change.

## 5. Pine Hollow: cliffs open at the back

Each of the 170 placed cliffs is a scanned shell without a back, and people and mounts
get in behind: test walkers behind 157 of them. All come from three scans in `cover()`
(`src/cover.ts`): `mountainside`, `namaqualand_cliff_01` and `rock_face_02`.

- **Cure, ready on the branch:** each scan has one rim, and a cone from it to a point
  behind the rock closes it (`src/closed.ts`), drawn and solid, with about 115 more
  triangles for each scan. Checked on the shapes alone: no open edge is left, no road is
  nearer than 12 m to its middle line, and only loose rocks, stumps and trunks end up
  inside. Not built, walked or looked at yet.
- **Place, two traps for riders:** -64.67, -0.25, 144.73 and -100.39, 19.67, -81.78;
  nearly one more at -179.95, 38.87, -100.57.
- **Place, the easiest openings on foot:** -64.7, 2.4, 142.7; -165.8, 51.0, -189.0;
  -126.9, 68.6, -136.5; 89.1, 9.0, -229.4; 102.9, 21.7, -226.7.
- **Place, another cause:** the crag at the gate, cut open for the passage, at 121.3,
  13.1, -120.2. The cut edge needs a wall to the passage. To do.
- **Proof:** the same walkers, and the rides of boar, elk and horse, on the new file: no
  trap, and nobody behind a cliff's face. Pictures of the cliffs from the front stay as
  they are; from the side and from behind they show rock where one saw through it.

## 6. Brasscap: a strut of the Powder Hoist

- **Place:** x -146.00, y -111.53, z 41.45: in the middle under the pier's deck, a
  metre below its floor (`src/room/world/places/houses.ts`, "the hoist house").
- **Proof:** to be filled in together with what is wrong there.

## 7. Leaves seen from behind lose the sun far off

In the Village leaves are now wound along their normals, which cured the sunny side.
Seen from the shaded side, two of three trees get darker between 80 and 160 m, by 26
and 33% of their light. The likely cause, read in the code and not yet proven by a
picture: the engine turns the normal of a face seen from behind (`ws_pixel` in
`entry.wgsl`). The leaf's own shader turns it back, so near by a leaf keeps its light
from either side. The painted far look doesn't, so the sunny leaves on a crown's far
side, seen from behind through its gaps, lose the sun.

The cure is one for all zones whose shaders turn it back: Village, Nalati, Mossgate,
Cratefall, Driftwood and Sky Reach. The cook marks such materials, and the painted
look of a marked one keeps its normal. That needs a change in the renderer too.
Missing light from behind isn't the cause: the painted look has it, and what it lacks
costs only 3% on a round crown.

To settle before it is written:

- The mark needs one bit in a cluster's flags. The low eight are taken, and bits 8 to
  31 hold a leaf's number of points and its width, which an older reader must not
  misread.
- Marked and unmarked surfaces must not end up in one painted cluster. The cook keeps
  surfaces with different flags apart, but the farthest steps join several into one;
  what the mark does there is open.
- Clusters that light themselves need no change.

| Tree at x, z | 10 m | 40 m | 80 m | 160 m |
| --- | --- | --- | --- | --- |
| oak, 51.3, -157.3 | 112 | 115 | 116 | 96 |
| linden, 47, -17 | 128 | 132 | 131 | 114 |
| linden, 112.1, -28 | 119 | 128 | 130 | 122 |

- **Place:** the trees above; the numbers are their mean green, of 255.
- **Proof:** first a test build that leaves out the turn for painted leaves, to prove
  the cause. Then, on the new file, the same strip of pictures (20 degrees above the
  crown's middle, on the line of the sun, 1964 rows): no step over 10 on either side.

## 8. Cratefall: the ridge of the long dark roof

At step 5 the roof's ridge sinks to y 9.03 at its near end, while the narrow cap on
it (y 9.12 to 9.34) stays. From about 270 m on, at 982 rows, the edge shimmers
faintly. Cap and roof as one shape would cure it in the zone's source.

- **Place:** from 38.38, 9.19, 99.94 to 44.62, 9.19, 116.50.
- **Proof:** still pictures from 270 to 400 m at 982 rows differ nowhere along the
  ridge.
