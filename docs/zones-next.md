# What goes along with each zone's next cook

Small faults and wishes that don't deserve a cook of their own. Whoever cooks a zone looks here first and strikes out what is done.
Places are x, y, z in the zone's own metres. "Reckoned" was worked out from the files and never seen in a picture.

After every cook, however small the change: look at the far land beside the file before. The cook's order is a chain
(`crates/cook/src/cluster.rs`), so a change near by can change the land far away.

## All zones

- **Things that load further than they are drawn** (`loads` over `gone`): the cook now builds their coarser steps for the distance at which they
  are drawn. Mossgate has 116 of them, Cratefall 66, Driftwood 27, Nalati 7, Pine Hollow 7. They get finer near by, which costs phones triangles: count them.
- **The cook's order.** The same input should give the same output for everything that wasn't touched. A new start by place for each group would
  do it. Test: turn, add and take away one thing; no group the change doesn't touch may differ by a byte.
- **The cook's own error of a group** was once smaller than what was measured (58 against up to 128 m in Sky Reach). Not traced.

## Desert Ruin, Mosslight Ruins, Sky Harbor

- Desert Ruin: the place at (-239, -156) is .056 pixels off in the coarsest step on an iPhone held upright; it should be under .050.
- Mosslight Ruins: the drum that is built into the land at (12, -96) is inside out.
- Sky Harbor: from the airship's gondola roof (-2, 14.2, 0.5) people get into the hull and don't come out by themselves (13 of 13 walks).

## Pine Hollow

- The two giant trees 1304 and 1245 need about half their triangles in the coarsest shape.
- Spruce lists that span the whole zone hold 214,000 to 447,000 triangles each. A phone may take 576,000 for all far things together, so such a list
  gets in whole or not at all. Cut them into areas, with a tree's trunk and boughs in the same one.
- Both lifts (Whisper and the deep one): an unseen solid of 9.4 m2 lies 2.7 m above the car's floor, where only four beams are drawn. One box a beam.
- The eye opens in the five houses in the original (1.3, 3 a second). Ours doesn't.

## Nalati

- Some crowns stand in two leaf lists, so on phones half a crown can stay away from 148 m on. Both halves belong into one list.

## Brasscap

- The train: the coach's platforms lie .8 m too high; the locomotive's boiler and the boxcars' roofs.
- The eye opens in the original under more than 12 m of rock (1.42), until there is less than 6 m. Ours doesn't.

## Cratefall

- The flying freighter lacks its far haze (30 %, 150 to 780 m).
- The mast and the cranes need a plainer form for far away.

## Signal Dunes

- The tower's tip, a grey patch in the narrow pocket, the sand's thin edge while one moves, and five points of the far sand bed.

## Village

- A softer tube of smoke.

## Sky Reach

**Gates.** The bridges are open in the solids only. A fence is still drawn that stops nobody; a ramp and a block are solid that nobody sees.

- Draw the fence open: 2 bars, the middle post, the banner pole and its crossbar, at 253.25 m from the middle in the south, 254.5 west, 257.25 north,
  257.75 east.
- Draw the ramp: from the road (273.9 out) over the wall's top at 0.42, then 30 degrees down to the deck, in the passage's full width of 6.2 m. With a
  ramp only 3 m wide people fell through on both sides.

  | Gate | Meets the deck at | Height |
  |---|---:|---:|
  | South | 265.52 | -3.67 |
  | West | 265.86 | -3.47 |
  | North | 266.78 | -2.94 |
  | East | 267.14 | -2.73 |

- The unseen block may go when nobody gets behind the drawn ramp any more.
- Places where one comes to rest badly: north (17.5, -12.1, -266.7), east (255.8, -3.9, -3) and (242.2, -9.8, 14.8), below the square's far side
  (-15.3, -21.3, 20.3), Rootvault's cracks at about (28, -46 to -53, 64).

**The west gate as the start on phones,** as in the original. It is too heavy: some 424,000 triangles in view at detail 0.45, against 275,000 at the start
of now (reckoned). The cook alone gets it to about 330,000. By gain:

1. land that can't be seen from anywhere, shut in between surfaces: 50,000 to 75,000
2. a last step of two triangles for grass beyond 90 m: 21,600, needs a picture
3. a step of 40 triangles for lamp posts beyond 130 m: 11,600
4. a step with half for small things beyond 25 m: 9,300, needs a picture

No coarser steps for the far land: it is some 16 dots off already. The larger lever is the engine: 77 % of the triangles in view stand behind something.

**Phones' last shape.** Seven islands keep their growth and lose their rock; (-58, 150, -148) is the clearest. The cook's `bodies=<list>` holds the rock; a
full cook with it hasn't been made. The last group is what is short (93 % full), not the file. Also in this step: (-193, -1, -114), 22 m, is gone from
1.7 km on, and (28, 106, -65) keeps a quarter of its outline.

**Computers.** The rock at (228, 146, 179) belongs on the list of things to keep. 19 lamp posts end earlier than they should: a list for the steps between
cures it. Trees in groups become smooth lumps from about 1.3 km on.

**The veil round the top island** fades out by 240 m, since see-through things can't keep their own shader further away. In the original the red ship and
the thick veil never stand there together; ours has both. Nobody has looked at it in a picture.

**The south bridge** has earth over the right half of its first planks. The original has it too, so it stays unless Jake says otherwise.

**Boards** that hang in a gap outside every mark don't free themselves: 2 of 352 random rides, at (-18.6, -31.0, 60.5) and (-20.4, -21.7, 67.2).
