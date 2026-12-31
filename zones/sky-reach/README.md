# Sky Reach

Floating islands over a sea of clouds, from the clean room at the commit in `source.json`; the room's code is in `src/room`.
`src/convert.ts` turns the room's scene into the pack, `shaders/` holds its looks. There is one version, and it is the room.

- **Pictures**: `node tools/shoot-zone.ts sky-reach <folder>`. This viewer draws everything at every
  distance. What leaves, and the painted look past 240 m, only show in the engine.

## What makes it light from afar

- `src/leave.ts`: loose pieces under 1.6 m are gathered into blocks that leave, and so are ropes, rails and strands thinner than 12 cm,
  however long: with everything of the room in view until 500 m, computers ran out of pages and detail sank near by. The largest start to go
  250 m from their block's outermost piece, smaller ones sooner, all at about the same size to the eye: 45 m under 0.2 m, 75 under 0.4,
  150 under 0.8, 210 under 1.2. A block is gone a quarter further out, counted from its middle: most by 350 m, the widest at 685.
  The roots' thin arms leave as well.
- What the room draws only up close leaves from 105 m on (the room: 107 to 163 m from the middle of an island), the finest of it from 50 m on
  (the room: 36 m from an island's edge, 76 m from the town's middle).
- The blocks are cut where a cut saves most (`cutWell`), 7,000 at most, counted in whole pages of the pool. A shape with few copies goes into them too: a shape of its own takes a
  page of the pool, however small it is.
- Grass shrinks away between 62 and 100 m (in the room between 62 and 88), the islands' ledges and turf from 205 m on, as in the room.
- Each block ends at its own distance, and the cook puts neighbours into lists by what that costs.
- Nothing on the ship or the whale has a distance: the kit takes none for what moves, and the cook looks past the mark. So `src/aboard.ts`
  makes the two lighter: what nobody can see from anywhere is gone. What shows from the gates, the town or the market along their way is off by a third to
  two thirds of a pixel at 2234 rows. What only somebody sees who flies up to them is off by 15 cm at most, loose bits under half a metre are gone
  there, and every second blade of grass.
- `src/lawn.ts`: four tufts of grass make one copy. The lawn on the flying whale's back is one shape of loose blades, because
  copies on something that moves never thin out: from 1 to 4 km they were 25 to 62% of the zone's clusters.
- Wind: two lines of each sixteen stay as a landmark, the others leave.
- `src/shut.ts`: hidden solid plates behind the border at six places under the roads, where a rock or a ledge ends and one walked out of the zone.
- The storm, shafts of light and halos fade out by 240 m. The painted look made the storm a solid purple drum.
- `src/edge.ts`: still things at the four gates end at 250.000 m. Two islands stop short of that, and all have holes under the
  road's end, so a stone sill 19 m wide lies under each.

## What makes the file light

- `src/slim.ts`: long hanging strands with fewer bends, the islands' undersides coarser from 8 m below the rim, rings and turned shapes by the drum's rule.
- `tools/placed.ts`, on the finished pack: whatever stands still and isn't turned takes the metres across its faces from its place
  (`ACROSS` in `shaders/common.ts`), so its points don't store them twice. All cloth, and all that sways, rides or stands turned, keeps its own.
- `tools/lean.ts IN OUT 350 0 .06 "leaves up close"` makes the phones' pack from the same one, without the shoots that a crown has only near by.
- `tools/cells.ts IN OUT` is the last step. For phones it puts small things into cells (64 m unless told, 40 m in `packs.sh`), each with a list of its own: from the first bridge a phone
  held the small things of the whole zone. Cook and renew that pack with `COOK_ALONE=1`, or the cook joins them again. For the whole pack: `cells.ts IN OUT 0`,
  which only gives the lawns' grass its distance. Both times it stops if a stand-in finds nothing that it stands for.
- Tried and left: a 2 mm grid (1 MB heavier), taking out what nobody can see (25,110 of 5.2 million triangles).

At the four gates bars are drawn across the bridge, as in the room. They aren't solid in the finished files, so one walks in over the bridge, or over the tongue of land beside it (`tools/world/src/tongue.ts`). Southgate's island ends 1.1 to 1.4 m before the
border, and nothing of the ring may lie inside a zone's square: so there the tongue ends straight across, 1 cm before it, and one has to jump. It is widest there, and nothing lies under its end: whoever misses it falls clear
and is put back. `src/winds.ts` marks where nobody can stay: the ditch under the bridge, what lies under the square's rim at each gate, ten small ledges
there and three hollows elsewhere from which hardly any way leads out, the undersides of the road islands, and the flanks of Anchorhold and Kitewick
below the square. The bridges themselves are free. Whoever has no place of their own yet starts before the rope bridge near the south gate (`zone.view`).

The order stands in `tools/packs.sh comp|phones FOLDER`, which does every step up to the cook: pack, `world.ts ring`, `placed.ts`, `leaveout.py` (without the drawn lip of
Southgate), `lean.ts` for phones, `cells.ts` and `floors.ts` for both. `floors.ts` gives large things no end on phones: they only get coarser. On computers, whose file has no room for all of that, they end where one sees them 1.5 dots wide, 667 to 3,000 m away and more. Build each pack from one commit with nothing changed beside it, and write down its sum. Of 28 December: 94,320,592 bytes, and 84,054,771 for phones.

The cook gets lists of loose pieces, one a line (middle and longest side in metres): the rocks, islands and some of the wind that would leave a gap against the sky. With `pieces=`
they stay in the zone's last ordinary step (`keep-phones.txt`, `keep-computers.txt`), with `sooner=` in the steps before it, from 500 m to 4 km (`sooner-phones.txt`, the 44 lamp posts too; computers have none).
A cook with other land needs new lists, and the last step takes only so many: with 154 names for computers most of them were dropped, with 138 all stayed.

    COOK_ALONE=1 cook phones.wspack sky-reach.wshard rounded shut "calm=cliff, round the zone:1000:-12" pieces=zones/sky-reach/keep-phones.txt sooner=zones/sky-reach/sooner-phones.txt bodies=zones/sky-reach/bodies-phones.txt
    COOK_ALONE=1 cook comp.wspack sky-reach.wshard rounded shut pieces=zones/sky-reach/keep-computers.txt

Release 61.2 (30 December) was made that way. `sooner=` held all its names in the 4 km step too. Today's cook holds only those there that `pieces=` names
as well, in the same words: ninety small rocks had taken the room of whole islands. So the next file comes out different: that of 30 December has 93,838,799 bytes, and 83,089,523 for phones, solids and all.
`bodies=` (`bodies-phones.txt`) is new in it: 31 islands keep a plain body that shows at least 61% of their outline from each side, where the last step
used to leave flakes of them. Six large names of `keep-phones.txt` are found no longer, since those rocks hang together with a gate or a neighbour now. `last-shape.txt` isn't used by it.

| File             | Pack      | Bytes      | Sum         |
|------------------|-----------|------------|-------------|
| phones           | 562aa26e… | 83,346,943 | 743d76492e… |
| computers        | 724c31b5… | 93,871,247 | 117f61f23b… |

The marks that this source makes (`sky-reach.winds`) have the sum 1df1a36793c5e663f6d3373389b61e047547469a42253a478c8fd7d67afc9d49. They aren't online yet:
61.2 went out with the older list, 3fb9395bc3…. What the zone says of itself (`sky-reach.traits`, the start too) has the sum 19fa8bb36a….

Bytes and sums are those of the files that go out. After the cook both get other solids put in (`swapsolid`, crates/cook/examples): the zone's own, with the fences of the
four bridges open and a ramp from the road down onto each deck, as wide as the cutting. The ramp is only solid, nobody sees it. `openbridge` makes them:

    cargo run --release -p physics --example openbridge OLD.solid NEW.solid fence ramp wide

OLD.solid comes out of the computers' pack (`solid`, crates/cook/examples), for both files: `samesolids` of the release compares them.

Known gaps of 61.2, phones, from about 1.6 to 1.7 km in front of a side and 1.8 km over a corner, at full detail: the islands at (69, -168, 162), (163, -178, 61), (-193, -1, -114) and (-173, -16, -93) are missing.

## How it stands (2026-12-27)

- **The four barred bridges** hang out of the gates as in the room, 46 m long, bars and all. They reach over the strip, so the strip
  gives way: `world.ts ring ... --hollow 12` lays its verge 12 m down at the gates, the bridges end in the road's bank, and no road
  turns in. On foot one goes in over the bridge, whose bars are only drawn, or over a path beside it; in the south one jumps the last metre of that path.
- **Behind the road the land drops off** to the sea of cloud, which the zone's own sky draws at the room's height. Who falls there, or
  off an island, is put back to where they last stood: `src/winds.ts` hands the engine the depth and the ground without a way on.
  A few metres down the wall takes on the clouds' own colours: `@veil` in `shaders/land.ts`, with the numbers of `shaders/sky.ts`. Change both together.
- **It looks different on purpose:** the haze is the engine's own now (`zone.fog`, fitted to the room's formula), so near and far
  shapes get the same air, and grass throws no shade, as in the room.
- **Lamps** (`src/lamps.ts`): the room has 499 and lights the ground with the four nearest to the player. Here 2 go in, by a rule:
  those whose reach touches the road's ring. The zone's shaders hand over finished light, and the engine gives such surfaces, and
  whoever stands on them, no lamps; so the other 485 would light nothing, and more than 255 stop the build. (12 hang on things that
  are hidden.) Lanterns, halos and pools of light glow by themselves and are all there. **What is missing is the warm light round a
  lantern in the shade.** When the engine lights finished surfaces, `FINISHED_TAKES_LAMPS` in that file lets every lamp in.
- `src/mist.ts` can close the square below the roads with walls of mist. They are off: from outside one saw their straight
  edges against the clouds. `SKY_REACH_MIST=walls` or `outside` shows them.
- Known blemishes: a hard straight edge in the shade on Harrowmere, a rectangular darker patch on Goatfell. The one sill
  that shared a plane with the east road's planks has moved back by 2 cm, like the other three.

- **The Rootvault's return cage** goes from the Heart of the Keel up to Anchorhold and back by the clock (`src/cage.ts`), 6 s at each
  end. In the room it waits for a rider and for a quest. Its two ropes keep their full length, because a mover can't grow shorter: the
  cage runs up along them.
- **What ends at 500 m:** what the room itself stops drawing from 100 to 200 m on (`src/tiers.ts` asks a second room, seen from afar),
  if it is no wider than a metre, and loose pieces under 1.6 m, ropes and rails (`src/leave.ts`). Of a crown the shoots stay that the
  room shows from afar, and a few trees at a time have a shape of their own (`src/crowns.ts`; one tree each took a page of the pool at every distance), so that the cook can close it: before, no shell fitted
  an orchard, and leaves were half of the zone's weight from 8 km on.
- **Paths** live in the lawns' points. `land` in `src/slim.ts` keeps those that carry them; `tools/paths.ts` counts what is lost.

Open, by worth:

1. The islands' own shapes: 28% of the triangles at 2 km, 33% at 4 and 8 km. Each is one closed shell. It isn't their colour
   noise: with colour, uv and the other point data made even, each alone and all together, their weight stayed the same.
2. The whale's garden ("Old Mossback, beneath the garden", mover 156): 25% of the triangles at 16 km, 9% at 8 km. It moves,
   so it never joins the land, and nothing this big ever leaves. A lighter hide, at most 12 cm off, was tried and taken
   back: at 5 and 10 m its bands and fin tips looked blocky.
3. Trees: 22% at 16 km, 19% at 8 km.
4. Mover 165's wood: 40 clusters from 8 km on, 13% at 16 km.
5. The cook warns of 1,655 pages of models seen from 2 km, where a zone's share is 1,000.
6. Islands far above and below the roads lean out by up to 6.7 m.
7. The storm's fading between 160 and 240 m has only been looked at from 450 m on, where it is gone.

No coarse copies are stored on top of fine ones: the islands' land is 2.4 times the square because it has tops and undersides.
