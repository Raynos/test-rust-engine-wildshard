# Driftwood

> Written by: Claude. A clean room as an Engine 2 zone, built in Node from its own code.
> Source: `driftwood-clean-room` at `aaaeff5`, imported into `src/room/`. Its files: SOURCES.md.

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
| Triangles stored | 1.61 M | 1.76 M |
| Triangles placed | 5.99 M | 6.66 M |
| Copies | 45,511 | 50,295 |
| Shaders, and groups of them | 20 in 8 | 20 in 8 |
| Things that move | 1 | 11 |

- **The same shapes as the room.** `tools/prove.ts` builds both worlds with the same chance.
  All 1,983,069 triangles of land, buildings, shore and cliffs, and all 49,008 scattered copies,
  are the same in both, number for number.
- **Four spaces.** The air, the sea, the Trench and the Dry Deep each have their own light and fog.
  Every shape is cut at the still water (-1.25 m) and at the Deep's ceiling (-80 m).
- **Water sheets.** Only the sea from above is seen through. The other three are solid, because
  see-through things are drawn after everything else. They are marked `throwsShade(sheet, false)`.
- **The pirate ship** sails the room's own round, lifted by the room's own waves.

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
- Root lifts whose island moved are left out, and the ship has a shorter round by Turtle Rock.

## What differs from the room

- **The sea ends in a hard line** at the zone's edge in the full version's pictures from the air,
  with plain sky colour beyond. That is expected: neighbours stand there in the grid. In the travel
  version the beach closes the sea.
- Left out: people, beasts, enemies, quest things, small moored boats, bubbles and embers.
- Left out because they need zone code: the Maelstrom, storm fronts, waterspouts, rain.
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
