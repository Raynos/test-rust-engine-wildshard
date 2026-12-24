# Mossgate

> Written by: Claude. A clean room as an Engine 2 zone, built in Node from its own code.
> Source: `mossgate-clean-room` at `0fe22728`, imported into `src/room/`.

```bash
node_modules/.bin/wshard build . --no-cook                    # the full version
node_modules/.bin/wshard build . --no-cook --variant travel   # wide roads and boars
node_modules/.bin/wshard check .                              # add --variant travel for the other one
```

Heights: the room runs from 0 to 500 m with its gates at 250. The zone takes 250 off, so the
gates are at 0. The time is always half past eight on a clear morning.

## How it stands (2026-12-24)

For release 37 the travel version of commit 4e6d722 is cooked: its pack with roads has sha256 `2cb71e7d94efcb1a`, and
the cooked file `4c9850ef01705ca3` (cook 166ec32). Before that it was 2077b8e (`e6afaebe3d3eb6ca`). New since then: an
earth dam where the wide east road cut the millpond's bank away, no water outside a pool's own bank or over the open
shaft, and the brook's edges on the land below the weir. The full version hasn't been built or checked for some time.

In a full grid it takes 75% of the triangles and 63% of the clusters a zone may have from 400 m up, and
89% and 92% from the ground at full detail. From 430 m on one closed skin stands for each broad crown (`crownSkin` in
`src/small.ts`). No crack, and no gap at the border.

Open, most worth first:

1. **The mountains end at the border like a board,** up to 170 m high in the north and 162 m in the west. They are
   to fall away as faces of rock, as Nalati's do.
2. **Look at it in the engine,** above all the Walking Hill's walk and the Great Oak's boughs.
3. **The crowns' far skins** haven't been looked at in the engine yet.
4. **The underground** is in and was compared with the room in eight places. The pool at the mill is paler than the
   room's, and the big mushrooms' stems have a sandy grain where the room's is streaked.
5. **Lantern grain** waits until the engine draws it, and pen lines are to be an engine feature.

The Walking Hill walks the room's own round in 90.7 s (`src/walking-hill.ts`). The zone sets his feet
itself: closer in on steep land, and off the wide roads where it can.

## Under the hills

Ways in, in the zone's own metres (x, y, z), all open:

- **The Long Stair**: from the well-house in the village, x 18.5, z -4, down to the Cold Hearth at x 100, y -174, z 32.
- **The barrow's mouth**: x -182, z 174, down stone steps to the King's Hall at x -140, y 8, z 120.
- **Three shafts** to fall or fly down: x -170, z -28 into the Root Halls; x 146, z 186 into the Drowned Steps; and
  x -36.5, z 5.5, in the village, into the Lantern Market.
- **The root lift** goes up and down that last shaft by itself, 10 s each way with 7 s at each end
  (`src/ways.ts`). An engine that can't carry a walker on a mover yet lets you fall past it instead.

Tunnels join the Root Halls, the market, the Glowworm Caves and the Drowned Steps with each other. All of
it can be walked both ways, but the shafts only downwards. Two pitches of 53 degrees, which the room's hero
climbs and the engine's walker can't, have a few steps that the room doesn't have: at the foot of the Long Stair
and at the Updraft Hall.

- **Light:** no fire down there goes out here, so the light is worked out while the zone is built and
  stored in the points' colours (`src/caves.ts`). A colour's alpha says how much of it is cave light and
  not the sun of an opening.
- **Copies:** mushrooms, toadstools, crystals, dripstones and roots are a few shapes of each kind, placed
  thousands of times (`PropSet.like` in `src/room/art/kit.ts`). Each is dimmed to the light of its place.
- **Distance:** everything in the caves is gone by 140 to 300 m, except the rock under an opening.
  Whatever leaves goes through `leave()`, which puts its origin into its middle: the engine measures to the
  origin, and the room's lies 250 m under the land.
- **Not there:** fires that go in and out, the glowworms wheeling round the flame, the water's glints.

## The pen lines

The room draws a dark line round things. The zone doesn't: it's to be an engine feature that a
zone switches on. This is how the room does it, from `src/room/render/look.ts` (`lookFinalFrag`,
the `LOOK_CEL` branches). Nothing here has been timed.

It works on the finished picture, after exposure, curve, colour and contrast, and before the dark
frame. It reads **depth only**, no normals, at the pixel and at four neighbours: left, right, up
and down.

**Terms.** `w` is near distance over distance, so it runs straight across any flat surface. `wc`
is the pixel's own, `wl wr wd wu` its neighbours'. `z` is distance along the view, in metres.
`ps` is picture pixels per CSS pixel, and `angle` how much one picture pixel sees, in radians.

| Step | Formula |
| --- | --- |
| Reach, pixels | `r = ps * mix(.82, 1.75, clamp(7 / z, 0, 1))` |
| Bend across | `lx = (wl + wr - 2 wc) / wc`, and `ly` from `wd wu` |
| Outline | `sil = smoothstep(.022, .05, max(-lx, -ly))` |
| Run | `pr = angle * r * wc` |
| Turn, radians | `abs(atan((wc-wl)/pr) - atan((wr-wc)/pr))` |
| No jump | `cont = 1 - smoothstep(.03, .06, max(abs(lx), abs(ly)))` |
| Fold | `smoothstep(.6, .95, turn) * cont * far * all` |
| Line | `max(sil, fold * .44) * fade * mark * dim` |
| Ink | `min(vec3(.085, .045, .062) + col * .12, col * .42)` |
| Result | `mix(col, ink, line * .92)` |

- **Turn** is the larger of the two directions.
- **`far`** ends folds with distance: `1 - smoothstep(110, 340, z)`.
- **`all`** wants every neighbour to take a line: `smoothstep(.5, .9, least mark of the four)`.
- **`fade`** thins every line with distance: `mix(.94, .12, smoothstep(31, 180, z))`.
- **`dim`** keeps lines off very bright pixels: `1 - smoothstep(3, 6, brightest channel)`, taken
  before exposure.
- So an outline covers at most 86% of the picture's colour near the eye and 11% from 180 m, and
  a fold 38% near the eye.

**The mark** is one number per pixel, 1 where a line may be drawn and 0 where it may not. The room
keeps it in the picture's alpha. Outlines ask the pixel itself; folds ask the four neighbours too.
Without that, the turf beside every blade of grass reads as a fold, and a meadow turns to grey
stipple.

| Our shader | Mark | Why |
| --- | --- | --- |
| `ground`, `stone`, `wood`, `rock` | 1 | |
| `tree`, `plant`, `crown` | 1 | Outlined as whole clumps |
| `blade`, `flower` (the fields) | 0 | Too fine for a line |
| `glow` | 0 | Lit windows, lanterns, glass |
| `water`, `pool` | x (1 - alpha) | Deep water hides lines under it |
| `vapour` (smoke, flames) | x (1 - alpha) | Nothing drawn over a flame |
| `sky` | None | No depth there |

"x (1 - alpha)" means a see-through surface multiplies the mark already there and writes no depth.
