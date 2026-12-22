# Driftwood

> Written by: Claude. A clean room as an Engine 2 zone, built in Node from its own code.
> Source: `driftwood-clean-room` at `aaaeff5`, imported into `src/room/`. Its files: SOURCES.md.
> The Deep's newer places are from `e07dcadb`: `src/room/render/deep/`.

Islands on a bright sea, and under the sea, held up by nothing, a second world: the Dry Deep.
It is always mid-morning on a clear day, with the tide at its middle.

```bash
node packages/sdk/src/cli.ts build zones/driftwood --no-cook    # from the repo's root
node packages/sdk/src/cli.ts check zones/driftwood --no-cook    # --variant travel for the other
cd zones/driftwood
node tools/shoot-zone.ts driftwood pictures/full                # or driftwood.travel
node tools/groups.ts                                            # how its shaders group
node --experimental-transform-types tools/prove.ts <the room>   # the same shapes?
```

## What it holds

Counted by the build itself.

| | Full | Travel |
| --- | ---: | ---: |
| Triangles stored | 1.77 M | 1.89 M |
| Triangles placed | 6.03 M | 6.60 M |
| Copies | 45,075 | 49,259 |
| Shaders, and groups of them | 21 in 8 | 21 in 8 |
| Things that move | 1 | 11 |

- **The same shapes as the room.** `tools/prove.ts` builds both worlds with the same chance.
  Against `aaaeff5` all of its land, roots, shore and cliffs and 1,141,077 of 1,141,989 triangles
  of its buildings are the same, number for number. The Deep's newer places add 142,936 triangles
  and replace 912, and 8,188 of 49,008 scattered copies stand elsewhere to keep clear of them.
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

`pictures/beside/` has the room on the left and the zone on the right.

## The travel version

- **Two boardwalks** on sandbars, red north to south and teal east to west, 13.6 m wide. They meet
  on a compass deck inside the Crown Stones, and are dry all the way.
- **Four bridges** let boats from one quarter of the sea to the next. The build stops if the
  sailboat's masthead has less than 1 m to spare under one on the room's highest wave
  (`headroom` in `src/causeway.ts`). It has 1.02 m now.
- **A sailboat and a manta** wait at each gate and in the middle. Shortest way by water from gate
  to gate, measured on the land's heights: 537 to 560 m for the boat, 553 m for the manta.
- **Islands step aside whole**, by the room's own `MOVES` table (`ASIDE` in `src/travel.ts`).
- **The edge** is a beach that rises to the road on all four sides. Below it `src/edge.ts` closes
  the zone with rock, outside and inside the Deep.
- The air is clearer: 40% less fog, over and under water.
- Emberpeak stands in the north-west, since the Maelstrom needs the north-east. The pirate ship
  sails round the Maelstrom's rim with the current.
- Two dry tongues of sand lead from the boardwalks to Driftwood Isle and to Port Barnacle (`SPITS`
  in `src/travel.ts`). Only Wrecker's Teeth and Gullwing Shoals need a boat.
- Root lifts whose island moved are left out.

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
- **All loose stones of the peak.** Land hidden inside a stone is moved out to 40 cm below the
  stone's face and takes its colour (`src/under-rocks.ts`), so the mountain keeps its outline.
  The other islands keep their large stones: without them the grey twin rocks turned into cones.
- **The boardwalk's planks,** over a plain deck in the same colours that stays.
- **Props made only of small pieces,** such as lantern posts and fish racks, leave whole.
- **The molten seam and the hot air** are see-through. A plain strip in the seam's far colour lies
  12 cm behind it and stays (`seamBed` in `src/convert.ts`). The hot air thins out from 300 m.
- **Palms** stay longer: they thin out from 1.5 km and are gone by 4 km.
- **Wide floors of the hidden places** come in tiles of 125 m that overlap by 1.5 m, since a model
  must fit one group at its last step.

At the zone's edge: the rock walls stand 2 cm inside the line, and jetties end 1.6 m before it.

## What differs from the room

- **The sea ends in a hard line** at the zone's edge in the full version's pictures from the air,
  with plain sky colour beyond. That is expected: neighbours stand there in the grid. In the travel
  version the beach closes the sea.
- Left out of the Deep's newer parts: what the story switches (the ring round the Throne, the great
  lanterns that lift the sky, the crown), the rainbow and the small lights under the ceiling, and
  the ramps out of the Throne's bowl. The room has them since `e07dcadb`.
- Left out: people, beasts, enemies, quest things, small moored boats, bubbles and embers.
- Left out because they need zone code: storm fronts, waterspouts, rain.
- The net of light doesn't fall on built things in the Deep, only on its floor. It would need a
  ninth group of shaders, and the cook takes eight.
- The Deep's ceiling lacks the room's finest white threads.
- Far swell streaks and trains of foam are smaller and fainter than in the room.
- Cables of the zip lines don't fade when they get thinner than a pixel.
- In 3,996 places a built thing's corner under water wears no tile, because the shader there has
  no room for that picture (deep stone and mushroom cap).
- Copies near the edge reach up to 3.3 m past the square.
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
