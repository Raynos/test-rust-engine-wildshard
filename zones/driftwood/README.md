# Driftwood

> Written by: Claude. A clean room as an Engine 2 zone, built in Node from its own code.
> Source: `driftwood-clean-room` at `933c8428`, imported into `src/room/`. Its files: SOURCES.md.
> There is one version, and it is the room: no road and no causeway crosses it. One goes by boat, by manta or by board.

Islands on a bright sea, and under the sea, held up by nothing, a second world: the Dry Deep.
It is always mid-morning on a clear day, with the tide at its middle.

```bash
node packages/sdk/src/cli.ts build zones/driftwood --no-cook    # from the repo's root
node packages/sdk/src/cli.ts check zones/driftwood --no-cook
# after `cook driftwood.ringed.wspack large.wshard rounded shut`, the balls of the trench, then of the other closed places, then renew and relink
# and last its shade file: cargo run --release -p cook --example shade -- driftwood.ringed.wspack driftwood.wshard driftwood.shade
python3 tools/balls/balls.py large.wshard driftwood.ringed.wspack zones/driftwood/balls-trench.txt one.wshard --missing --joint
python3 tools/balls/balls.py one.wshard driftwood.ringed.wspack zones/driftwood/balls-deep.txt two.wshard --missing --joint
cd zones/driftwood
node tools/shoot-zone.ts driftwood pictures/full
node tools/groups.ts                                            # how its shaders group
node --experimental-transform-types tools/prove.ts <the room>   # the same shapes?
```

## What it holds

- **The same shapes as the room.** `tools/prove.ts` builds both worlds with the same chance.
  Before the steps that make the file small, and against `aaaeff5`, all of its land, roots, shore and
  cliffs and 1,141,077 of 1,141,989 triangles of its buildings are the same, number for number. The
  Deep's newer places add 142,936 triangles and replace 912, and 8,188 of 49,008 scattered copies
  stand elsewhere to keep clear of them.
  The conversion then changes a few of them so that the
  zone stays light far away: see "What leaves with distance".
- **Four spaces.** The air, the sea, the Trench and the Dry Deep each have their own light and fog.
  Every shape is cut at the still water (-1.25 m) and at the Deep's ceiling (-80 m).
- **The Deep's newer places:** a great shape at eight of them (a lantern tree, the mother kelp, the
  smith's hammer, a gate of bone and more), 90 finds along the ways, the Drowned Court, a crew's
  yard at the Keep, and down the Trench a chain of lit things between stone crowns and kings.
  Plants and loose stones keep clear of them.
- **Water sheets.** Only the sea from above is seen through. The other three are solid, because
  see-through things are drawn after everything else. They are marked `throwsShade(sheet, false)`.
- **The pirate ship** sails the room's own round, lifted by the room's own waves.
- **The Maelstrom:** the sea's sheet has the room's bowl, 14 m deep, with an
  open throat 56 m wide. A wall of standing water goes down to the Deep's floor, 120 m below, and
  Maelstrom Keep stands at its foot (`bowl` and `throat` in `src/sea-mesh.ts`, `throat` in
  `shaders/water.ts`). It pulls nothing in yet, and boats ride level over the bowl: both need the
  engine.

## What leaves with distance

One zone among 6,561 has to be light from far away. Marked `far(thing, 'none')`, a thing is gone
by 500 m, unless it names its own distance with `gone` and `thin`.

- **Everything under the surface:** the sea bed, the Trench and the Dry Deep. From 220 to 370 m
  the sea closes and takes the colour of its bed (`surface_sea` in `shaders/water.ts`), so an
  empty bed is never seen. Each thing in the sea measures from its own middle, or it would leave
  in front of a camera at a corner.
- **Loose small things:** building parts up to 3 m, slabs up to 6 m, stones up to 8 m. They go in
  blocks up to 96 m wide with up to 1,800 triangles (`apart` in `src/small.ts`). Few and full
  blocks matter: each is a model, and with 1,233 models the cook found no room for them all.
- **Props made only of small pieces,** such as lantern posts and fish racks, leave whole.
- **The molten seam and the hot air** are see-through. A plain strip in the seam's far colour lies
  12 cm behind it and stays (`seamBed` in `src/convert.ts`). The hot air thins out from 300 m.
- **Prints in the sand** fade out by 110 m, as before, and are gone by 153 m, in blocks of 16 m. Further out the
  engine draws the cook's paint and no longer runs their shader, so a fade alone would let them come
  back. The engine measures how far off a thing is from the point it stands at: as one thing, all prints
  more than 88 m from the zone's middle were missing.
- **Palms** stay longer: they thin out from 1.5 km and are gone by 4 km.
- **The Deep, the Trench and the sheets of the sea go all at once** (`together` in `src/convert.ts`): their
  parts stand at the middle of their space, so nobody inside loses one of them. Small parts would begin
  to go at 87 m from there, while the Deep's corner is 363 m away. They stay until 400 m.
- **The Deep's ground cover** stands whole as far as 20 m and is gone at 25.6, as in the room (`src/ground-cover.ts`).
  That word is in the zone's `.traits`, so the world's `.traits` must be written anew with it.
- **Wide floors of the hidden places** come in tiles of 62.5 m that overlap by 1.5 m, since a model
  must fit one group at its last step. With 125 m the Deep's floor kept too much in its last steps.

At the zone's edge: the rock walls stand 2 cm inside the line, and jetties end 1.6 m before it.

## What keeps the file small

The room makes its shapes for a graphics card, not for a download. These steps change how a shape
is stored, and move no point by more than the distance given.

- **Shelves on cliffs keep each piece** (`src/ledges.ts`), with one flat top and one face, and every
  corner stored once. The room lays a shelf anew in every triangle of the ground, with both ends
  closed. Here two pieces become one only where they run the same way within 1.2 degrees, and an end
  is left out where the next piece covers it.
- **The shader finds a steep face's own plane** (`stand` in `shaders/land.ts`), as the room's flat
  normals give it. The points keep round normals, so each corner is stored once. The eye tells which way
  a side faces: at a shelf's end the round normal points along the side, not out of it.
- **Points go where nobody misses them:** up to 3 cm on the islands' ground, 8 cm under the sea, and
  on what is built 2 mm to 1 cm by the size of the piece, twice that under water. The simplifier's own
  error misses thin spikes and folds. So `slim` (`src/slim.ts`) looks for surface near points of the
  old shape and the new, locks the corners where it is too far off, and starts again.
- **A triangle with the edge of a shadow on it stays as it is** (`src/shade-edges.ts`), on all land and on
  what is built from 1 m up. The cook bakes light at corners. In sand with fewer of them, the same
  shadows turned up in other places. The light is worked out at each triangle's corners, the middle of
  its sides and its own middle, once everything stands, so the land is thinned last.
- **Triangles with a side of 3 m or more keep the room's corners** (`BROAD` in `src/slim.ts`). The cook
  bakes light at corners and halfway between them, so a wall or a floor that is cut another way gets its
  shadows in other places. There are few such triangles.
- **Corners of one colour are joined** (`src/corners.ts`). The room tints every triangle a little by
  chance. That is part of its look, so only colours up to 3.5% apart become one.
- **Loose pieces that stand in three places or more are stored once** (`src/copies.ts`), if they are
  small or under water. Each copy wears the first one's tints. It may be off by 1.5 cm or 3% of its
  size, since the room bends some pieces by chance.
- **Nothing may shrink or go.** A flat sheet with a front and a back has no rim, and the simplifier
  folds it up to nothing. So a piece that loses 4% of its surface, or whose box shrinks, keeps all its
  triangles.
- **Land in the plane of a floor lies 8 cm lower,** 15 cm in the Deep (`src/under-floors.ts`), and the
  roots reach 15 cm into the Deep's ceiling. In the room they share one plane, which flickers. This one
  isn't for size.
- **Pictures:** the sky's rows lie closest at the horizon. Four faint tiles and the shore's map have
  half the size.

## What differs from the room

- **Copies have one light for all of them.** Where the edge of a shadow crosses one, as on the four
  port houses, it is as bright all over as the spot above its top. Copies made for size are checked with
  the SDK's `keepShade` and welded where it would show. The older ones, from the room's own kits, are
  left: welding them costs too much. One light value for each corner of a copy, kept by the engine,
  would mend it.
- **Some walls and roofs in the sun are in shade,** as on the red port house. The room has no such
  shade. The light is baked at corners, and these probably lie inside a beam or under a rib, where no
  sun reaches them (not tested yet).
- **The sea ends in a hard line** at the zone's edge in pictures of the zone alone,
  with plain sky colour beyond. That is expected: neighbours stand there in the grid.
- Left out of the Deep's newer parts: what the story switches (the ring round the Throne, the great
  lanterns that lift the sky, the crown) and the small lights under the ceiling. The room has them
  since `e07dcadb`. The ceiling hangs over the three unlit lanterns as there, but it doesn't
  breathe (in the room 1.6 m up and down).
- The zone needs two kit files of the room. If the room's folder isn't found, the build only warns
  ("kit set port not loaded, the sites draw their primitives") and draws plain blocks. So read the
  build's text before a cook.
- Left out: people, beasts, enemies, quest things, small moored boats, bubbles and embers.
- Left out because they need zone code: storm fronts, waterspouts, rain.
- The net of light doesn't fall on built things in the Deep, only on its floor. It would need a
  ninth group of shaders. A zone can ask for up to twelve now (`budget`); this one doesn't yet.
- The Deep's ceiling lacks the room's finest white threads. From about 200 m on it is drawn by `far_ceiling`, the zone's
  first of two looks that keep their picture far away. It lays the water's veil itself, as the near one does, so the
  engine must not lay the Deep's `veil` over it once more.
- Land and rocks in the Deep take the engine's one haze from about 200 m on, turquoise everywhere. In the room the haze
  has the colour of the place the eye is in, orange over the forge.
- The shafts of sun (`src/shafts.ts`) hang on the room's own lattice, but drift with the engine's clock: at one moment
  other cards shine than in the room. Each keeps its finest shape as long as it stands (`rounder`): near a card's middle
  its directions lie decimetres apart, and a coarser shape makes one of several.
- Cables of the zip lines don't fade when they get thinner than a pixel.
- In 3,996 places a built thing's corner under water wears no tile, because the shader there has
  no room for that picture (deep stone and mushroom cap).
- Copies near the edge reach up to 3.3 m past the square.
- **The Deep's leaning spires carry where one sees them,** also at the Trench's mouth, near (120, -51, 160). The
  room pushes them up to 7 m sideways in the picture only, and its people fall through that rock.
- Where the room's bed ends 2.5 to 14 m deep, our beach begins as a ledge over it (23 of 500 places on the
  edge). There the first 8 m of our sand go over into the look of the rock under it, or its edge would be a
  bright level step: `LEDGE` in `src/beach.ts`. The ledge itself stays: the road's verge lies under the sand.
- The open sea's floor and the edge of the sea's bed share a plane 80 m down, 742 m2 in all. They may
  flicker there. Lowering one could open a slit where they only meet.
- The hot air over the peak is blended here and added light in the room. That would need a ninth group
  of shaders too.
- The check lists built things that lie within 50 cm over the ground. That is how the room lays
  its floors and paths. Nobody has looked at them from far away in the engine yet.

## The ink lines

The room draws them over the finished picture. The zone doesn't: they are to be an engine feature.
From `src/room/render/ink.ts`, after the colour step and before the dark frame.

It reads depth only, at the pixel and at four neighbours. `w` is near distance over distance, so
it runs straight across any flat surface. `a` and `b` are two neighbours on one line.

| Step | Formula |
| --- | --- |
| Reach, pixels | `mix(3, 2, smoothstep(4, 30, z)) * height / 900` |
| Gap | larger of `(2w - a - b) / w` across and up |
| Outline | `smoothstep(.03, .09, gap)` |
| Fold | `(2w - a - b - .5 abs(b - a)) / w`, `smoothstep(.003, .008)` |
| Fold's end | `1 - smoothstep(60, 160, z)` |
| Inner line | `max(smoothstep(.012, .03, gap), fold)`, at half the reach |
| Fade | `1 - smoothstep(110, 340, z)`, in the Deep 70 to 200 |
| Haze | `exp(-2.5 * .0016 * z * z / (z + 160))` |
| Thin things | up to 80% weaker from 22 to 60 m |
| Ink | `min((.02, .011, .02) + .3 c * c + .05 c, .34 c)` |
| Result | `mix(c, ink, max(outline * .96, inner * .5))` |

- `z` is distance in metres and `c` the pixel's colour. The room's haze number is .0016.
- A slow wave of 12% along the stroke gives it a hand's pressure.
- **The ground's mark:** sand, turf and leaves take no inner line. Their outline is
  `.4 * smoothstep(.45, .9, gap)`, so only against something far behind.
- **No line** on what glows. See-through things hide the lines under them by their own opacity.

Also not imitated: the frame's darker corners (.28), and a diver's dark rim and slow wobble.

## Its hero

`heroes/castaway.ts` is the recipe of the file that is online, and **it no longer makes the same file**: the room has moved on
since, so its bytes are others now. The file online stays as it is. Whoever brings this zone to the room's next version makes
the hero anew and shows both, old and new, as a pair of pictures.
