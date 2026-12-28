# Nine Dragon City V2: who draws what, and what of it we have

The city we copy is drawn by many small programs: districts, painters, a file of
plain boxes, a sky. Three times a whole kind of thing was missing in ours and
somebody found it by looking at a picture. This list exists so that nobody has
to find a gap that way again. It names every file of V2 that puts something into
the picture, and what became of it here.

Read on 27 December 2026 from V2 at the source commit in
`zones/nine-dragon-v2/source.json`. When V2 changes, go through
`src/zone/city`, `src/moving`, `src/look` and `src/zone/open` there again.

- **in**: it stands in our zone, from V2's own places and by V2's own rule.
- **not in**: it is missing and is meant to come.
- **left out**: it stays away, with the reason.

## src/zone/city: what draws

- `district.ts`, `dress.ts`, `shapes.ts`: the looks of 132 districts. **In**
  (`src/dressed.ts`, `src/convert.ts`). They leave at 140 to 222 m, and from
  138 m the plain houses under them stand in, as V2's do.
- `skyline.ts`: what is seen from the whole city: the studio and gate houses on
  Goodnight Bridge, the lit door, the wheel, the chimneys, the theatre's name,
  the cabins on their line. **In**, and since 27 December at every distance
  (`ALWAYS` in `src/convert.ts`); before that they left with their street.
  **Not in**: the theatre's two flat walls, which V2 shows only while the
  terrace itself is away.
- `line-cabins.ts`: the two cabins of the old cable line. **In**, standing.
- `painters/fronts.ts`: windows, balconies, cages, shutters, shops, air boxes on
  the plain houses. **In** (`src/fronts.ts`, `src/flats.ts`), but see "Dice".
- `painters/things.ts`: awnings, tarpaulins, stalls, tents, washing, flags, tin
  roofs, drums and tanks of the plain city. **In** (`tools/the-city.ts`,
  `wares`), up to V2's own distances of 60 to 170 m.
- `painters/signs.ts`: the city's own signs. **In** (`shaders/boards.ts`; trays
  and tubes up to 28 m, boards up to 320 m). The flicker of tired signs stands
  still at its mean.
- `painters/surfaces.ts`: worn nosings, stringers, caps and welds on the plain
  city's stairs and rails. **In**, up to 20 m.
- `painters/district-stairs.ts`: the same on the open stairs of 16 districts.
  **In**, up to 28 m, bare steel up to 10 m.
- `painters/lift-cars.ts`: the cars of the goods lifts. **In**, standing. The
  one that runs stands at its lower street.
- `painters/side-rails.ts`, `side-rails.ts`: railings that close a gap. **In**.
- `roofs.ts`, `roof-near.ts`, `roof-shapes.ts`: huts, tanks, gardens, washing on
  the plain roofs. **In**: boxes from afar, own forms up to 32 m.
- `stair-lamps.ts`, `stair-bodies.ts`: caged lamps over the main tower's
  landings. **In**, with their light.
- `pools.ts`: pools of light in the plain city. **In**, as lamps of the baked
  light (`tools/light.ts`).
- `stop-post.ts`: posts of the travel stops. **In**, without a function.
- `gates.ts`: shutters across closed ways. **Left out**: V2 has none now, since
  all 132 districts are open. If one is closed again, it is missing here.
- `land.ts`: the rock. **In** (`src/plain.ts`, `land`).
- `open.ts`: the sheets of water. **In** (`water` in `shaders/city.ts`). The
  water of single districts has a look of its own there, see below.
- `undress.ts`, `cut.ts`, `cuts.ts`: painted parts that a district replaces, and
  rooms cut out of full houses. **In** (`src/room.ts` asks V2's own code).
- `indoors.ts`: the city is not drawn while one is in a room, and four lamps
  burn there. **Left out**: nobody goes into a room here yet.
- `key-light.ts`: a small lamp beside the lens in a talk. **Left out**: nobody
  talks here.
- `shower.ts`, `covers.ts`: rain and where it doesn't fall. **Left out**: the
  city we copy is the dry evening. The wet ground of that evening is in.
- `bridge.ts`, `climb.ts`, `cleared.ts`, `lent.ts`: a fight, a finding, a house
  that falls in a story. **Left out**: play, not city.

## src/zone/city: what draws nothing

How V2 loads, keeps and forgets, where one may walk and where a hook holds:
`again`, `ahead`, `bake`, `before-doors`, `beside`, `blocks`, `bodies`,
`cuts-bake`, `cuts-now`, `early`, `edge`, `edges`, `edges-files`, `entering`,
`files`, `files-ahead`, `forgets`, `held-back`, `hooks-bake`, `land-bake`,
`lid`, `marks`, `meant`, `now`, `painted`, `placed`, `quicker`, `railing`,
`reach`, `road`, `roofs-bake`, `shapes-worker`, `stale`, `stream`, `streets`,
`territory`.

Two of them matter for the picture all the same. `stream.ts` decides what is
drawn near by: painted parts stand only in the cells of 64 m round the eye, so
in ours they end at 112 m. `src/far/far.ts` leaves out of the far picture
every box whose second longest side is under 24 cm.

## Outside src/zone/city

- `src/page/drawn.ts`, `src/page/kinds.ts`: 285,000 painted boxes and what each
  is. **In** (`src/plain.ts`); boxes for which a painter has signed are left to
  its things.
- `src/page/pieces.ts`, `src/page/rock.ts`: houses, bridges, rock. **In**.
- `src/far/far.ts`: the city beyond the near cells. **In** (`far_home`,
  `far_block`, `far_land`).
- `src/fronts/rock.ts`: windows broken into the bare rock. **Not in**.
- `src/look/towers`: 714 houses behind two streets. **In** (`src/towers.ts`).
- `src/look/light/hills.ts`: hills, skyline, plain and river. **In**
  (`shaders/sky.ts`, `src/heaven.ts`).
- `src/look/light/haze.ts`: haze with light in it. **In** (`haze_` of the sky).
- `src/look/light/wet-shine.ts`, `lines.ts`, `mirror.ts`: long lines of lamps in
  wet ground. **In** as reckoned lines; the true mirror is **left out**, it
  would draw the whole street a second time.
- `src/look/parts/steam.ts`: steam over pots and drains. **In** with the moving
  things.
- `src/moving`: craft, barges, trains, great screens, birds, lanterns. The rows
  are V2's (`src/moving.ts`). Barges' light on the walls: **not in**.
- `src/things/wall.ts`, `walls.ts`: dressed walls along the missions' ways, with
  their papers. **In**.
- `src/things/tabletop.ts`, `ring.ts`: what lies on tables and stands along the
  two ring streets. **In**.
- `src/zone/open/hooks.ts`: the irons a line holds on. **In**, without function.
- `src/zone/open/rooms.ts`: signs at the doors of rooms, and doors that stand
  open. **In**, without function.
- `src/rides/cable-look.ts`: two cable cars and their ropes. **In**, standing at
  the platform. The bills inside the closed cabin are **left out**: nobody can
  see them from outside.
- `src/zone/open` for the rest, `src/zone/finds.ts`, `src/zone/thrown.ts`:
  chests, finds, luggage, telescopes, race hoops, camps, radios, what a story
  puts down. **Left out**: each has a function, and without it would be a lie.
- `src/crowd`, `src/hero`, `src/actors`, `src/look/light/soles.ts`: people and
  their dark soles. **Left out** of the zone: the engine has its own people.

## What single districts make by hand

`tools/import-things.ts` runs all districts and writes down every thing that
stands; `assets/own.count.json` has the count and, under `waits`, everything
that was not taken, with its reason. As of today:

- in elsewhere: painted street signs and prints (`src/flat.ts`), houses behind
  two streets, the cable cars' numbers.
- 42 chess pieces and the like that lie under the world until their turn comes,
  and 19 things that have no copy at first: **left out**, V2 doesn't show them
  either when one comes.
- 25 things hidden at first (glass eels, sky lanterns, the clocks' second set of
  hands, the passing train of Kitchen Line): **left out** for the same reason.
- 52 of light, smoke or water that one looks through, and 10 whose look is a
  program of their own (the black river, ring water, market water, three
  glowing sheets, a film in a yard): **not in**, unless `src/steam.ts` has them.
- Shadows of people behind lit panes in New Tower: **not in**.

## Dice

V2 chooses forms, colours and sizes by dice of its own. A thing that stands in
the right place with another die is a wrong thing: shutters, bales and signs
were found that way. So every place where our importer chose by a number of
its own was looked for on 27 December.

- Plain houses (`own` in `src/plain.ts`), stars and lights of the sky, worn
  stairs, stalls, awnings, washing, plain signs: V2's own number.
- Roofs: V2 draws each thing by its own number, 5 million triangles in all. Ours
  has twelve forms a kind, and one more wherever two alike would stand within
  30 m of each other. 397 forms, 668,000 triangles.
- Windows, balconies, cages, hoods and washing of the plain fronts
  (`src/fronts.ts`, `src/builds.ts`): V2's own number says which parts each has.
  Every one of the 263,000 is drawn once in the build and sorted: 661 forms of
  652 builds, and each copy brings its own width, height, depth and paint.
  **Not V2's to the letter:** 5,482 whose build is too rare to keep wear the one
  most like it (3,871 balconies, 864 lit doors, 419 washing poles, 328 others).
  Lengths inside a build, pots and clothes on a balcony and what stands in a lit
  door come from the form. With all of V2's own it would be some 300 MB.
- `FEW.most` in `src/dressed.ts`: 0, so nothing in the districts is made alike.

## How to check it again

- `node study/bodies.ts <what the page said> <what the import found>` lists by
  district what is in one and not in the other.
- The rest is only known to the running page: open it, walk `scene.children`,
  and look for a mesh whose name nobody here knows.
