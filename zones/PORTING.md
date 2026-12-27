# Porting a clean room to an Engine 2 zone

Written from the pilot, Sky Reach (`zones/sky-reach`). It says what to do, in order, what went wrong,
and what a tool should do so the next person doesn't have to. Read `docs/architecture.md` sections 4
and 8 first, and `packages/sdk/README.md`.

The idea in one line: **run the room's own world code in Node, unchanged, then translate the finished
three.js scene once, in one file.** Don't rewrite the room piece by piece.

## The parts of a zone

| File                    | What it does                                      |
|-------------------------|---------------------------------------------------|
| `room.json`             | Which room, which commit, what to keep and cut    |
| `source.json`           | The full commit and every file copied             |
| `src/room/`             | The room's own world code, copied by a tool       |
| `src/cuts/`             | Tiny stand-ins for the parts of the game left out |
| `src/build-room.ts`     | Builds the room and returns its scene             |
| `src/still-life.ts`     | Runs the room's loop with nobody home             |
| `src/motion.json`       | Every loop that was recorded from it              |
| `src/convert.ts`        | Room materials and meshes to the contract's       |
| `shaders/`              | The room's programs, rewritten in WGSL            |
| `zone.ts`               | Puts it together: movers, solids, lamps, light    |
| `viewer/`, `tools/`     | Pictures beside the room's, and the checks        |

`convert.ts` and `shaders/` are where the work is. `zone.ts` is 70 lines.

## What the zone says of itself

Nothing outside the zone's folder knows it. In `zone.ts`:

- `zone.hero`, `zone.mount`: who one is here, and what H calls.
- `zone.look`, `zone.tryLook`: how its light is finished.
- `whole`, `shapes`, `inShade` at a field: what a meadow needs so that it doesn't thin out too near.
- `zone.underfoot`: the shaders that the ground wears, or phones paint it plainly.
- `zone.view`, `zone.music`, `zone.inside`: for the menu.
- `zone.mustHave('shade')`: the page isn't put together without it.

Beside it: `menu/`, `map.txt`, `credits.txt` and `heroes/`. `wshard traits <zone>` writes all that is text in seconds, without a cook.

## The recipe

1. **Pin the room.** Write its commit into `room.json`. Start from the entry that builds the world
   (`docs/research/experiments/rooms-in-node` shows it for all eight rooms).
2. **Copy the world code** with `tools/import-room.ts`. It follows the imports from the entry, copies
   only what the world needs, and points cut modules (audio, quests, physics, people, particles) at
   the stand-ins. It changes four things only: `.ts` on imports, `type` on type-only imports,
   `constructor(private x)` written out, and the cuts.
3. **Prove the copy** before touching anything. `tools/room-manifest.ts` lists every mesh of the
   original (shape, place, a hash of its numbers) and `tools/compare-room.ts` compares. Do it now:
   once you slim or edit, this check can't find a copying mistake any more.
4. **Take the room's pictures.** `tools/shoot-room.ts` builds the room, hides the player and saves
   the views in `cameras.json`, with the room's clock for each in `times.json`. Clouds, movers and
   wind only line up if both sides use the same time. Pick 12 views: each gate, the middle, the air,
   from below, one towards the sun, one straight down, one indoors.
5. **List the programs.** `tools/programs.ts` and `tools/census.ts` print every shader program, how
   many triangles use it and which settings differ. Write shaders in that order.
6. **Write the converter and the shaders together,** the biggest first. A clean room usually has one
   "prop" program that hides six materials behind a number on each point (wood, stone, cloth, metal,
   lamp, leaf). Split the mesh by that number and give each kind its own short shader.
7. **Record the movement** with `tools/record-motion.ts`. It runs the room's loop for six minutes of
   room time (about 11 s of CPU), finds each object's period, and keeps as few poses as stay within
   1 to 3 cm. `record-motion.ts check` runs it all again and compares 400 times in each first round.
8. **Take the solids from the room's own physics.** The stand-in for its physics keeps every shape
   the room registers. They become hidden meshes, one for each surface and one for each moving deck.
9. **Match the colour,** then slim, then write the travel version. In that order: colour hides
   behind geometry changes, and the travel version changes everything.
10. **Check:** `wshard check`, `compare-room` with `SKY_REACH_SLIM=0`, `record-motion check`, and all
    12 pictures by eye, at full size.

**A new version of the room is a new hero, too.** Its recipe is in the zone's `heroes/`, and takes the body out of the room. Run
`wshard hero` on it, and show the old and the new one as a pair before the new file goes out.

## How long it took

One Opus 5.6 agent, from the timestamps of its own log on 22 December 2026. The Mac was shared, with
a load between 14 and 160, so builds that take 20 to 35 s alone sometimes took three minutes.

| Part                                      | Minutes |
|-------------------------------------------|--------:|
| Reading the contract, research and room   |       2 |
| Import tool, copy, proof that it matches  |       4 |
| Finding what is over-dense                |       5 |
| Room pictures                             |       5 |
| Reading the programs, first 19 shaders    |      13 |
| Viewer, first WebGPU pictures             |      14 |
| Matching colours                          |       8 |
| Movers: recorder, bugs, check             |       6 |

The importer, recorder, viewer, picture tools and checks are done now, and only their names say Sky
Reach. A second room pays mostly for shaders and colour.

## Which build the room draws where

Do this before you slim a zone or make stand-ins. The room's look at 60 m is the look of the build it
draws at 60 m, and that can be a different tree from the one beside you. The engine simplifies a full
tree but keeps its leaf area, so it never arrives at the room's plain one.

Pine Hollow used only the full trees. From 30 m on they were too full and too green, and no trunk or gap
showed. What the room does, and what we had missed:

| Distance | Pine Hollow's room draws | Light |
|---|---|---|
| to 30 m | the full tree: pine 1,291 m² of leaves | as usual |
| 30 to 84 m | a plain build: 452 m², one trunk, no limbs | the same |
| past 84 m | a picture of the plain build, on two crossed cards | about half, less at the foot |

1. **Find the switches.** Search the room for `lod`, `level`, `billboard`, `impostor`, `near`, `far` and
   for `.count =` and `.visible =`. Look at limits too: Pine Hollow draws at most 96 full trees of a kind.
2. **Write one row for each kind and stage:** distance, triangles, leaf area, and the light: the
   material, the way its normals face, any factor on its colour, and whether it takes shadow. Note what
   changes a distance, such as the quality setting or how high the camera stands.
3. **Measure one thing in both pictures,** at 60, 150 and 250 m: mean colour, contrast, haze taken off.
4. **Let the room's own plain build take over** where the room does, or a little later. The full one
   leaves with `far(full, 'none', { thin, gone })`. With `leaves()` each leaf shrinks where it hangs, so a
   crown goes tree by tree. The room may switch at once, ours should slide.
5. **Never hide the plain one by its distance** if it would look wrong when seen. Shaders can end at 30 to
   60 m. It has to lie inside the full one, made of the same boughs.

## Traps

**Getting the room to run**

- Node strips types but doesn't rewrite code: parameter properties and imports without `.ts` fail.
- Things the *game* places aren't in the world builder. In Sky Reach that was quest props, particles
  and festival lights. List what is missing from the pictures, not from the code.
- The room at time 0 isn't the room you see. Objects settle, hide and appear in the first seconds.
  Run its loop first, then read the scene. 31 objects had moved and 25 had changed visibility.
- Quests lock things. Choose a state on purpose ("everything open, nothing running") and write it
  down. It makes a few pictures differ from the room's for a good reason.
- Many rooms draw by the camera: three builds of a tree, grass in rings, 200 rocks out of 1,300. The
  finished scene then holds only what one camera saw. Read the *placement lists* behind it, and list the
  room's builds with their distances (see "Which build the room draws where").
- Read what the game changes while it runs (weather, wind, time) from the running room, not from the
  starting value in the code. Nalati's clouds are 0.4 in the code and 0.62 to 0.66 in the room's
  pictures, and at 0.4 the sky was almost empty. `tools/room-pictures.ts` prints such values.
- `Math.random()` is refused during a build, also in the room's own code. Search the imported files for
  it and put in a fixed number.
- A room's `dist/` can be older than the commit you pinned. Build that commit in a scratch folder before
  taking reference pictures.
- `fetch()` is refused during a build. Nalati's importer points it at files in `assets/` instead.
- The game's solids can stand for things only the game draws (archery targets). Without the picture
  they are unseen walls, so leave them out.
- Compare *placements in numbers*, not only pictures. Nalati's `tools/same-places.ts` reads the lists of
  the running room and of the zone's build, and compares them to the centimetre (28 lists, all the same).

**Movers**

- A short shift always looks like a repeat. The first period finder gave kites a 0.5 s loop. Start
  the search only after the thing has once been far from where it began.
- Judge loops with fixed limits (10 cm, 2 degrees). A limit based on the loop's own error let a kite
  that was 2.1 m off pass.
- Round quaternions and they stop being whole: normalise each key.
- A mover can't change size. A rope that stretches has to be frozen or made of sliding parts.
- Objects are found by their place in the scene, so record again after any change in what is built.
  The travel version needs its own recording.

**Light and colour**

- three.js r155+ and most rooms leave out 1/pi in different places. Fix it once, in `zone.ts`: a room
  whose shaders multiply colour by light directly needs its sun and ambient times pi.
- Rooms grade the picture at the end. Give that step to `zone.grade(fn)`, not to every shader. If you
  can read the room's own function, port it. If not, fit one curve on 1,500 or so pixels of the *same*
  view from both sides. A curve for each channel turned the sky yellow and the rock red. One curve on
  the brightest channel, which keeps the hue, was right (error 5.1 of 255, from 8.1).
- Pass real `Color` objects. An array for a colour was silently read as white.

**Shaders**

- Point data costs more than triangles. Four extra numbers on every point were 151 MB of the pack.
  If a number only feeds a fixed colour, work the colour out in the converter and drop the number.
  Sky Reach went from 688 to 565 MB that way.
- Past 240 m (blending in from 160 m) the engine draws a baked look. The cook makes it by running your
  own shader at each point and storing one colour there, so you don't set point colours for the far
  view. Detail painted onto big faces blurs there. Small baked pictures for signs and bright walls are
  coming (`docs/research/codex-far-look.md`), so don't add points to work round it. A plain viewer that
  runs the whole shader at every distance hides this.
- `far(thing, 'none')` is only drawn near by: gone by 80 to 500 m, by its size. If your mist hides it
  sooner, or it must stay longer, say where: `far(thing, 'none', { gone: 250, thin: 150 })`. It thins out
  from `thin` on (0.35 of `gone` if left out). Past about 2 km there is only room for some dozens of
  whole blocks in a zone. The cook warns when something leaves while it still shows; `mist(240, 0.9)` on
  the space tells it that your shaders hide nine tenths of the view there.
- **What is told to leave stays in full detail until it goes.** The cook makes no simpler forms of it, so a
  late `gone` can cost more than it saves. Nalati's bushes with `gone: 1500` took its clusters at 500 m from
  54,000 to 66,000; left alone, the cook had them down to 2% at 1 km. Let things go by 500 to 600 m, or
  leave them to the cook, and weigh before and after. Rocks that stayed whole far away were worth it.
- **A plain stand-in from afar pays, if it lies inside the full thing.** Let the full one go by about
  430 m and keep a shape of one cluster (64 points, 124 triangles) in its place: the room's own far tree,
  one skin for a crown of leaf masses (`crownSkin` in `zones/mossgate/src/small.ts`), a rock of 140
  points. No shader can hide a stand-in past 27 m, since painted points may be drawn from there on, so it
  has to lie inside the full thing. Nalati's green cones and its sheet over the forest showed near by.
- **A far tree of crossed cards never has to leave.** Mark it `leaves(cards, { islands: true })` and its
  material `cutCards()`. With four loose cards or more, the cook closes each tree to 4 triangles
  by 2 to 4 km and joins it with its neighbours. With fewer, halve them along the
  trunk (`zones/nalati/src/far-cards.ts`). Pieces that touch count as one.
- On something that moves, `far(thing, 'none')` counts by size alone: a whale of 225 m never leaves.
- A zone's fog only counts inside its own box, so a zone seen from its neighbour isn't darkened by it.
- A material with `fog: false` gets no fog from afar either. Use it for things that glow, or for
  everything if your shader makes its own mist and stops using distance beyond 240 m.
- A shader may move a point 2 m. Anything bigger has to be a mover or a gentler movement.
- 1,200 steps is the limit for one shader and for one group of shaders, and a zone has 8 groups. Count as
  you write. If the room's look needs more, the zone asks for it in `defineZone`, with the reason:
  `budget: { groups: 10, steps: 1200, why: '…' }`, at most 12 groups and 1,600 steps.
- Decoding a leaf picture turns see-through pixels black, and then every leaf seen small has a black
  rim. Fill them with the colour of the leaves beside them (`bled` in Nalati's `src/maps.ts`). This one
  step made the broadleaf trees match.
- A `DataTexture` from a room starts at the bottom row. The SDK turns pictures over as three.js does,
  so set `flipY = false` on every data picture made in code: land masks, noise, leaf strokes, skies, not
  only road maps. Look at a road map first, because there it shows at once.
- A solid sheet that light should come through (water seen from below, a cloud sheet, a glass roof)
  darkens everything under it when the light is baked. Mark it `throwsShade(sheet, false)`. Things
  drawn with `blend` or `add`, plants and movers never throw baked shade, so they need no mark.
- Check which way water and other flat sheets face. The room may draw both sides, and a sheet facing
  down simply disappears. Nalati's stream and Brasscap's river were both invisible for hours.
- Lines thinner than a pixel need fading to their average, because rooms often smooth them over several
  frames.
- Work out what never changes and store it as pictures. With the hour fixed, Mossgate's ground colours
  are five pictures of 1024 x 1024 and its clouds and far hills one of 4096 x 1024. Its 12 shaders come to
  2,681 steps, against 6,604 for Sky Reach, and its sky is 44.
- Read what the room does to a shape by distance. Mossgate swells its flower spikes by 1.4 from about
  7 m; without that they looked half as many.
- Mountains round a valley can be one picture in the sky, worked out from the room's own height
  function. Sample the same coarse mesh the room draws. The raw function gave jagged bars.
- What a room works out at every pixel from its height map (how deep is this water?) needs points where
  the answer changes. Nalati's stream had points on its two banks only, both under the ground, so the
  whole stream was invisible. It took a picture from close by to see it.
- Particles can be ribbons: a strip of points up the middle that the shader spreads sideways to face the
  eye, at most 2 m, with noise running up it. One shader does smoke, mist and flames
  (`shaders/air.ts` and `src/vapours.ts` in Nalati), and all of it is under 1,500 triangles.
- The room's noise isn't the engine's. The pattern differs; match its size and contrast instead.

**Slimming**

- Ask which *code* makes the triangles, not which mesh: scenery is merged, so meshes tell you nothing.
  `tools/density.ts` charges every part to the line that asked for it.
- The waste was in small round things: 9-sided stems 2 cm thick. Fix it in the two or three helper
  functions that every prop uses (`src/slim.ts` answers "how many sides for this radius?").
- Rock walls stand half inside their hill. Every copy hides a different half, so little can go from the
  shape they share. Sort the copies into 8 groups buried alike and trim each group's shape: Nalati's
  cliffs went from 4.34 M placed triangles to 3.13 M. Ground only hides things where your zone *has*
  ground: the first try cut holes in walls that lean out past the edge, and only the picture
  comparison showed it.
- A field keeps every plant only up to an eighth of its `reach`, then leaves some out and widens the
  rest. Mossgate's bell flowers looked too few and too fat until their reach went to 160 m. If the room
  also swells its plants with distance, take that out: the engine does it already.
- Grass is a field. Its plants are scaled whole, so a blade drawn short also gets thin. Make one plant
  for short grass and one for tall.
- Most parts are under 50 cm. Those are what to thin out, not the land.

## Giving repeats back as copies

From the Nine Dragon port. Some rooms build the same lantern 10,000 times and merge everything. Nine
Dragon had 22.3 M triangles and almost no copies. Now it has 2.06 M of its own and places 16.6 M, in
363,000 copies.

1. **Do it in the code, not on the finished mesh.** Count triangles by the function that asked for
   them. In Nine Dragon the repeats were in about 20 helper functions of one file.
2. **Add one call to the room's own builder:** `place(name, spot, make, tint)`. The first use of a name
   builds the shape at the origin; every use stores a spot. The rest of the room's code stays as it
   is. See `zones/nine-dragon/src/room/world/geo.ts`.
3. **Put everything that changes the shape in the name:** size class, number of shelves, colour. If
   you forget one, two different things silently become the same.
4. **Keep the dice in the same order.** Throw every random number the old code threw, even if you
   don't use it, or everything after it moves. Give a shape's own details separate dice, seeded by
   its name.
5. **Have few variants.** Stretch one shape to fit, and round what you can't stretch. Roofs went to
   three ridge lengths and a few heights. The cook merges a shape that has fewer than 3 copies.
6. **Colour:** a copy's tint has 8 bits a channel, too few for dark colours. Keep the colour in the
   shape and use the tint only to dim it.
7. **A copy may be stretched unevenly, but not sheared.**
8. **Shapes inside shapes:** build the inner one into the outer. A street lamp with its lanterns is
   one shape.
9. **Leaving out hidden faces needs proof.** Add a switch that puts them all back, photograph every
   camera both ways, and count the pixels that differ. Nine Dragon had missed the backs of shops that
   stand free of their wall: 115,936 pixels in one view, now 143. See its `tools/faces.py`.
10. **To leave things out of the travel version, mute the builder** instead of skipping the code. The
    dice still fall the same, so everything else stays where it was.
11. **Compare with the whole original loaded.** Nine Dragon draws cheap stand-ins for levels that
    aren't loaded, and for a while the port was compared with those.

**When the props are already merged,** call `shareRepeats(root)` from the SDK. It finds things that were
merged again and again and stores each once. We first left Sky Reach's repeats merged because they
looked too few to matter. That was wrong: it cooked to 224 MB, about three times too heavy. Four
steps, in order of effort:

1. **`shareRepeats`** for exact repeats. Sky Reach's props went from 3.22 to 1.98 million triangles.
2. **Stamps** for things that grow at random (trees, roots, bushes, boulders). No two are alike, so
   nothing can find them. Build 2 to 4 of each kind and place those: `zones/sky-reach/src/stamps.ts`.
   Keep lengths that the room gives in metres out of the scaling. Our roots swung 4 m off their cliff.
3. **The room's own detail levels.** Many rooms mark what to draw only up close. In the travel version,
   use the level the room would show from the nearest point of a road. See `settleArt` in Sky Reach.
4. **Land:** lawns need care, cliffs far from a road don't. Simplify the two apart, with the edge
   between them locked.

**What took Mossgate from 4.4 times too heavy to 1.3** (from 400 m, measured), with the same look from the ground:

- **Leaf hidden inside other leaf.** A crown is a heap of leaf masses pushed into one another. About half of
  an oak's triangles lay wholly inside its neighbours, 40% of a birch's, none of a pine's. Leave those out
  (`unburied` in `zones/mossgate/src/small.ts`). A piece must be closed to hide anything.
- **Trees in two halves.** Store each tree as one wood mesh and one crown mesh, `kind 'tree'`, with the same
  places and tints, and mark the crown `leaves(crown, { islands: true })`. Only then does the cook make its
  simple far crown.
- **Plants that the room itself hides with distance** are `kind 'plant'`. They thin out and go.
- **Build props whole.** The room cuts its merged props into tiles, and the cuts hide repeats from
  `shareRepeats`. Take the tiles out first.
- **Directions stored on points** keep turned copies apart. Stone only asked how long its grain was, so storing
  the length alone let its blocks be shared.
- **Trees that follow a slope** can be copies of the common tree plus a small foot of their own.
- **Small loose pieces** of what stays merged: cut them out in blocks of 24 m and mark those `far 'none'`
  (`apart`). They are gone by 500 m.

**To see what makes a zone heavy,** ask for its heaviest parts by name, from 400 m and from its worst distance:
`cargo run --release -p cook --example parts -- <zone>.wshard <the .wspack it was cooked from>`. Its totals are
the budget's own. Shares are rough where parts touch, because merged shapes have no names left far away.
`cargo run --release -p stream --bin cost -- --limits <zone>.wshard` prints the budget alone.

Keep a copy's tint at 1 or less: the engine clips it there, and a preview that reads the pack doesn't
show it. Hang new objects after the movers are found, if those are looked up by child number.

## Working on this Mac

- The command guard reads `${...}` and `Set<string>()` inside a heredoc as shell and blocks it. Write
  scripts to a file, then run the file.
- Keep test builds quick: a tenth of the grass (`SKY_REACH_GRASS=0.1`) and `--no-cook`.

## What a tool should do instead of a person

Most wanted first.

1. **Room pictures and side-by-sides** as `wshard compare <zone>`: build the room, hide the player,
   same cameras, same clock, both pictures in one file. Now copied into each zone.
2. **The motion recorder** in the SDK: `zone.record(scene, step)`. Nothing in it knows Sky Reach.
3. **The importer and the "is it still the room?" check** in the SDK, driven by `room.json`.
4. **A colour fit**: given two sets of pictures, print the curve for `zone.grade`.
5. **A first draft of each shader**: `packages/shader` can turn GLSL into WGSL. A person still
   merges look-alikes and chooses what to bake.
6. **A point-data report** at build time: for each material, megabytes of extra data and whether the
   shader's result could be baked.
7. **Finding repeats in merged scenery.** Done: `shareRepeats` in the SDK. A build could call it by
   itself, and warn when a zone stores the same thing many times.
8. **A shader step counter** in `wshard build`, with the limit beside it.
9. **A road finder** for travel versions. `road-map.ts` draws what blocks the way at road height and
   `road-find.ts` finds a line through it. Both only need a scene and a height.

## The travel version

It is a setting in the same code (`zone.travel`), never a copy. In Sky Reach it is `src/travel.ts`
(where the roads run, what steps aside, what is thinned out) and `src/sky-roads.ts` (what the roads
are built of). The room's own code asks `travel.on` in a few marked places.

1. Draw the map at road height (`tools/road-map.ts`), then find lines (`tools/road-find.ts`). Trees
   don't count as obstacles: reserve the road before the green grows and none will stand on it.
2. Bend the road round what people built. Where a gate island has no room, the things on it step to
   the side by one rule, so they keep their order and nobody places them again by hand.
3. Small bridges that would cut across a road at its height are left out: the road replaces them.
4. Record the movement again, build with `--variant travel`, run `wshard check --variant travel`.
5. Look from each gate and from the air. One glance has to say where to go.

What made Sky Reach calm, in order of effect:

- **Roads in one strong colour each,** on a pale deck. Brown boards with a gold stripe looked fine from
  the gate and vanished from the air. Cream with a red or a teal stripe reads from 500 m.
- **Open sky over the crossing.** Four designed islands hung above it, so they moved aside. Thinning
  the small stuff helped less than moving those four.
- **Fewer moving bright things.** The wind ribbons shine half as strongly, so they no longer pull the
  eye away from the roads.
- **Clearer air:** about 40% less fog, so the far gate shows from the near one.
- **Check what flies.** After moving islands, compare each long flight path with them. The whale went
  through one of ours.
- **Leave the ride where the player looks,** about 27 m in from the gate, facing along the road.

What Nalati added:

- **If the room already has roads to the middle, widen those.** Change the road's own width and let the
  room lay the land, paint and plants round it. Make the paint fit too: a wide road is two cart tracks
  side by side, not one stretched track.
- **Lay the main roads into the land last,** or a side path tilts them where it joins.
- **Read the list after the travel rules.** `wshard check --variant travel` also lists what is *drawn* over
  a road. It never fails the check, but in Nalati tents and a fire stood on the road with nothing solid
  in them.
- **Look at your zone from its ring road.** Run `node tools/world/world.ts ring <pack> <out>` and put
  cameras at 275 m. The ring closes high edges with cliffs, so an open edge is fine and rocks that lean
  out past 250 m are hidden in them.
- **End land that reaches the border exactly at 250 m, as one sheet.** The ring then uses the same points
  and no slit opens from afar. Land that runs on past the line lies in the ring's verge and may flicker:
  Sky Reach's north gate island still does, over 15 m². Walls are different: put their
  top row on the land's own points on the line, and all rows below it 2 cm inside, as one joined surface.
  A top row 2 cm inside comes apart from the land when detail changes (Cratefall was open along 257 m).
  The lower rows stay off the line because a sheet that lies flat on it keeps all its points far away.
- **When the middle is full, go round it.** Mossgate's pond and cottages leave 8 m free, so its two roads
  meet in a wide ring outside the village wall and the village stays as it is. Let the ring's bank give
  way where a road leaves it, or each road starts with a bump.
- **Change the road's grade with its width.** The room lets walkers climb 37 degrees. Give the wide roads
  their own limit (18 here), hold them only at the gates and the ring, and let side paths start from the
  wide road's height.
- **One rule for what stands beside the road.** The room's prop placer asks `aside(x, z)`, so a signpost
  steps out to the wide road's edge with everything in it. Nobody moves things by hand.
- **Set the switch before the room's modules load** if they lay out roads as they load: set it in
  `zone.ts`, then `await import(...)` the room.
