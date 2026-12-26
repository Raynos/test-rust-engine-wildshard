# The one recook of all ten zones

> Written by: Claude, 2026-12-24. All ten zones are cooked anew once, together, so
> that nobody downloads a zone twice. This is the list of what goes in.

**The rule.** Only what says **yes** under "Proven" when the list is frozen goes in. What
says **on the file** goes in too, and is checked on the recook's own file (see below).
After that nobody touches the cook's code or a zone's source until all ten zones are
cooked and photographed. Trials run on numbers, without a cook. The cloud is off; what is
marked as built or proven there was read before that.

**The hard stops.** The recook's script refuses a zone unless all five hold. The script
has not run on a zone yet.

1. **The source is on main.** Whoever builds a pack stamps it with its commit. A pack is
   refused without a stamp, with another sum, with a commit that isn't on main, or if main
   has changed since in what the pack is made from. None of the ten packs that lie ready
   has one: all are built anew after the freeze.
2. **The ground reaches out to 281 m** on all four sides, so the ring of roads is in it.
3. **No slim part is broken** (see 9). Whether none at all can be reached isn't known. If
   not, the lead sets another limit.
4. **600 walks end no worse** than in the file that is online.
5. **All side files are there** and stamped: every kind that the zone has online.

**Before any cook: what did the change do?** After every change to a zone's source, build
its pack and hold it against the last one. It takes seconds and needs no cook and no card:

    node tools/changed/changed.ts <last pack> <new pack>

**The pack needs its half of the roads first.** A zone's build doesn't add them, `node
tools/world/world.ts ring` does. A pack without them is red here (exit 3, nothing is
compared), and `node tools/changed/roads.ts <pack> ...` says the same of any number of
packs. No pack goes to the cook unless that is green.

It compares every painted picture byte for byte (the shade on the ground, the ground's
colours, all others) and counts every drawn surface that only the new pack has, by thing
and place. Whatever it names is either wanted, and then the commit says so, or it is
cured before the zone is cooked. Both faults that kept a zone out of release 40 are in its
answer:

| Zone | The change | What the tool says |
| --- | --- | --- |
| Cratefall | bottoms for the blocks | shade picture: 7.1% darker by over 40 |
| Pine Hollow | backs for the cliffs | 170 places, up to 345 m2 each, that show |

It doesn't see what a shader's own code changes, nor colours stored on points. Those still
need pictures.

**On the file.** Three changes can only be judged once a zone is cooked, and there are no
trial cooks for them. Their checks run right after the zone comes out, as hard stops. So
these zones are cooked first: Pine Hollow, Sky Reach, Nalati.

| No. | Zone | Has to hold on the finished file |
| --- | --- | --- |
| 5a | Pine Hollow | nobody gets in behind the 170 cliffs; no trap for riders |
| 5b | Pine Hollow | rays into the hollow: 0; the way down can be walked |
| 14 | Sky Reach | every bridge walked both ways; each wind ends on land |
| all | all three | walls and ways of 37 all open; 600 walks no worse |

If one fails, the zone gets its old cliffs, crag or bridges back, and only that zone is
cooked again. Each of the three is a commit of its own, so it can be taken back alone.
Nalati has none of the three. It comes early for its hall (10) and its brook (17), if they
are in.

A yes names its proof with three numbers: what was counted, in how many places, in how
many of the ten zones. "Proven" is about the change itself. The pictures of the
finished files come on top, for every zone.

**Light in the shade, before the tables.** Two zones need a shade file beside their
finished file: Pine Hollow and Driftwood. It says how much light each model loses where it
stands in shade. Nalati gets one with release 41; for 40 its tables are made without.

1. The cook writes the zone's file.
2. `<zone>.shade` is made from the unpacked `.wshard`, anew after every cook, since models
   get other numbers each time.
3. The zone is packed, and its tables are made after that, with the shade file beside it.

Why Nalati from 41 on: the copies of its cliffs wear light that is painted for full sun, though
they stand in the mountain's shade. At middle distances they were brown, and nearer and
farther blue-grey. **A missing shade file gives no error:** the `tables` program only stops
if the file belongs to another cook. So check that they are there. They don't go
online.

**Two times.** Every zone's picture check has one pair at 10 seconds of page time and one
at 10 minutes. Some faults only grow while a page runs (see 20).

## What, where, who

**Frozen on the zones' side on 24 December, about 09:00.** In and on main: 2, 3, 4a, 4b,
5a, 5b with its tree, 12 to 15, 18, 20a, 20b, 20c, 20e, 20f and the new Signal Dunes.
Out: 7, 8, 16, 17, 19a to 19d and 20d. The cook's side is still open: 1, 9, 10 and 11.
**One exception** came in at 09:46 by the lead's word: 6, since people get left behind
there. Each pack carries the commit that it was built from.

"blocks" is the coder's own branch and "always" holds older zone sources; neither is on
main. All other commits named here are, unless it says "cure".
Who: **zones** (sources and picture blocks), **cook** (cook and file form), **graphics**
(renderer and pictures), **streamer**, **rocks** (walkers and rides).

| No. | What | Zones | Who | Commit |
| --- | --- | --- | --- | --- |
| 1 | Truer blocks for pictures | all | zones | blocks bc45049 |
| 2 | Painter's noise twice as large | Mossgate | zones | 00a68e3, 765a633 |
| 3 | Pond floors hold people | Sky Reach | zones | c85a5b3 |
| 4a | Ragged foot of the wall | Sky Reach | zones | d4bc8228 |
| 4b | The wall under all four gates | Sky Reach | zones | ecccc2d, 5fb2c58 |
| 5a | Closed cliffs | Pine Hollow | zones | 10417dd |
| 5b | Holes in the gate's crag, tree | Pine Hollow | zones | 782a77f, dc04360 |
| 6 | Struts in the Powder Hoist's way | Brasscap | rocks | c96ebba9 |
| 7 | Leaves from behind keep the sun | six zones | graphics | none |
| 8 | Ridge of the long dark roof | Cratefall | cook | none |
| 9 | Thin parts keep their width | all | cook | cure ab49c9af |
| 10 | Painted stones stay | Nalati, all | cook | cure ab49c9af |
| 11 | Nine clusters off by 4.96 | Driftwood | cook | cure 1f237956 |
| 12 | Dark places stay dark from far | all | cook | a7a7c741 |
| 13 | New coder, packing 5 and 6 | all | cook | 17590414 |
| 14 | Bridges of light, winds home | Sky Reach | zones | 21f7f6c7 |
| 15a | No floating water | Mossgate | zones | 4e6d7225 |
| 15b | No floating water | Cratefall | zones | d7ff5d6b |
| 15c | A search for more of it | all | zones | check 37ae5934 |
| 15d | Bog's edge at the sinkhole | Mossgate | zones | 0ce7b9b |
| 16 | Crowns | three zones | streamer | 26e536a, 3ee5ed6 |
| 17 | Brook on the slope, not white | Nalati | zones | always a55621a |
| 18a | Leaves wound along their normal | Village | zones | ee902787 |
| 18b | Source of the file in 36 | Nalati | zones | 702ee03f |
| 18c | Trees of 36; coals 2 cm higher | Pine Hollow | zones | 67140fdd |
| 19a | Islands' paint, lighter shelves | Driftwood | zones | always a8f52a6 |
| 19b | Winzes for the travel version | Brasscap | zones | always eb5e58a |
| 19c | Firs, solids, room at the lift | Cratefall | zones | always 9f185eb |
| 19d | Cloud noise only where seen | Pine Hollow | zones | always 021f55e |
| 20a | No white lines in the mill race | Mossgate | zones | ca7bf9a |
| 20b | No second sheet over the race | Mossgate | zones | b856f80 |
| 20c | No grass in points up the rock | Mossgate | zones | ca7bf9a |
| 20e | The river's ripples in bends | Brasscap | zones | f74b9fa |
| 20f | The river's ripples at joints | Pine Hollow | zones | f8f4e4b, 334f1c4 |
| 20d | The mill wheel doesn't turn | Mossgate | zones | none, stays out |
| 21 | Border without holes, lighter | Brasscap | zones | 809a796 to f7fd40b |
| 22 | Off the course lift at the top | Cratefall | zones | 791ea465 |
| 23 | Trees no longer pure black | Glowfen | zones | 091917f8 to d9a7cee3 |
| 24 | Pale things as dull as the room's | Brasscap | zones | 220d1fa7 |
| 25 | Each lamp's own colour | Brasscap | zones | 418e525d |
| 26 | Soft round lights | Glowfen | zones | 74818675, 49577afb |
| 27 | Plants aren't solid | Cratefall | zones | 2c2614ae |
| 28 | The waterfall doesn't come to rest | Pine Hollow | zones | 3028fa29 |
| 29 | Walls under the road stay whole | Driftwood | zones | 30e41d76 |
| 30 | Small things don't slide near by | Sky Reach | zones | 9126325b |
| 31 | No loose straws on far roofs | Village | zones | 6c2a29af |
| 32 | Nobody gets in under the crag | Cratefall | zones | see its commit |

## Proof, and what it costs

MB are for the files that people download, more (+) or less (-). "est." is worked out
and not measured.

| No. | Proof it needs | Proven | MB |
| --- | --- | --- | --- |
| 1 | No channel worse; 8 tests on a card | no | +0.35 |
| 2 | Error of the blocks; pair of the dam | numbers yes | +0.07 |
| 3 | A walk through both ponds | **yes** | 0 |
| 4a | 12 pairs of pictures, 1 zone | **yes** | +0.02 est. |
| 4b | Ring and rays; pairs at 4 gates | numbers yes | +0.02 est. |
| 5a | Walkers at 158 openings; rides | on the file | +0.01 est. |
| 5b | Rays into the hollow; the way down | on the file | 0 |
| 6 | Only these shapes differ; a ride down | on the file | 0 |
| 7 | Test build, then the strip of 3 trees | no | 0 |
| 8 | Outline moves under a pixel | no | ? |
| 9 | Count against the source, 10 zones | no | ? |
| 10 | Test wall of 21 stones; the hall | no | ? |
| 11 | The writer takes Driftwood's file | no | ? |
| 12 | Tests on a card; stairwell, 8 distances | **yes** | in the files |
| 13 | Every page and tile the same, 10 zones | **yes** | -26.1 for 10 |
| 14 | A walk over each bridge; the winds | on the file | 0 |
| 15a | No water in the shaft or at the weir | in 37 | 0 |
| 15b | No water in the ditch | in 37 | 0 |
| 15c | The check over all ten zones | done, see 15 | 0 |
| 15d | No open edge there; pair of pictures | numbers yes | 0 |
| 16 | To come from the streamer's lane | no | ? |
| 17 | Pairs of the brook, near and far | no | 0 |
| 18a | A rebuild gives the recook's pack | **yes** | 0 |
| 18b | A rebuild gives the online pack | **yes** | 0 |
| 18c | A rebuild gives the online pack | **yes** | 0 |
| 19a | Cook; pairs from 80 to 400 m | no | ? |
| 19b | Cook; a walk down each winze | no | ? |
| 19c | Build, cook, walk and ride | no | ? |
| 19d | Pair of the sky, no pixel off | no | 0 |
| 20a | Same pattern after 1 hour; pair | numbers yes | 0 |
| 20b | No gap from pond to race; pair | numbers yes, pair no | 0 |
| 20c | Green on steep rock; pairs of 3 walls | numbers yes | 0 |
| 20e | Same pattern after 1 hour; pair | numbers yes | 0 |
| 20f | The same; costs less at the pond | numbers yes, pair no | 0 |
| 20d | Not a fault: it stands in the room too | out | 0 |
| 21 | Border check; 30 pairs of pictures | **yes** | in the files |
| 22 | Off the lift at the top; 600 walks; one pair | **yes**, pair due | 0 |
| 23 | 12 pairs with the glow on | **yes** | +0.54 |
| 24 | Nearer to the room in 4 views; 3 other things | **yes** | 0 est. |
| 25 | Nearer to the room in 12 views | **yes**, 10 of 12 | ? |
| 26 | Pairs at 1, 5, 40 m; film; card's time | **yes** | in 23 |
| 27 | Cooked with and without it | **yes** | -0.08 |
| 28 | Pair after 10 s and after 10 min | see its commit | 0 |
| 29 | Pairs at 90, 150, 300, 600 m | on the file | 0 |
| 30 | 14 views beside the widest blocks | on the file | 0 |
| 31 | Pair of the mill at 100 m | on the file | 0 |
| 32 | 600 walks, and walks from two spots | on the file | ? |

11 blocks everything else: the writer rightly refuses Driftwood's file as it is, and all
ten zones have to pass that check. 12 is in tonight's files already.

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
other texel is the old one and those between are the mean. That puts the picture a
quarter of an old texel aside, and the shaders take this off again (765a633). Without
that the finest noise would be off by 27 of 255.

Measured at 200,000 places in the finest mip, against the noise as it was painted, root
mean square of 255. The last column is the share of blocks in which a channel went flat
although the noise there ranges over more than 24.

| Picture | Four channels | Flat |
| --- | --- | --- |
| as it is online | 7.9, 8.6, 15.8, 5.3 | 30% |
| with entry 1 alone | 7.2, 7.7, 10.9, 5.8 | 29% |
| twice as large | 3.7, 4.0, 7.1, 4.1 | 7% |

- **Place:** the dam at the pond, where the squares are 43 cm wide.
- **Proof:** a pair of pictures of the dam from near by without squares, and one of
  the meadow in which nothing else has changed.

## 3. Sky Reach: pond floors hold people

In the room one wades 18 cm deep on a hidden floor. The cook took it away, since
only water is drawn there, and people walk on the bed, up to 3.9 m down.

- **Place:** The Windfall, around 18, 19.4, -70, 577 m2; and the pond of Lowmere,
  around 20, -190.8, -150.
- **Proven in the cloud**, Sky Reach cooked with and without the cure, 80 walks from five
  places in each of the two ponds. Upper pond: people sank up to 3.69 m below the floor
  before, 0.00 now. Lower pond: 0.23 m before, 0 now, so the cure hardly matters there. On
  a grid of 25 cm no floor has a hole (17,761 and 9,601 places).
- **Out on foot:** 75 of 80 ways at the upper pond, 80 of 80 at the lower. Five are
  stopped by something solid. From the same three starts five are stopped without the cure
  as well.
- The walk doesn't check what it looks like; nothing drawn was changed.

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
sill.

- **Place:** the middle of each side, x or z = 250 or -250, from just under the road to
  the wall's foot. The opening along the side, 12 m down: north -22.5 to 10.4, east
  -13.1 to 10.6, south -7.5 to 7.9, west -10.5 to 10.4. Only the north gate has been
  seen open in pictures, from about y -13 to -58.
- **Proven on the real pack,** cut down to what lies near the border: 14,168 level rays at
  each gate, y -0.5 to -44, 40 m to either side. With the old wall 3,765 go through in the
  north, 1,485 in the south, 1,728 in the west and 2,174 in the east; now none. Looking up
  from below, none reaches the sky between road and wall either. All 17 ring tests pass.
- **Two complaints of the ring are gone** and none is new: the south gate at 8.7, -3.8,
  250.2, and the dark wedge on the sill of the east gate at 249, -0.1, -8.1. The wedge
  needed a cure of its own (5fb2c58): a low bank stood up to 1.9 m inside the border, and
  its shelf lay right on the sill.
- **Left as it is:** at the east gate one tuft of grass near 250.25, -0.8, -11.1 sticks
  up to 7 cm out through the wall. It can be seen from outside, not from the road.
- **Still to do:** pictures of all four gates, old and new, from the zone's side and
  from the road's, 80 and 250 m away and below the road: no sky between the road and the
  foot, and on today's file the north gate shows its hole. A flight past all four.
- **Which zones change:** only Sky Reach, by the ten packs for the recook. It alone has a
  wall down to -60 m on both sides of a gate. The next deepest is Brasscap's west side
  with -28 m, too shallow for the rule.

## 5. Pine Hollow: cliffs open at the back

Each of the 170 placed cliffs is a scanned shell without a back, and people and mounts
get in behind: test walkers behind 157 of them. All come from three scans in `cover()`
(`src/cover.ts`): `mountainside`, `namaqualand_cliff_01` and `rock_face_02`.

- **Cure:** each scan has one rim, and a cone from it to a point
  behind the rock closes it (`src/closed.ts`), drawn and solid, with about 115 more
  triangles for each scan. Checked on the shapes alone: no open edge is left, no road is
  nearer than 12 m to its middle line, and only loose rocks, stumps and trunks end up
  inside. Built and cooked as bare shapes in the cloud. In 1,200 random walks the old
  shapes had 5 traps, 8 falls out of the world and 6 walks that ended inside something;
  the new ones 0, 1 and 0. How many of the 170 copies still let somebody in behind them
  isn't known: that job ended before its answer was read. It is checked on the finished
  file.
- **Place, two traps for riders:** -64.67, -0.25, 144.73 and -100.39, 19.67, -81.78;
  nearly one more at -179.95, 38.87, -100.57.
- **Place, the easiest openings on foot:** -64.7, 2.4, 142.7; -165.8, 51.0, -189.0;
  -126.9, 68.6, -136.5; 89.1, 9.0, -229.4; 102.9, 21.7, -226.7.
- **Another cause, the crag over the gate** at 121.3, 13.1, -120.2. The stair's passage is
  cut out of it, and the cut edge, 59 m long, showed the hollow inside. **Cure:** the
  sides of the cut that lie in the rock are walls now, 156 triangles, 196 m2. By rays on
  the shape alone, 4,099 from outside and 2,393 from the passage: 648 saw the inside
  before, 0 now. One crag in one zone. It is walked on the finished file.
- **The giant tree beside that stair has the same fault** and wasn't on this list: the
  stair cuts its roots too, and they are open there. 2,147 of 3,569 lines from the passage
  that end on this wood see its back. The same cure closes it (dc04360). In the built
  pack 79 lines are left; all start under the tree's open foot at 6.0 m, in the ground.
  From above that it was 1,405 lines, and is 0 now. One tree in one zone. Goes with 5b.
- **The built pack:** against the online pack, shape by shape, only these differ:
  the three cliffs, the crag, this tree, the coals and the river's shader. Chrome takes
  it.
- **The check on the finished file has run on 37's:** it finds 168 of 170 cliffs open, 672
  of 18,696 lines that see into the crag, and the trap at -100.39, 19.67, -81.78. Nalati's
  6 climbing walls, Sky Reach's winds and all named ways of the three zones pass.
- **Proof:** the same walkers, and the rides of boar, elk and horse, on the new file: no
  trap, and nobody behind a cliff's face. Pictures of the cliffs from the front stay as
  they are; from the side and from behind they show rock where one saw through it.

## 6. Brasscap: a strut of the Powder Hoist

Three struts and three joists of the hoist's pier stand in the shaft. Whoever rides down
gets caught on them and is left behind.

- **Place:** x -147.5, -146 and -144.5, y -113.1 to -110.6, z 41.0 to 42.1, under the
  pier's deck (`src/room/world/places/houses.ts`).
- **Cure:** the three thin struts are gone, and the joists end with the planks, 0.3 m
  earlier.
- **Proof:** in the pack only these differ. On the finished file people ride down, ten
  rounds from each place. Whoever starts within 0.8 m of the middle has to arrive. Of 66
  places 55 got down standing and 47 walking in 37's file; expected are 59 and 65, worked
  out on 37's file with the struts moved away in memory. The other 7 stand on the pier's
  edge.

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
- **State:** nothing is written yet. It is another fault than 9: the ridge sinks as a
  whole, by less than the error that is allowed.

## 9. Thin parts keep their width

Posts, ropes, rails, roots and walkways lose pieces in coarser steps. The cook counts a
triangle that has shrunk to a line as still there, so it sees no error.

- **Place:** the posts of a watchtower and a hanging root in Sky Reach; the crane's tip
  and the jetty's walkway in Cratefall. In Glowfen, stilt roots at -79.5, 2, 122.5;
  -126.5, 2.5, -68.5; and -50, 2, -105, where the crown floats. In Pine Hollow a whole
  lamp post at 7, 3, -228.5. Seen in pictures, 8 places in 4 zones; none in 19 views of
  the Village and 25 of Signal Dunes. The other four zones weren't looked at.
- **More places:** ring lamps in the Village at 225, 5, 273, and in Pine Hollow at -75.5,
  5.5, 273.5.
- **Cure:** what is slimmer than four errors keeps at least half its width. Shown on one
  made-up root at five sizes of error, in none of the ten zones yet.
- **Proof:** every thin part at every step counted against its source, in all ten
  zones, and none broken; those eight places again; megabytes for each zone.

## 10. Painted stones stay

A painted patch that lies flat in a wall folds into a line at no cost, because corners
whose triangles all vanish aren't counted. It is gone from near by too.

- **Place:** the painted band in Nalati's Hall of the Forty, south wall, z 51, x 122 to
  144, y -4.30 to -3.85, seen from 143, -4.6, 44 towards 123, -6, 47. The source has 15
  painted stones there and 6 worn ones. By rays, 2 of 3 painted ones are gone in the
  finest step. Not searched in the other nine zones.
- **State:** the test wall of 21 stones passes with the cure. The hall isn't cooked yet.
- **Proof:** a test wall of 21 stones; the same view with all 15 painted stones and a
  straight band; megabytes for Nalati and for the zone with the most painted corners.

## 11. Driftwood: nine clusters

Nine clusters come back from the small form with a value for the zone's own shader that
is off by up to 4.96, where 2 is rounding.

- **Cause:** a lamp whose colour goes up to 27.2 shares its group with things at 2.4 or
  less. All colours of a group share 255 steps, so the dark ones become too coarse.
- **Cure:** lights above 4 get groups of their own. It compiles; nothing more is shown.
- **Proof:** the writer takes Driftwood's file, and those of the other nine.

## 15. Water that floats

Two searches, both on 24 December.

**Water that is drawn**, in the ten packs for the recook: every half metre along the rim
of all water, whether land or a wall within half a metre holds it. A place counts as
open if the ground is over a metre lower. The Village has no water by that name.

| Zone | Places at the rim | In open air |
| --- | --- | --- |
| Mossgate | 3,837 | 44 |
| Pine Hollow | 2,607 | 10 |
| Nalati, with 1756f8d7 | 3,598 | 0 |
| Nalati, online | 3,591 | 8 |
| Brasscap | 3,112 | 0 |
| Glowfen | 2,352 | 0 |
| Cratefall | 615 | 0 |
| Signal Dunes | 212 | 0 |
| Sky Reach | 150 | 0 |
| Driftwood, with corals | 20,844 | 0 |

- **Mossgate, real:** where the bog meets the sinkhole, x 139 to 146, z 180 to 190, its
  water ends at the shaft's lip in open air. Over 10.9 m of the rim it stands more than
  5 cm above the land, at most 58 cm at 143.0, -37.6, 179.7. That is 15d. The cure lays
  the water on the land at the lip and leaves the depth for the shader. Built in the
  cloud: no rim stands more than 5 cm up any more, at most 3 cm, by 7 lowered points, and
  nothing else in the pack differs. The price: on 0.58 m2 beside the lip the water now
  runs up to 10 cm under the land.
- **Mossgate, the other places** are banks steeper than the search can see, by the
  four that were looked at one by one.
- **Pine Hollow:** all ten lie at the head and the foot of the waterfall, x 164 to 170,
  z -173 to -168. Not looked at in a picture.

**Water that one can swim in**, in release 37's files of the three zones that have any:

| Zone | Cells of 2 m | End in open air | Where |
| --- | --- | --- | --- |
| Mossgate | 1,864 | 17 | steps of the brook; 1 at the sinkhole |
| Pine Hollow | 3,265 | 2 | foot of the waterfall |
| Driftwood | 34,386 | 126 | the Maelstrom, meant to be open |

Whoever walks off a step of Mossgate's brook may swim in the air for one cell.

## 17. Nalati: the brook's edge

In the file cooked last night the edge of the brook is wider and whiter than online,
most clearly near the foot of the hill.

- **Cause:** the pack for the recook was built with 1756f8d7, which isn't on main. It lays
  the brook on the slope where a bank falls away: 3,095 of the water's 7,614 points lie
  lower, by up to 1.31 m. The depth for the shader shrinks with them, at -53.8, 6.8, -44.1
  from 1.36 m to 5 cm, and the shader paints foam where water is shallow. The water is
  the only thing in which that pack differs from the online one. The numbers are
  measured; that the foam comes from the depth is read in the shader, not seen.
- **For the recook:** 1756f8d7 stays out, and Nalati's pack has to be built again. The one
  that lies ready must not be used.
- **The online brook has a fault too:** round -56.2, 7.6, -45.8 it stands more than a
  metre over the falling bank, in 8 of 3,591 places looked at. 1756f8d7 cured that.
- **Cure:** a55621a lowers the same points and leaves the depth for the shader as it was.
  If it isn't proven before the freeze, the brook stays as it is online. Built in the
  cloud: only the water's points and normals differ from the online pack, apart from 18b's
  wooden solid, and its depth is the same to the byte.
- **Still to prove:** pairs of the brook at the foot of the hill and at -56, 8, -46, near
  and from afar: no wider edge.

## 18. Sources of finished files

All three are on main since this morning. Without them the recook would have lost what is
already in the files. Shown for the Village: in the pack for the recook all 193,048 leaf
triangles are wound along their normals, and the old source on main didn't do that. The
hashes below are those of the branch they came from.

**Nalati:** 5984069 is the source of the online file, but for one solid. The folder in
which the online pack was built is the same as the commit, file for file. After that
pack one line changed (`props.ts`, "facing up"): some triangles of the wooden solid
now face up, so that they hold people. It is the only one of 2,383 arrays that differs.
The uncommitted changes in main's folder are an older state: older mountains, and the
barrow's first room and door still 0.6 m lower.

**Pine Hollow:** 7530a68 is the source of the online file, but for the coals, and for the
water to swim in, which has a file of its own.

**The coals lie 2 cm higher on purpose.** Two beds of coals, in `mines.ts`, are 2 cm
higher in the source than in the file that is online. That is wanted, not a fault: after
the recook the two files differ there.

**Rebuilt in the cloud, Nalati:** with that one line put back, 5984069 gives the online
pack to the byte: same hash, 0 of 2,383 arrays differ. One zone of ten. The state in
main's folder differs in 1,046 arrays and has 795,841 triangles against 1,380,069.

**Rebuilt in the cloud, Pine Hollow:** with the coals put back 2 cm lower, 7530a68 gives
the online pack to the byte: same hash, 0 of 12,026 arrays differ. As committed, 38 arrays
differ, all of them the coals.

**Rebuilt in the cloud, the Village:** 6f2bfb7 gives the pack that lay ready for the
recook, to the byte: same hash without the ring of roads, 0 of 2,071 arrays differ. **It
isn't the source of the file that is online**, which was made from a pack of 22 December.
The new one differs from that in two things, and in nothing else:

- The triangles of 12 kinds of leaves are wound along their normals. That is wanted.
- The wood of the cart, of the five hives and of the three haystacks is solid. The likely
  cause is a change in the SDK: what a zone says of a thing's parts now holds for its
  copies too. People no longer walk through them; nobody has walked there yet.

**On today's main:** with the three commits on top of main, Nalati still gives the online
pack to the byte once the wooden solid's one line is undone, and its six climbing walls
are written.

**Known and left:** Pine Hollow's typecheck shows 17 errors on main, with these commits or
without. All lie in the room's own files.

## 19. Sources that wait and were never cooked

They stay out. Driftwood's is built but not
cooked. Brasscap's needs floors marked `always`. Cratefall's wasn't built on its commit.

## 20. Mossgate: three finds of the play test on 37

All causes are worked out from the pack and the shaders. No cure has been seen in a
picture yet.

**20a, white lines in the race before the mill wheel.** It isn't foam at an edge. The
water's shader pushes its ripples by time times the speed at each point. Where the speed
changes along the stream, the ripples are squeezed closer with every second the page runs.
Between z 60 and 75 the speed grows by up to 5.5 m/s within a metre. After five minutes
the finer pattern, 3.2 m wide at the start, repeats there every few millimetres. A fresh
page looks right, so short tests miss it.

- **Cure:** all running water is pushed at one speed, and the pattern itself is stretched
  where the stream is faster, up to three times.
- **Built in the cloud:** all points are pushed alike. Along the current the pattern is as
  large after an hour as at the start, 1.3 to 87 m and 0.55 to 37 m for the two sizes.
  Before, it had shrunk to a millimetre in places. Chrome takes the shaders.
- **Other zones:** see 20e and 20f. A first, quicker search had missed both.

**20b, the second sheet.** The millpond's sheet goes on over the race, 0.18 to 0.42 m
above it, on about 76 m2, x 117 to 126, z 51 to 62.5, and then ends in the air.

- **First cure, ca7bf9a, not good enough:** built in the cloud, the pond still lay up to
  34 cm over the race on 19 m2, and 1.6 m2 at the shore had lost its water.
- **Second cure, b856f80:** the pond ends at the race's drawn edge and runs down to it
  over the last 1.2 m. Built here and laid on a 5 cm grid, only what lies above the land:
  over the race by more than 2 cm on 73.2 m2 before, 1.0 m2 now, there at most 15 cm in
  strips up to 25 cm wide where the pond runs over the edge. 2.0 m2 of the bank between
  both waters, along 27 m, was under the old sheet and is bare now. No open edges in the
  sheet. Of the pack's 2,316 shapes only the water and the land's ring differ. One pond in
  one zone. A picture pair has to show that the bank and the strips look right.

**20c, green points on the rock by the road.** The ground's shader chooses rock or turf by
the normals at the corners. A corner at the foot of a wall has the flat land in its
normal, so the grass runs up the triangle in a point. It is all over the zone, on edges of
3.7 m on average. On ground steeper than 53 degrees 4,016 of 168,996 m2 are green.

- **Cure:** on steep triangles the triangle's own slope counts. By the same count 89 m2
  stay green. The rock's shading on walls changes a
  little with it, which needs a picture. The rebuild in the cloud gave the same count.

**20e and 20f, the same fault as 20a in other zones.** Every use of time in the shaders of
all ten zones, and in the engine's own, was read: water, foam, lava, mist, smoke, flames,
wind, cloth and clouds. Where time is multiplied by a number that comes with the shape,
the packs were asked whether that number differs inside a triangle. Flames, puffs, winds,
bushes and falling water carry one number per triangle, so they are sound. Three zones
have the fault: Mossgate, Brasscap and Pine Hollow. The other seven don't.

| Zone | Where | Water squeezed to under half |
| --- | --- | --- |
| Brasscap | the river's bends | 0% after 10 s, 91% after 10 min |
| Pine Hollow | bands across the river | 5.1% after 10 s, 6.4% after 10 min |

- **Brasscap:** the ripples are pushed along each corner's own way. After ten minutes half
  of the river is squeezed 8.6 times or more. **Cure:** the pattern lies on metres along
  and across the river, which the room already counts. It costs nothing. Built
  in the cloud and run there as the shader itself: in the bends the slopes of the ripples
  had grown from 1.26 to 6.7 after an hour, and stay at 1.3 now.
- **Pine Hollow:** the river runs one way in each stretch, so the fault sits where two
  stretches meet, and at the foot of the waterfall. **First cure, f74b9fa, not good
  enough:** there two patterns took turns, 4 s each, on marked triangles. The cook joins
  triangles without looking at such marks. In the cooked file 4,040 m2 of the river, a
  quarter, ran different ways at their corners without the mark. **Second cure:** two
  patterns take turns on the whole river. As first written that cost 4.5 ms at the pond.
  **Now 334f1c4:** the slope is worked out instead of felt for by three samples, and both
  patterns together read the noise 18 times, where one read it 27 times. On the card in
  37's page, the shader swapped while it loads, 3456x1964, four runs each in turns: at the
  pond the quickest tenth of the frames took 10.6 to 10.9 ms new and 10.9 to 11.1 old in
  the Mac's quiet moments, up to 16 and 19 in others. From the slowest corner no river can
  be seen; there both lie between 9.4 and 15 ms with the Mac busy, so 0.1 ms can't be told
  from noise there. After 90 s the old pond has folds, the new one none. One pond in one
  zone looked at. The pack is built and Chrome takes its shaders; still open is a picture
  pair of the pond and the big river at 10 s and 10 min.
- **Why no picture showed it:** still pictures always stand at second 100. a25825e (branch
  `clock`) lets the test page set another second, so a pair at 10 s and at 10 min needs no
  waiting. It changes the page, so it waits for a word from the lead.

**20d, the wheel.** The room's own source calls this wheel static, and its spilling water
and its solid are made for a wheel that stands. The one that turns is the Sunken Mill's,
underground. Making this one turn would be something new, for after the recook.

## 21. Brasscap: the border, on main since 23 December

This was missing from the list, though the pack for the recook has always held it. Three
commits, none of them online yet: 809a7969, 199a15d2 and f7fd40bf.

- **What differs from the file online:** corners share their points, so nearly all shapes
  are written anew but look the same; the wall at the border has no slits; ten openings
  under the road, 47 m2 together, are closed by eleven plates; fires and smoke fade by
  250 m.
- **Proven on 23 and 24 December** on its own cooked file: no open place under the road
  from inside, and the border passes its check. 30 pairs of pictures beside the file
  online were taken, 10 of them looked at one by one. They got a yes.

## 22. Cratefall: the course lift at the top

**A change that people can see, and wanted.** The beam with the sign "LIFT" hung 1.5 m
over the platform at its upper stop, right across it. A walker is 1.8 m tall, so whoever
waited until the lift stood couldn't get from one half to the other. Found in the play
test of 38, and let in after the freeze by the lead's word.

- **Cure:** posts, guide strips, beam and sign reach 0.5 m higher. 2.0 m are free now.
- **Proof,** on what the cook makes solid of the old and the new pack, with nothing else
  cooked: a walker rides up from each of 164 places on the platform, waits a second at the
  top and walks off. From the east half to the west 1 of 87 got off before, 87 of 87 now.
  From the west half to the east 0 of 77 before, 77 of 77 now. Straight north or south
  from the middle line 8 of 164 stop at a post, as somebody should.
- **600 walks:** 1 ended inside something before, 0 now; no falls and no traps in either.
- **The rest of the pack** is the same: shapes, places, shaders, lifts and winds.
- **Pictures:** one pair from the ground and one from the platform at the top belong on
  the recook's sheet. The routes of the walkers in Cratefall have to be made again.
- **Every other thing that carries people,** in all ten zones: at a stop no other platform
  is cut in two. In Brasscap's Powder Hoist the rock comes up through the floor at the
  bottom, on a third of it, and one walks up over it. Three zones have nothing
  that carries.

## 23. Glowfen: the black trees

**A change that people can see, and wanted.** Jake named them: "black blocky spheres". In
the original the crowns are dark too, but its mist and the wide glow round the caps show
their shape. Our travel version has much thinner mist, 0.003 for 0.02, so that the fen can
be seen from its neighbours, and before a bright sky the trees stood there pure black.

- **Cure:** the caps at a tree's feet light its trunk and crown from below, faintly,
  stored at each point. First the original's mist came back too, low between the trunks:
  see the end of this entry.
- **Colour of a crown with the low mist,** drawn on the processor without the page's
  glow, one tree:

| From | Original | Before | Now |
| --- | --- | --- | --- |
| 20 m | 7, 7, 18 | 0, 0, 0 | 7, 6, 15 |
| 60 m | 7, 21, 44 | 0, 0, 0 | 3, 9, 23 |
| 150 m | 4, 21, 46 | 0, 4, 10 | 3, 16, 37 |

- **Seen from afar:** as many bright points as before, within 2%, from 60, 100 and 150 m
  and from two sides outside the zone. From outside, fainter points are 10 to 16% fewer.
- **The same as before:** shapes and places of everything but the trees' stored colours,
  walls, lifts. The room's own version is the same byte for byte. Chrome takes the
  shaders.
- **Seen on a cooked file,** in the form that people download, beside the one online: 12
  views from the real page with the glow, from 13 to 400 m and from two neighbours. The
  water is the same in all twelve, the lanterns are within 5 of 255, and the crown at 60 m
  is 22, 14, 29 where it was 0, 0, 0. The file has 3,151,054 bytes instead of 2,615,236.
- **The crowns' corners stay.** The original has them.
- **The low mist is out again.** It took more than it gave. Seen from a neighbour, a fifth
  of the water's colour was left, from above two thirds. Worked out with the engine's own
  formula in seven views, the loss is all the mist's. A thinner mist, 0.006 for 0.02,
  still takes half of the water, and gives the trees next to nothing.
- **What glows** has the room's plain material again, with the zone's thin haze, as
  online. For the low mist it had a shader of its own with a haze of its own. The cook
  paints the far look as seen from 400 m, so that haze lay on it everywhere, and the gate
  lanterns lost their glow from 90 m on. ba832d6d took the haze out, and now the shader is
  gone too.
- **The trees** keep the light of the caps, and get a fifth of the mist's blue on top, the
  same at every distance. So the cook can't store it wrong.

## 24. Brasscap: pale things that shone

**A change that people can see, and wanted.** The crosses of the graveyard shone in the
sun, and small stones in the shade looked orange.

- **Why:** the room first tones pale paint down and then applies each copy's own
  brightness. Ours did it the other way round. A dull copy was then no longer pale enough
  to be toned down, and came out too bright.
- **Cure:** the paint is toned down when the zone is built. It changes 7 shapes: small
  stones, crosses, headstone hats, three kinds of skull and bones, tin crates. Plants and
  what glows stay as they were. All places are the same.
- **Proof:** the room, the old pack and the new one, drawn from the same places at the
  same hour. Brightness goes to 255, and only what the cure changes is counted:

| View | Room | Before | Now | Now nearer in |
| --- | --- | --- | --- | --- |
| Crosses, 5 m | 189 | 202 | 196 | 89% |
| Crosses, 16 m | 188 | 200 | 194 | 93% |
| Crosses, 45 m | 170 | 191 | 184 | 90% |
| Crosses, from the side | 146 | 176 | 167 | 98% |
| Small stones in shade | 59 | 78 | 55 | 76% |
| Wall of skulls | 193 | 200 | 196 | 79% |

  A view of the tin crates didn't change at all. The room's eye (see the known losses)
  stood at 1.0 for the crosses and the stones, and at 0.97 for the skulls.
- **What is left:** the crosses are still 6 to 21 brighter than the room's. Their thin
  shadows are missing in part, since the cook stores sunlight at the corners of the
  ground. The big rock behind them is lighter on its shaded side: see the known losses.

## 25. Brasscap: each lamp's own colour

**A change that people can see, and wanted.** A lamp post stood white in a hall where the
room's is orange, tents in the upper hall were blue instead of white, and a pool black
instead of blue.

- **Why:** the room has orange, cream, red, blue and green lamps. Ours lit everything that
  stands once with one orange, and near the lode with one blue. The ground was right.
- **Cure:** each triangle keeps the colour its lamps really give it, one of 56. All 56 are
  equally bright; how bright it is was stored already.
- **Computed** over all 443,313 triangles that lamps reach, held against the lamps' true
  light, in steps of 255:

| | Before | Now |
| --- | --- | --- |
| Mean error | 7.4 | 0.6 |
| Area more than 8 off | 17.9% | 0.5% |
| Area more than 30 off | 7.3% | 0.0% |

- **Seen** at 12 places, the room beside the old pack and the new one, with the room's eye
  held at 1. Ten are nearer to the room, in 85 to 100% of the points that changed. The
  graves are the same. At the small stones 0.5% of the picture changed, and that part is
  no nearer (54 off before, 57 now).
- **Cost:** 0.6% more points in these things, the same triangles. MB not measured.
- **What is left:** see "Lamp light on copies" in the known losses.

## 26. Glowfen: soft round lights

**A change that people can see, and wanted.** The fireflies and spores were hard, flat
diamonds near the camera.

- **Why:** the room draws soft round dots that face the eye. Ours were solid beads with
  eight sides.
- **Cure:** squares that the shader turns to the eye, with the room's soft dot on them.
  Two triangles each instead of eight. The room's code says 0.22 and 0.3 m, but three.js
  leaves the camera's angle out when it sizes a point, so there they look 0.127 and
  0.173 m wide. Ours are that wide.
- **Held against the room's dot,** drawn on the processor with the room's own three.js and
  passes, at 1 and 5 m, with and without the glow: the same width to 1 point, and the same
  falloff. Only the outermost point differs, by up to 28 of 255.
- **Seen** at 1, 5 and 40 m and close to one dot: soft and round. Near the edge of the
  picture a dot is drawn out a little, as a ball would be. The room keeps it round.
- **Flicker,** 45 pictures in a row at 40 m: 0.147% of the points blinked hard before,
  0.018% now.
- **The card's time,** old and new in turns, two rounds, 1280 x 720, middle of 90
  pictures: close to a dot 1.0 and 1.1 ms for both; at 40 m 1.0 and 1.1 before, 1.1 and
  1.3 now. No view had many large dots over each other.
- **Names** are drawn after the lights, so a light can't cover them (from the code).

## 27. Cratefall: plants aren't solid

The cards of the herbs and firs were solid, because their material was called "herb" and
the cook goes by the name. Now it is "herb leaves".

- **Pack:** built again, 304,138,304 bytes. Against the one before only these two names
  differ, everything else is the same byte for byte.
- **File:** cooked with and without it, all that is drawn is the same byte for byte. 91 KB
  less is solid, and the file is 82 KB smaller.

## 28. Pine Hollow: the waterfall comes to rest

The pattern was pushed along for as long as the page was open, and a number on the
graphics card runs out of digits. After half an hour the waterfall moved a third less,
after two hours it nearly stood still. Now the pattern begins again every 289 squares.
Against the pack before only the two water shaders differ.

## 29. Driftwood: the walls under the road

**A change that people can see, and wanted.** From about 300 m on, the walls under the
road at the zone's edge came away from it, and a gap opened at the corner.

- **Why:** they are things that leave with distance. Such a thing shrinks towards its own
  middle, and each wall is 279 m from middle to end. It began to shrink while one stood 4
  to 21 m from its end. The larger radius of the new cook made that worse, by up to 26 m.
- **Cure:** they stay whole up to 1,600 m and are gone at 2,000 m. In the pack only these
  eight numbers differ.
- **On the finished file:** the wall is whole up to the road from 90, 150, 300 and 600 m,
  and the corner between two walls is closed.

## 30. Sky Reach: small things that slid through the air

**A change that people can see, and wanted.** It is entry 29's fault, only worse, and also
online.

- **Why:** the zone's small loose pieces are gathered into 251 blocks, and some reach
  across the whole island: up to 343 m from middle to end. Such a block began to shrink
  towards its middle while one stood 1 m from its outermost piece.
- **Cure:** no piece of a block that stands still starts to go nearer than 250 m, where the
  longest is 6 pixels long. It changes 41 blocks and 4 soft lights, about 100,000 triangles. The widest is
  gone at 742 m instead of 500. The wide soft lights are gone at 560 m instead of 400,
  since their shader shows them in full up to 150 m.
- **Counted in all ten zones:** 569 things over 50 m that leave with distance, 398 of them
  outside. Besides these and the four walls, only a thin rope in Pine Hollow begins to
  shrink with less than 100 m to its end (49 m). It stays as it is.

## 31. Village: loose straws on far roofs

**A change that people can see, and wanted.** The new cook keeps slim parts for longer, so
the loose straws on the roofs stayed too. On the mill they stand up to 0.66 m off the roof,
as in the original, and from 100 m they looked like a ring of noise.

- **Cure:** the straws of the 13 houses and the mill are shapes of their own. They sink into
  their roof from 40 m on and are gone at 60 m. The roof below stays as it is.

## 32. Cratefall: the crag's blocks are open below

Test walkers got in under two rocks on the west rim and ran about behind their faces, at
-227.8, 1.5, -126.2 and at -228.4, 2.2, 78.9.

- **Why:** the rim's rocks are blocks with sides and a top but no bottom (`jointBlock` in
  `src/room/world/flora.ts`). On a slope the lower side stands clear of the ground.
- **Cure:** ten triangles close each block from below, drawn and solid. All 32 shapes of
  the block have no open edge left, and their sides and top are number for number the same.
  The bed outcrops of the works' cliffs use the same block. The small
  loose stones are closed balls. The large boulder is open below too, but it stands nearly
  upright and sunk in: at 0.3 m over the ground none of its 46 copies has a way in.
- **The pack:** all 187,196 rock triangles of the old one are in their places, and 8,436
  are new, 50,345 m2. All that isn't rock is the same, but for a new name and order.
- **Drawn** from both packs at walker's height, three views at each spot: between 886 and
  109,249 of 921,600 points differ, and all of them show the underside of a rock.
- **On the finished file:** nobody gets in behind a face, from 600 starts and from the two
  spots.
- **Left open, older, and not in this recook:** at the zone's line `inward()` in
  `src/convert.ts` pushes a copy that reaches past it back in, by up to 9 m. Of two of the
  six rocks a few triangles are stored apart from the copies, and those stay where they
  were. About 20 of their 64 copies have a hole there, in the file online too. Of the
  edges that hang in the air, 4,218 before, 306 are left, all from this.

## 33. Five tight places in the open

**Not built, not for the recook of 41.** Walks of 60 s on the files online with 40, among
their real neighbours, end in places where nobody gets away from within 10 s on foot or by
jumps. They are not inside anything, so the walker takes them for a place like any other.
Flying (F) gets everybody out. At their feet:

| Zone | Place | What is there |
| --- | --- | --- |
| Village | -227.7, -8.5, -71.2 | not looked up yet |
| Pine Hollow | -140.1, 10.6, -48.3 | a placed cliff (`cliff 23`) on the forest floor |
| Driftwood | 154.2, -54.2, 224.3 | a closed hollow under the shore; nobody gets in |
| Signal Dunes | 178.0, -2.3, 31.5 | between `mesa_kestrel` and `butte_gate_s` |
| Signal Dunes | 220.0, -3.6, -40.6 | between `butte_e` and the sand |

- **Driftwood's** needs no cure. In the travel version the shore reaches out over the edge of the Trench, and its underside
  closes a hollow 36 to 71 m down. None of 4,000 divers who pushed at it for 20 s got in, and none of 1,500 at a second
  one at (149.5, -50.7, 144). The walks had begun inside: the test let a ball find the way, and a ball fits through slits.
- **Pine Hollow's** was found with a changed walker that isn't in the engine. The walker
  that is online didn't get there in its 600 walks.
- **Cure:** fill each cleft, or lay a stone in it that one can walk out over.
- **Proof:** `stroll` with SECS=60 on the new file: nobody ends there.

## 34. Pine Hollow: clefts at the placed cliffs hold people

**Not built. Not new with the recook of 41:** the file of 40 has every one of these. Eight
of 600 walkers get stuck there within 60 s in 40's file, six in the new solids. F frees
everybody. At each place nine starts were tried, half a metre apart, for 10 s to all sides
and with jumps. How many got no further:

| Place | 40 | New | Beside |
| --- | --- | --- | --- |
| 219.1, 16.9, -111.0 | 8 | 9 | `cliff 22`, `rock_moss_set_01 12` |
| -95.6, 15.5, -127.0 | 9 | 9 | not looked up yet |
| -75.7, -0.5, 137.2 | 7 | 9 | `cliff 22` |
| -170.5, 48.9, -109.2 | 5 | 9 | `cliff 22` |
| -121.2, 58.5, -136.5 | 7 | 7 | `cliff 22` |
| -120.5, 60.5, -140.8 | 2 | 4 | `cliff 22` |
| -224.2, 33.4, -153.1 | 6 | 4 | `cliff 22` |
| 119.4, 9.5, -202.5 | 6 | 2 | `cliff 23`, `cliff 22` |

- **One cause:** all the places that were looked up lie at the three scanned cliffs, where
  a cliff leans over the ground or two of them meet. The first place is the worst: from its
  middle no way leads out in either file, not even with jumps.
- **Cure:** close the clefts under and between the cliffs, not single places.
- **Proof:** `stroll` with HOLDS=1 and these places holds nobody, and SECS=60 finds no
  stuck walker in 600.

## 35. Driftwood: the sea ends before the Maelstrom's wall

**Not to be built until the Deep has a way out on foot.** Decided on 26 December: with water in that ring 45 of 72
people who stop at the wall fall into the Deep and stay there; today all 72 land on the sea's floor and get out.

`brims` finds water in open air at 126 places in the file of 40,
round 110..170, -14.1, -176..-114. All 126 are the edge of the Maelstrom's throat: a ring
round 140, -145, the last wet cell 32.0 to 33.8 m from its middle, the first dry one 30.0
to 32.0 m. No water stands over land.

- **What is meant:** the throat is open, with a wall of standing water round it. That
  wall is drawn: 32 m from the middle at the lip (y -15.25), 28 m from y -57.6 on down.
- **What is wrong:** the water one swims in ends at 32 m at every depth (`swimming` in
  `zones/driftwood/src/sea-mesh.ts` asks for `MAELSTROM.rWall`). In the room it ends at
  `rHole`, 28 m (`Sea.inHole`). So between 28 and 32 m, behind the drawn wall and in the
  middle of the sea, there is only air, and under it the sea's floor at y -80. That floor
  is solid all the way round, measured at 24 places each at 28.5, 29.5, 30.5 and 31.5 m.
- **The fall is real,** with the walker on the file of 40, from 24 sides and 5 depths, without
  a page. Who swims in and stops at the wall falls 24 to 65 m to the sea's floor; from there
  all of them got back into the water and up to the surface, in about 15 s. Who keeps on
  inwards falls 57 to 105 m into the Deep. No way
  leads out of there on foot: 111 people who roamed it for 10 minutes each (1,161 of the
  zone's 2,500 squares of 10 m) neither got out nor came to water, and its risers and root
  lifts are only drawn, they carry nobody. F frees everybody, from both.
- **Cure:** in that ring the water stands as high as the drawn wall does there:
  `const t = .4 * (1 - ((r - rHole) / (rWall - rHole)) ** (1 / 2.6))`, height
  `top + (foot - top) * t` with `top` and `foot` of `throat()`, and no water only for
  `r < rHole`. The curve belongs in one function for both.
- **Tried on the list of water alone,** not in a cook: 188 cells more, from -15.4 down to
  -52.3, and water at all 96 of those places instead of at 6. **But it takes the ledge away:**
  of 72 who stop at the wall 15 m deep or more, 45 then fall into the Deep; on the old list
  all 72 land on the sea's floor. So the Deep needs a way out first.
- **What stays:** the wall of the throat itself, since that opening is meant. The zone names it
  (`zone.water.open`, a line `open 140 -145 32` in its list of water), and `brims` leaves out
  what lies in that circle and says how much: 126 places now, 110 with the cure. One circle in
  a zone, no wider than 32 m. The engine takes no notice of the line.
- **Proof:** the 96 places have water; `brims` finds nothing outside the circle; a picture
  from the page of somebody who swims 30 m from the middle, 20 m under the lip.

## 36. Things of loose boards vanish as one from 500 m on

**Built in part, not on `main` yet.** Found on 25 December in the recooks of 41, by holding
every piece at 12 distances against its source and against 40's file. px are those of a picture 3,024 wide.

- **Cause:** from the step that is drawn from 500 m on, the cook only looks after what is at
  least 2 px wide, 0.59 m there (`FAR_CARE` in `crates/cook/src/dag.rs`). It measures
  each connected part alone. A walkway of loose boards 0.41 m wide, or a beam whose faces
  aren't joined, has no part of that width, so all of it goes at once, however large it is.
- **Brasscap,** nine places that 40 still shows, from 510 m on. The largest: a walkway of 36
  parts at 61, -234, 32 (42 x 2.7 px, from 523 m), the trestle's posts at 90, -236, -72
  (21 x 2.7 px, from 567 m) and at -13, -236, 47 (29 x 3.1 px, from 563 m).
- **Mossgate,** passed in 41 by name, as faults: -164, 31, 52 (21 x 2.6 px, from 528 m);
  -146, 177, -175 (14 x 2.7 px, from 538 m); the bridge beam at -127, 21, 31 (19 x 1.9 px,
  from 527 m).
- **Cratefall,** 30 entries, 17 of them in models that stand one to three times and 13 in
  the zone's own shape. Its recook stayed out of 41 for this.
- **Pine Hollow,** five models of the town's pale wood: rings up to 26 m wide, with a spiral
  between them (up to 86 x 4.1 px, from 536 m).
- **The rule for 42:** nothing wider than 1.5 px vanishes, at any distance. A smaller limit
  alone doesn't do it: at 1.5 px it is 0.44 m at 500 m, and the walkway's boards have 0.41.
- **Cure:** measure together what lies side by side.
- **State:** built for models that stand once or a few times. There single parts are looked
  after from 1 px on, and loose parts side by side count as one. In a trial of Pine
  Hollow's five ring models, none is worse than in 40 at 537 or 675 m, from three sides.
  Four of the five keep all their triangles there. The 69 models of the trial,
  each drawn once, have 105,125 triangles at 501 m instead of 74,256.
- **Cooked in the whole of Pine Hollow (25 December, 03:04), and not good enough:** the rings
  hold, red is 105 instead of 231 in 40, but seven models break that are whole in 40. So
  this cure goes into no other zone yet.
  - **A fan of beams, 50 x 56 m** (model 472 there): 94 % gone at 682 m, a gap of 45 x 2.1
    px. Its beams stand close together only at the hub, so only the hub is kept. Before the
    cure all of it was too slim, the step was refused, and the whole fan stayed. What's
    needed: a step that loses much of a model's area is refused, not only one that loses
    all of it.
  - **Six bent beams** (models 2, 9, 12, 14, 18, 23): they come apart at the bends, from 257
    to 363 m on, with gaps 7 to 14 px long and 1.1 to 1.4 px wide. Cause not known. The cook
    also had a new cure for lamps in it, so the two have to be tried apart.
- **Second cure, on branch `rare45`, instead of the first, which stays off:** in a model that
  stands 16 times at most, no step may take away anything 0.7 px wide and 8 px long that lies
  over 2 px from all that is left, seen from nine sides (`open` in
  `crates/cook/src/gaps.rs`). A gap in a ring is 12 px long then. Else the step begins further
  off, and if that doesn't help, the finer form stays. Tried on Pine Hollow's 1,783 such
  models, by the sheet: red 45 before, 10 with it, 35 healed, none newly red. They have
  881,522 triangles at 501 m instead of 824,143 (+7 %).
  - **One is worse, from 0 to 24:** model 93, 8 cm thick, loses its edge at 850 m where one
    looks along it, a line a third of a pixel wide. Nobody sees that, so the rule stays.
  - **Missing:** the price in clocks, pictures, and Cratefall.
- **Open:** the zone's own shape, where Brasscap's and Mossgate's places are and 13 of
  Cratefall's. The second cure doesn't reach it either.
- **Proof:** in no recooked zone a gap over 1.5 px wide and 10 px long that the file online
  doesn't have; the triangles of each zone from 500, 1,000 and 2,000 m before any cook; the
  price in the wide view.

## 37. Sky Reach's file that stayed out of 40

**Its small file is `000881257cd0`.** 476 copies lose much of their light and 312 gain as
much, and nobody has seen that in a picture yet.

- **Open:** walks (1 stuck of 604 so far, not with 40's final walker); the ways on foot, all
  anew, since all 1,469 solid pages differ from 40's; score; pictures; the border by eye;
  the price.
- **Score so far:** 1,003 red things against 2,058 in 40's file. 17 entries over 2 px wide
  and 10 px long that 40 doesn't have or has smaller, by the cause of 36 or not: not looked
  into.

## 38. Pine Hollow: the wood of its spruces, and what grew at 400 m

**Decided on 25 December, not built.** The recook of 41 (03:04, with the cure of 36) has
more triangles than 40's file. This counts the whole zone as if all of it stood at one
distance, copies only where they're still drawn. The middle and the cheap way are worked
out from the steps, not cooked.

| Way                        |  200 m |  250 m |  275 m |  300 m |
|----------------------------|-------:|-------:|-------:|-------:|
| Recook as it is            | +7.5 % |  +16 % |  +17 % |  +15 % |
| Middle                     | +4.6 % | +5.9 % | +6.9 % | +6.3 % |
| Cheap: 40's distances      | +0.6 % | +1.7 % | +3.9 % | +3.9 % |

- **Cause:** `spruce 0 wood` (1,073 copies) and `spruce 1 wood` (540). They keep all their
  branches to 329 and 341 m, in 40 most of them to 238 and 274 m.
- **Middle way:** the first with 2,202 triangles to 220 m, 1,374 to 274 m, then 109. The
  second with 1,865 to 220 m, 1,361 to 300 m, then 83.
- **Cheap way:** the same steps from 40's distances on. The first with 1,374 from 175 m and
  109 from 238 m, the second with 1,361 from 178 m and 83 from 274 m. Still a little
  better than 40, since these steps keep the trunk's tip.
- **Which one:** the middle way, unless a real pair at 220 and 280 m shows that the needles
  hide the branches; then the cheap one. The needles are models of their own (`spruce 0
  boughs`, `spruce 1 boughs`), so the score sees the wood bare and calls it red where the
  game may show nothing. Triangles in this wood are the dearest in the world.
- The distances are those of a tree as large as it was made; the copies are 0.7 to 1.4
  times that.

How much of the source each step still draws, from three sides:

| Tree     | Triangles | Drawn     | Longest gap           |
|----------|----------:|-----------|-----------------------|
| spruce 0 |     2,202 | 100 %     | 0                     |
|          |     1,374 | 93-94 %   | 11 px, 220 m; 6, 300 m |
|          |       109 | 69-72 %   | 19 px, 274 m; 12, 340 m |
| spruce 1 |     1,865 | 100 %     | 0                     |
|          |     1,361 | 96-97 %   | 11 px, 220 m; 4, 300 m |
|          |        83 | 71-76 %   | 19 px, 300 m; 13, 340 m |

**At 400 m it is +17 %,** 2,854,964 triangles against 2,431,212. The ten models that grow
most make 394,000 of the 424,000:

| Model                     | Copies |     40 |  Recook |     More |
|---------------------------|-------:|-------:|--------:|---------:|
| dry_branches_medium_01    |    506 | 52,624 | 236,094 | +183,470 |
| dead_tree_trunk_02        |    174 | 53,254 | 116,508 |  +63,254 |
| dead_tree_trunk           |    173 | 23,998 |  71,062 |  +47,064 |
| cliff 24                  |     52 | 65,110 | 109,453 |  +44,343 |
| a trunk of 65 triangles   |  1,096 | 29,114 |  47,496 |  +18,382 |
| pine_roots                |    279 |  9,726 |  20,067 |  +10,341 |
| giant limbs               |      9 |  8,217 |  15,556 |   +7,339 |
| tree_stump, 1,399 tri.    |    176 |  4,000 |  11,226 |   +7,226 |
| cliff 22                  |     58 | 56,374 |  63,086 |   +6,712 |
| a trunk of 65 triangles   |    540 | 17,620 |  23,508 |   +5,888 |

- **Seven of the ten buy nothing by the score:** 40 has 0 for them at 322 to 371 m, and at
  500 m too, except pine_roots with 12. They are the dry branches, both dead trunks, both
  cliffs, the roots and the stump, 362,000 triangles together.
- **These seven come first in the next cook of Pine Hollow, before the trees,** and of them
  the dry branches. One is 0.5 x 0.5 x 2.0 m. Their step of 182
  triangles is there and scores 0 at 322 m, but the large copies still draw 991 at 400 m.
  40's step of 104 was red at 207 m (42), so the change belongs between those two.
- **Keep the giant limbs' growth:** their red of 48 to 89 between 338 and 800 m is gone.
- **Proof:** the triangles anew at 200 to 450 m; the score of these models; the pair at 220
  and 280 m; the price beside the slowest corner.

## The ten packs

Built from main on 24 December, about 10:00, and Glowfen, Driftwood, Pine Hollow,
Sky Reach, Village and Cratefall again in the evening, with Chrome's check of the shaders, and held
against the packs behind the files online, list by list: shapes, places, solids, shaders,
pictures, movers. Everything that differs:

| Zone | What differs from online | Entry |
| --- | --- | --- |
| Village | from where the roofs' straws leave | 31 |
| Driftwood | from where the four walls leave | 29 |
| Glowfen | light on trees, lights | 23, 26 |
| Nalati | the wooden solid faces up | 18b |
| Cratefall | lift's mast 0.5 m higher; a name; crag's bottoms | 22, 27, 32 |
| Signal Dunes | two spaces in one shader | |
| Sky Reach | the wall round the zone; ponds' floor; far blocks | 3, 4b, 30 |
| Mossgate | water, noise, 11 shaders that read it | 2, 15d, 20 |
| Pine Hollow | 3 cliffs, crag, tree, coals, water's shaders | 5, 18c, 20f, 28 |
| Brasscap | river, hoist's pier, border, 7 paints, lamps | 6, 20e, 21, 24, 25 |

Signal Dunes is held against the pack of its new file. In Cratefall all 3,318 triangles
of the lake are the same. The lists beside the packs are those online, but for the
camera's lines in Brasscap's lifts and new names in three of them, which nothing reads.

## Known losses, for a decision

**The eye that adapts.** Some rooms make the whole picture darker in glare and brighter
in the dark, as an eye does. Our page doesn't. It is a decision about the look of all
zones, not a repair.

| Room | Darkest | Brightest | Named in our zone's losses |
| --- | --- | --- | --- |
| Brasscap | 0.66 | 1.7 underground | yes |
| Cratefall | 0.75 | 1.5 | yes |
| Mossgate | 0.625 | never brighter | no |

These are the limits in the rooms' code. **Measured** in Brasscap's room, in 7 views: 1.0
at the graveyard and the stones, all five views, so no darker at all. 0.68 before the
tin crates and at first before the wall of skulls, which is about a third darker; at the
skulls it was 0.97 in a second run. So it changes with where one came from. None was
measured in the other two rooms. No such eye was found in the code of Pine Hollow, Sky
Reach, Nalati, Driftwood, Signal Dunes and the Village. Glowfen wasn't searched.

**Lamp light on copies, Brasscap.** Crates, mine timbers and sandbags stand many times.
They know how much lamp light there is, but not where it comes from, and only one warm and
one cold colour. The tin crates look orange where the room's are cream. Computed over
their 23,702 m2: 34 of 255 off on average, and 40% of the area over 30. With the light's
direction stored too it would be 17, and 17% of the area. That costs about 138 KB and two
more reads of a picture per point. Not built.

**Brasscap's barrels** show the grain of the wood. In the room they are plain, though its
source asks for the same grain. The cause isn't known.

**Brasscap's big rock at the graves** is too light on its shaded side. It isn't the lamps.
Another rock, 30 to 38 m away, stands before the sun. The room counts everything within
some 40 to 70 m of the player as near shade, and leaves it dark. Ours counts only up to
24 m and gives the rest the evening's glow (`ROCK` in `zones/brasscap/src/light.ts`).

## Order of a recook: the ways on foot come first

1. **Solids first.** As soon as a zone's solids are cooked, before levels, light, score and
   pictures, `passages same` and `passages diff` (`crates/physics/examples/passages.rs`)
   hold them against the file that is online. If no column that one can walk on differs,
   the ways are done.
2. **Then the walk of the ways,** `tools/ways/ways.sh OLD NEW START`: both floods, the
   comparison and the judge, while the rest of the cook goes on beside it. On a busy Mac it
   took 35 to 90 minutes for a zone on 24 December.
3. **Read these lines first:** `TRAP` (one gets in and not out), then `SHUT` with many
   places. A new trap stops the zone. So does a floor, path, room or bridge that can't be
   reached any more. Everything else gets looked at once and named.
4. **"exit 0" in a log is not a pass.** Only `ALL WAYS OPEN` is.
5. **Random walks don't replace it.** Mossgate had nobody stuck in 600 walks, and still had
   two new places without a way out on foot.
6. **The number of parts that the walk is split into stays the same** from start to finish.
   Another number changes the starts and brings up other borderline places.

## After the recook

- **Lifts: done in the walker, without a cook.** On release 40's files 42 of 704 rides went
  wrong, most of them because a ledge beside a sinking deck held people back. With release
  44's walker, on the files that were online then, it is 5 of 704: two boards on the rim of
  Mossgate's root-lift, three people on Cratefall's course-lift. Those five, and what each
  still needs, stand in [release-45-list.md](release-45-list.md) under "On foot and on rides".
- **Brasscap: the filled corner is bright where the bank round it lies in dark shade**
  (248, -11.5, 248). Seen in the page on the recook's file 484099e6: the sand is
  (214, 103, 48), the bank a hand's breadth beside it (55, 18, 35), so the rim is a hard
  line. The bare wall there was as bright in release 40. **The cause isn't found.** It
  isn't the evening glow that the zone gives to the shade of a far cliff: that number
  (`aShade`) is 0 to 0.07 on eight of the sand's nine points, and 0.34 on the ninth. The
  sky seen (`aSky`) is 0.42, as on the wall beside it. **Look first** whether the sun
  reaches the zone's own rock and sand here while the road's bank lies in shade.
- **Brasscap: a pit that holds people, at the zone's south-east corner** (248.5, -25, 248.3).
  In the world since 39.1. 5 of 24 walks from (255.7, -9.8, 248) end in it, none gets out on
  foot, F leads out. It isn't meant to be anything: the canyon's floor ran on out of the
  zone there, and the cut left a scrap 5 m wide, 13 m under the road's bank, with a few
  tufts of grass and stones. **Cure, in the source and its pack built, not cooked yet:** rock
  fills it up to the bank (`FILLED` in `zones/brasscap/src/edge.ts`, 18 triangles). Its rim
  has the bank's own points, so there is no step. **Proof it needs,** on the finished file:
  - The walking program with real neighbours, from the same place at the same six places in
    the world: 0 of 24 held.
  - On the built pack, before any cook: floor and bank equally high all along the rim.
  - `cook border` without an exception. It reads only a cooked file, so Brasscap is cooked
    first and checked before the others go on.
  - No steep step at the rim for a horse: ridden over it both ways, on both sides.
  - Two pictures at the corner, from the bank at (256.5, -7.5, 243) and from above.
- **Pine Hollow, number 1: no slabs behind the cliffs.** The back that 10417dd1 drew (5a) is
  a cone behind the rock, half as deep again. Where a cliff leans or stands free it stands
  out of the ground as a big flat slab with creases like a fan. That is why release 40
  kept the zone's file of 37. Seen in pictures at the gate (196, 10, 35), at the pond's
  cliff (-64.7, 4, 142.7), and at (-126.9, 71, -136.5), (-143, 71, -113) and
  (104, 31, -236). Counted in the pack: the three cliff shapes have such a back at 170
  places. **Cure, in the source and its pack built, not cooked yet:** no back at all. The cliffs'
  rock has two sides, so from behind one sees rock, and both sides hold people.
  **Proof it needs,** all of it on the finished file:
  - `tools/changed` finds none of the 170 places.
  - 600 walks with no more stuck than in the file online (12 of 642), and nobody through
    anything.
  - Starts set on purpose inside or behind the cliffs, at least 20 of the largest: each gets
    out on foot, with F or by the rescue. If the hollows catch people, close them at the
    bottom, inside the hill, and not with slabs outside.
  - Drawing both sides costs at most 3 % more clusters and triangles at the pinewood than
    the file online.
  - The riders' two traps of section 5, and pictures of these five places from in front and
    from behind.
- **Cratefall, number 1: no shade from the blocks' bottoms.** Release 40 kept the zone's file
  of 37, because long stretches of its outer cliffs were nearly black, from 30 to 560 m.
  **Why:** the room paints a picture of the shade on its ground from everything that faces
  down near the land or under it. The bottoms of section 32 count there too, however deep
  they lie in the hill. The land's shader looks the picture up by place on the map only, so
  a dark spot on the zone's line darkens the cliff there from top to foot. In the picture
  the four edges fell from 255 of 255 to about 210, 210, 211 and 244. The cook had no part in
  it: on the north cliff's points only the painted brightness differs. **Cure, in the
  source and its pack built, not cooked yet:** the bottoms stay, drawn and solid, but don't count for that
  picture. **Proof it needs:** the picture is byte for byte that of 37's pack, by
  `tools/changed`; then pairs from outside at 30, 100, 200 and 560 m.
- **Sky Reach, too heavy round 500 m.** From 500 m the file that stayed out draws 1,986
  thousand triangles, 37's 1,486 (+34 %). Weighed by distance, from the two files:

  | From | 37 | New | More |
  | --- | --- | --- | --- |
  | 300 m | 3,510 | 3,951 | 13 % |
  | 450 m | 2,089 | 2,780 | 33 % |
  | 490 m | 1,613 | 2,188 | 36 % |
  | 520 m | 1,278 | 1,610 | 26 % |
  | 600 m | 921 | 1,118 | 21 % |
  | 750 m | 725 | 848 | 17 % |
  | 1,000 m | 588 | 718 | 22 % |

  It isn't one joined mesh alone. At 450 m the small loose wood and metal that
  `src/leave.ts` ends at 500 m makes up 213 of the 690 thousand more, though all of it is
  about to go; trees make up 51, `world copies` 61 and `world/wood` 43. The mark is at most
  10 % more. **Not decided and not tried:** a coarser step for what is about to leave, in
  the cook, or an earlier end in the zone. The second takes things away that 37 shows.
- **Pine Hollow, the crag's tunnel** (121, 13, -120): in the file that stayed behind, a
  grey-green post covers part of the arch. Most likely it is the new wall of the giant
  tree's wood, where the stair cuts through it (dc04360d: 132 m2 new in the pack, bark with
  upright grain). Walks passed there. Look at it before the next cook all the same.
- **All zones, the order in the file:** pieces that are seen together should lie side by
  side. Today what the first view wants is scattered over the file, so a first visit at
  50 Mbit/s asks for 1,200 to 1,600 runs of pieces, although each may skip 96 KB (four
  recorded visits, replayed with 39.1's planner). GitHub Pages refuses everything after
  some thousands of requests in a few minutes. The aim is 600. Not tried.
- **Smoke, flames and soft light that end too early,** in four zones, as one cure: a thing
  should end where its shader hides it, not where the painted look begins. Today it is
  gone from 71 to 82 m on a screen with 720 rows, 134 to 155 m with 1,330 and 198 to 218 m
  with 1,964. Its shader shows it up to 241 m, in Sky Reach to 189 or 412 m. Found by the tool `hides`, which runs the shaders. The
  same in the packs online. Not looked at in pictures yet.

  | Zone | Things | How many |
  | --- | --- | --- |
  | Nalati | smoke, fires, the barrow's torches | 82 |
  | Mossgate | flames, smoke | 80 |
  | Sky Reach | soft light, storm, bridge of light | 10 |
  | Brasscap | the loco's plume, smoke, fires | 3 |

- **`hides` in every check:** `wshard check` calls this tool, but its source wasn't on main,
  so it only said "Not checked". It is ported and waits for the last cook, since it
  touches the cook's code.
- **Signal Dunes, a pit between two rocks:** its bottom is at 177.1, -1.2, 48.3, about 2 by
  2 m between steep rock. The best jump reaches y 1.2 and doesn't get out. People fall in
  from the ledges near 176.5, 14.6, 47.4 and 178.2, 21.8, 45.0. None of 600 ordinary walks
  ended there, 1 of 100 from the ledges did. Close it with a stone, about 3 by 3 by 4 m
  round 177.1, 0.5, 48.3, or at its top. Look at it from above first: a stone that only
  lifts the floor leaves a pit. **Proof:** `stroll` from 177.07, -1.16, 48.26 and from both
  ledges, none stuck.
- **Driftwood, footprints in the sand:** 83 things, the other way round. They still show
  between 95 and 148 m, though their shader has hidden them. Less visible.
- **Mossgate: the millpond's shore runs in teeth under the dam.** New with 20b, the cure of
  the second sheet over the mill race; in release 40 the shore is a smooth line. **Seen**
  in the recook's file 6bcf69c3, in two of 26 pairs of pictures, at (118, 11.7, 56) and
  east of (124, 12, 50): from 6 and 12 m, not from 25 or 40 m. By eye the teeth are 30 to
  50 cm long, and at the first place white foam lies on them. No hole, no open edge.
  **Why:** where the bank was higher than the water that runs down to the race, each point
  of the sheet was laid 3 cm over the land. Between the points the land came through.
  **Cure, in the source on the branch `shore-cure`, not built or cooked:** the sheet goes
  on under the bank, and the shore is where the two meet. **Counted** from above on the
  land's own triangles, over the whole pond: water over the race 0.8 m2 instead of 1.8,
  bare bank under the pond's level 3.7 m2 instead of 2.0. **The price** is that bank: its
  strips run on along both sides, 32 to 41 cm wide at the six widest places, the widest at
  (126.34, 11.8, 61.7) by the mill's things. In 41 they are broken pieces, 36 cm at the
  widest, measured the same way. Drawn as a map, the shore is a smooth line on both sides. The zone's two other
  pools don't change. **Proof it needs,** on the cooked file beside 41 and the source:
  - The two pairs where the teeth were: from (120.97, 12.57, 61.15) to (118, 11.74, 56),
    and from (124, 13.66, 61.88) to (124, 11.99, 50).
  - The widest strip from 4 m: from (123.28, 14.37, 61.7) to (126.34, 11.8, 61.7).
- **Mossgate, corners "seen apart" on the root bank: nothing to cure.** `cook check` counts
  2,708 on 6bcf69c3, up to 1.75 m. They are 32 places at nine oaks on the bank (x -49 to
  -70, z -27 to -60). Such an oak stands there twice as far as its trunk goes: the common
  oak, whole, and a foot of its own that follows the slope (`bank roots` in
  `zones/mossgate/src/convert.ts`, 430 triangles each). Above 1.2 m the foot is the same
  shape as the trunk, so both have the same corners. Far away each gets simpler on its
  own, and such a corner slides along the trunk. Nothing can open there, since the whole
  trunk stands behind the foot. That is read in the source and in the check's own rule,
  and pictures from 195 and 490 m show nothing. A limit on how far a point may slide would
  cost triangles and mend nothing one can see.
- **Mossgate, 20c with a soft edge** (second on the list, after the single thin things):
  the cure of 20c starts at 49 degrees, so it also turns steep grassy banks to stone,
  triangle by triangle, with hard straight edges. **Seen** in release 40's file in
  pictures of the dam, both banks of the mill race, the bog's edge and one of three
  walker's views. One zone; no other zone's shader has this rule.
  **Counted** over all of the zone's ground, 411,666 m2, without the painter's noise.
  Hard borders are edges where stone meets grass and the land bends under 30 degrees:

  | Own slope counts from | Hard borders | Green on walls |
  | --- | --- | --- |
  | never (release 38) | 376 m | 4,413 m2 |
  | 49 degrees (release 40) | 4,599 m | 10 m2 |
  | 57 degrees | 735 m | 3,099 m2 |
  | 63 degrees | 406 m | 3,782 m2 |

  A steeper angle alone therefore gives most of the green points back. **Cure, in the
  source and its pack built, not cooked yet:** the shader's rule for single triangles is
  gone. The zone's build paints where the walls are, into the free alpha of `road earth`:
  only land that is steep itself and has steep land for metres round it. It fades within a
  metre, so no border follows a triangle's edge. Counted again on a grid of 0.25 m, so not
  to be held against the table above:

  | Rule | Turned to stone, not so in the room | Green over 60 degrees |
  | --- | --- | --- |
  | release 38, as in the room | 0 m2 | 1,166 m2 |
  | release 40's cure, not online | 5,899 m2 | 0 m2 |
  | now | 2,077 m2 | 355 m2 |

  Between 53 and 60 degrees 2,328 m2 stay green; the banks are among them. Drawn from
  eight known views without the card: the banks at the dam and the mill race are turf as in
  the room, and the points on the walls are gone. **Proof it still needs:** picture pairs
  from the page of the same places, with the zone's walker's views.
- **Glowfen, the jetty by the middle island:** seen from above at 360 m its deck is gone
  except for a thin line, about 7 x 6 points. In release 38 it is there. One jetty; the
  others weren't looked at.
- **Sky Reach, before its new file goes out:** the file cooked for release 40 stayed out,
  since it is too heavy in the wide view. No picture of it was taken. By count, 476 copies
  lose over 60 of 255 of their stored light against release 37, and 312 gain as much. Look
  at the darker ones first: things that were light must not turn black. One zone.
- **Nalati, lighter:** the 47 stone warriors as copies of one shape instead of welded into
  the camp. Main's folder held a first try (`camp-kit.ts`, `copies.ts`, `slim.ts`), never
  finished. What it saves wasn't measured.
- **Signal Dunes, the well:** from high up, the well in the Sink (64, -24, 94) shows a
  bright square where its dark floor should be.
  **Why:** everything in the Undercroft shrinks towards its own middle between 180 and
  260 m (`INDOORS` in `zones/signal-dunes/src/undercroft.ts`), and the well stands open
  above it. Straight above, that begins at a height of about 120 m.
  **Seen** in pictures of 37's Signal Dunes: the well is dark from 90 m up, bright from
  125, 140, 160 and 220 m, and bright from the side, 110 m up and 156 m south of it. In a
  picture of the online page, taken 218 m from its middle, the Undercroft fits its own
  plan at 27% of its size. One well in one zone. The new Signal Dunes has the same code,
  so the same is expected, but no picture of its file was taken.
  **Cure, not built:** a dark pit of about eight triangles that never leaves. It has a
  floor just under the Undercroft's own (y about -39.2, on to z 126 under the hall), and
  sheets outside the stairwell's west, north and east walls. Close up the real walls hide
  it. **Proof it needs:** the same pictures, and a walk down the stair and back on which
  no sheet shows.

### 39. Mossgate's crowns look melted in the middle distance

**Seen** on 25 December in two pictures from the same spot, the original room and 41's zone file: the yellow-green
crowns 40 to 80 m away stand as clumps of leaf cushions in the original, each with its own shade. In ours they are one
smooth lump with streaks. Release 40's file wasn't looked at. Cause not looked for; the first thing to compare is the
crown's step at 60 m with its source.
**Proof it needs:** the same pair, near and far, and the crown's price in the card's clocks.

### 40. A plant's coarse step may not lose a whole part

**Seen** on 25 December in Mossgate, in pictures and in the zone file: a star flower's next step is its bare stalk
(25 triangles, then 2, from 5 to 17 m on), a bell's or foxglove's is petals without a stalk (76, then 17, from 7 to
26 m on). So red flowers seem to be missing, and blue and pink petals float. In every release that has these steps.
**Cure for 42, in the page:** Mossgate's flowers stay whole to 45 m. **Cure for the cook:** each step keeps every colour
of the plant at about its share of the area, or the step isn't offered. Other zones' plants weren't looked at yet.
**Proof it needs:** a list of every plant's steps in all ten zones with the parts that go missing, and pairs at 10, 25
and 50 m.

### 41. Our wide roads move Mossgate's small trees and rocks

The room scatters by a seed, and our travel version has wider roads, so small trees and rocks stand elsewhere than in
the room. Read in the code, not proven. Not a fault for a player, but pairs beside the room never match there.

### 42. Village: the thatch near by is a bare slope with single straws

**Seen** on 25 December, at true size, 8 m in front of the big house: in the film the roof is a full cover of straw; in
release 41 it is a smooth brown slope with a few scattered straws on it. The shape and colour of the roof are right.
**To find out first:** whether the straws were thinned when the zone was made lighter, or whether the coarse steps lose
them near by already. Goes together with 31, the same straws. **Proof it needs:** the near pair beside the film, and from
25 and 60 m, with the price in the card's clocks. The grass in front of the house is missing in the same picture.

### 43. Seen while the shadow picture was made

- **All zones, the dark frame of the picture:** two numbers per zone, how much darker the
  corners are and from where on. They stand in the page now (`FRAMES` in
  `crates/client/src/world.rs`), fitted to the originals. They belong into the zone's file,
  so that whoever writes a zone can set them. `SHADE` and `SHADOWS` beside them as well.
- **Signal Dunes, the foot of the dome house:** seen from -32, -4, 50 (the far picture),
  the tops of two or three footing stones show as a flat grey-blue strip along the
  wall. The original's ground covers them. Release 41 has them at the same place, only
  dark; with the shade of release 43 they are easier to see. One house looked at. Why the
  ground lies lower there wasn't looked into.
- **What throws no shadow has to say so.** Since release 43 a zone can take its shadows from
  a picture drawn from the sun, and everything solid that stands still is in it. The rooms
  say for each thing whether it throws one (`castShadow`), and our files don't carry it: the
  SDK only hands it on from a mesh to its repeats (`packages/sdk/src/repeats.ts:198`). To do:
  a mark on each part, set from the room's `castShadow`, that keeps it out of the shadow
  picture and out of the baked sun. Seen without it: dark fringes under the grass that hangs
  over Driftwood's cliff, near the camp. (Its cable's line on the sand is right and stays:
  the room's own cable throws the same line over the camp's sand and tent, as its pictures show.)
- **Pine Hollow, the wood is too bright in the shade,** by 22 % in release 41 at
  119.1, 9.8, 133.8. The room dims the light of the sky by the dark places in its
  textures, in full (`src/core/gfx.ts:175`), and leaves the sun alone. Ours takes half of that,
  and off everything, the sun too: `mix(1.0, ao, 0.5)` in `shaders/ground.ts:42`, `kit.ts:16`,
  `cover.ts:78`, `tree.ts:75` and `:114`. The moss lets 48 % through on the mean and the needles
  69 %; ours come to 74 % and 84 %. To do: leave the colour whole and take the missing part off
  the sky's light alone, where `SKYLIGHT` in `shaders/light.ts` gives it back. Only text of
  shaders changes. Worked out from the source, not tried yet.

### 44. The gap check said nothing where its picture would be too large

`crates/cook/src/gaps.rs` looks from nine sides for gaps that a coarser step tears into narrow things. Where such a
picture would have had more than 16.8 million spots it skipped that side and found no gap.
**Cured in 2a7bed08:** it looks there again without what didn't move, then as finely as fits, and once more at full
fineness where that finds something. No look is skipped, and the cook says at its end how many were from too near.
**Counted on 25 December**, whole cooks:

| Zone | Looks | From too near | With a gap |
|---|---|---|---|
| The Village | 26,694 | 2 | 0 |
| Driftwood | 93,024 | 1,983 | 0 |
| Cratefall | 129,132 | 441 | 0 |
| Brasscap | 103,446 | 196 | 0 |

Two gaps in Brasscap were named here before. No finished file shows them, neither one made with the old check nor one
made with the new. They probably came from a first version of the look that also took faces seen on edge for gaps.
The file online in 42 and 43 has one such place: a sliver 2 cm wide and 4.8 m high in the zone's east wall, at
250, -133 to -128, -161.9, from 17 m on. Files cooked today don't have it.
**Open:** Signal Dunes, Pine Hollow and the other four zones.

### 45. A new shader text goes into a cooked zone without a cook

A cook works out the colour of every shader for the land far away, and that colour steers how
the land gets coarser. So a new text alone moves shapes that have nothing to do with it. Seen on
25 December: Pine Hollow with two new texts for its water. What is solid stayed the same, but
7,876 of the 19,003 pieces of its land came out differently. Prices, pictures and proofs of the
old file then no longer hold.
**So:** if only texts changed, put them into the finished file. `cargo run --release -p cook
--example retext` does it for the large file, but leaves the old node counts beside the new
texts. Pine Hollow's files for 45 and 46 were made with a tool for the small file, `retext_zone`,
which sets the counts too. It isn't on main yet.
**Proof it needs:** the new small file differs from the old one in those texts and nothing else.
**What one gives up:** far away the land keeps the colour of the old text until the next cook. If
the new text has another colour, look at the zone from 1 km before it goes out.

### 46. The three cooks of 46: Pine Hollow, Cratefall, Driftwood

**One source for all three:** branch `zones46`. It holds the cook, the sea and the three rooms. The same with Pine
Hollow's clefts closed is `zones46-clefts`. Nothing has been cooked from either yet. **Freeze the source before the
first cook:** a change of the cook after that means all three again.

Before the first, from a clean checkout:

```
cargo test --release -p format -p cook
cargo build --release -p cook --bin cook --example sunless --example matlist --example shadefile
cargo build --release -p stream --bin audit
```

**The pack** is made without a cook and without the shader check in Chrome, in the zone's own folder, and then gets its
roads in the main folder:

```
export WSHARD_FINGERPRINT=off WSHARD_SHADERS=off
node ../../packages/sdk/src/cli.ts build . --variant travel --no-cook --out PACKS/zone.wspack
node tools/world/world.ts ring PACKS/zone.wspack PACKS/zone-r.wspack --look ONLINE/zone.wshard --audit target/release/audit
```

`ONLINE` is the folder with the zones as they are online: the roads take the colour of the zone's sides from there.

**After each cook:** `cook check LARGE`, then `cook renew LARGE SMALL PACK`. SMALL goes online, LARGE stays for the checks.
Then the shade file (Pine Hollow and Driftwood), the pictures of far trees (Pine Hollow), and the world with its tables, as
in [tools/world/README.md](../tools/world/README.md). All times here are from a busy Mac.

**The shade file** is made from LARGE, for SMALL. `WS_LIT` has to be set and empty for `sunless`. The programs `matlist` and
`shadefile` came into this repository on 26 December and haven't been built here yet. Try them first on a zone whose shade
file is known, such as Pine Hollow as it is online: the file has to come out the same.

```
target/release/examples/matlist LARGE > mats.txt
target/release/examples/sunless PACK mats.txt zone.txt
target/release/examples/shadefile LARGE zone.txt zone.shade SMALL
```

#### Pine Hollow

- **Two packs:** the zone as it is, and the same without the cut needles, whose light steers the shapes. For the second one
  take the commit "Pine Hollow's conifers have sprays cut to their leaf" back on a throwaway branch.
- **Cook, 4 minutes with 8 threads:** `cook PACK LARGE rounded light=PACK_WITHOUT_CUT_NEEDLES`
- **Small file, shade and world, 20 minutes:** `cook renew LARGE PLAIN PACK`, then `cook shown PLAIN SMALL pine_bough=3`.
- **In it:** cut needles, water that stays right, the sun's reach, ferns that stay cards, a forest floor that reads fewer
  pictures (0.7 to 1.5 M less at two places, the same picture).
- **Waits for:** the clefts. If they aren't settled, cook without them.
  **The clefts on this branch aren't finished; without them, `zones46`, is the fallback.** Counted with one order of the
  triangles only: 78 people held of 1,602, online 665 of 1,769, none at the post, all 192 ways end, three places worse than
  online. Missing: two more orders, whether people get out at the 290 places, `count.py` from beginning to end, the price of
  the steps, and a plug for the cave at (-168, 32, -87), which holds people for good.
- **A trial without the clefts** had 75,944,028 bytes large and 39,597,927 small. Its river bank is clean, the black shards
  are gone and the sun lies on it. The sea's cure and the forest floor weren't in it, so it isn't the final file.
- **Checks afterwards:**
  - The price at the wood and at the river bank, against the file online: together no dearer than today. If it is dearer,
    find out which part costs it. The sun is worth the most, then ferns and shards, then the clefts.
  - Ferns and shards alone at the river bank: at most +0.2 M.
  - 600 walks, 192 ways, 28 ladders: nothing worse than online.
  - With the clefts: `zones/pine-hollow/tools/clefts/count.py ONLINE NEW places`, then `traps` and `steps`. At most 100
    held in all, none at the post, at most five places worse than online, the worst step at most 10 % dearer.
  - Triangles at 0.5, 1 and 2 km: 924, 498 and 173 thousand in the trial.
  - `cook check-moved SMALL 60,1800,7200`, and pictures of the river bank and the wood beside today's.

#### Cratefall

- **Cook:** `cook PACK LARGE rounded shut held=crates/cook/held/cratefall.txt`
- **In it:** the rim. In a trial on its solid shapes nobody walked into its rock in 400 walks, today 3 do. And plants that
  stay cards in the meadow.
- **Waits for:** nothing. The walker that ducks (`ducking-46`) goes online only together with this file.
- **Checks afterwards:**
  - `cook border`, both places of the rim again and the walk in from the roads, the rides, 10 ladders and walls.
  - Whole views from the ground and from 400 m up: at most 10 % more triangles and 15 % more clusters than online.
  - The card at the start, in the far view and from 400 m up: at most 0.3 M dearer than release 44. The meadow: at most
    +0.2 M.
  - The sheet of all models, and pictures from the ground near and far. A film along the north edge near (-235, 30), where
    two rocks lie less than 1 mm apart.

#### Driftwood

- **Cook:** `cook PACK LARGE rounded shut`, without `light=`. Only a program from this source knows `ws_sea`. An older one
  stops with an error in the shader `sea`.
- **Pack:** one is made from `ece64715`: 163,464,496 bytes, sha256
  `9fff7197aa82b0b74822ffa454b4e182366e458d5144bd91e794560e65bafa0c`. Against 45's pack the roots differ, the shaders
  `sea`, `under` and `column`, and the places in one list of copies.
- **In it:** one clock for the sea, waves that lean, a column of bubbles that isn't swallowed, and land by the Trench under
  which nobody should get caught.
- **Waits for:** the page of 46. A visitor who still has 45's page open must get the old file.
- **Checks afterwards:**
  - `cook check-moved SMALL 60,1800,7200`: no gap over 0.05 mm.
  - `cargo run --release -p physics --example dives -- SMALL WATER 6000 160,165,84,58 0.6 1.5`: nobody caught, where 45's
    file has 7 of 6,000. Then without the last three arguments, for the whole zone.
  - The small file is at most 3 % larger than 45's.
  - What is solid differs from 45's only at x 68 to 228, z 116 to 224.
  - A picture from the water at the same time of the sea: the dots are gone. Look where the baked far form of the sea
    begins.

### 47. A calm far record

A zone's far record stands in the world file for the whole zone until the zone's own file is open. It was made of the zone's
coarsest triangles, so single ones hung in the air. `cook world` now makes a new one from above, in `crates/cook/src/calm.rs`:
one closed hill under the zone's own height, with colours by place, and floating rocks as bodies of their own. A zone needs no
cook for it. To look at it from 600 m, 2 km and high above:
`cargo run --release -p cook --example calmsheet -- OUT ZONE.wshard`

- **Triangles:** as many as before or fewer, but up to 224 in Pine Hollow (before 112) and Sky Reach (87). In the widest view
  from the Village that is at most 43,000 more, and at most 163,000 more from high above the whole world. Both are worked out
  from the layout, with nothing hidden.
- **Tested:** all ten zones were looked at from 600 m and 2 km, and a world of the ten was cooked: as large as before. In the
  last full run 98 of the cook's 99 library tests passed. The one that failed compared 80.00000000000001 with 80; it is
  mended but hasn't run since. **Not run yet:** the tests in `crates/cook/tests/world.rs`, and `calmsheet`.
- **To do:** its price on the card, at most +0.1 M. A film over three borders, first with the records alone and then with the
  zones coming in.
- **One line in the page:** `fill` in `crates/client/src/world.rs` takes the old record out of the zone's own file if that is
  open already then, also after a lost card. It should always take the one in the world file.

### 48. Why Pine Hollow has 6 % more triangles at 1 km

With this cook it has 432 thousand triangles at 1 km, before it had 408. Ten rules, each the cure of a fault, were to be
switched off one at a time on branch `trace46` (`COOK_OFF=lamps` and so on), without the new sun. Thousand triangles:

| Switched off | 0.5 km | 1 km  | 2 km  | 4 km |
|--------------|--------|-------|-------|------|
| nothing      | 849.0  | 431.7 | 159.9 | 59.1 |
| all ten      | 831.3  | 414.0 | 157.4 | 46.3 |
| `lamps`      | 848.3  | 429.4 | 155.8 | 52.8 |
| `parts`      | 828.8  | 429.7 | 161.0 | 60.1 |
| `few`        | 848.4  | 431.3 | 159.9 | 59.1 |
| `bright`     | 849.0  | 431.7 | 159.9 | 59.1 |
| `branches`   | 852.1  | 431.7 | 159.9 | 59.1 |
| `thick`      | 847.7  | 433.0 | 162.4 | 61.8 |

The ten together make 18 of the 24 thousand. These six alone make about 3, so most of it lies in the four that weren't
measured, or in rules together. **To go on:** `wide`, `near`, `strip` and `bushes`, one cook of 4 minutes each. Then
`pixellight`, which weighs light over a pixel at the distance where a step is drawn. The other 6 thousand come from
something without a switch.
