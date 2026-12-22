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

## How it stands (2026-12-22)

Newest pack: `out/mossgate.travel.wspack`, sha256 `ed7929d958328f59`, built from 7a31d07. It passes
`wshard check --variant travel`. The full version hasn't been built or checked since the changes below.

| Whole grid of it, travel | Morning | Now | Goal |
| --- | --- | --- | --- |
| From 400 m, times too heavy | 4.38 | 1.27 | 1 |
| From the ground | 3.19 | fits | 1 |
| Worst distance, times the guide | 9.26 | 2.33 | 2 |

Cooked and measured on a pack that differs only in the Walking Hill's steps. It stores 913,944
triangles and places 4.3 million.

Open, most worth first:

1. **Look at it in the engine,** above all the Walking Hill's walk and the Great Oak's boughs. So far
   they were seen in the zone's own viewer and in a plain drawing.
2. **The next pack:** the painted ranges have soft edges now (`src/heavens.ts`), which isn't in the pack yet.
3. **Broad trees** are a third of the triangles from 400 m. The cook's extra step for broad crowns
   should help most. Land is the next heaviest, at 13%.
4. **The underground and its mill wheel** are written but not finished, and not in here. They
   took the zone from 1.27 to 1.32 from 400 m, before their things were told to leave nearer.
5. **Lantern grain** waits until the engine draws it, and pen lines are to be an engine feature.

The Walking Hill walks the room's own round in 90.7 s (`src/walking-hill.ts`). The zone sets his feet
itself: closer in on steep land, and off the wide roads where it can.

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
| `ground`, `stone`, `wood` | 1 | |
| `tree`, `plant`, `crown` | 1 | Outlined as whole clumps |
| `blade`, `flower` (the fields) | 0 | Too fine for a line |
| `glow` | 0 | Lit windows, lanterns, glass |
| `water` | x (1 - alpha) | Deep water hides lines under it |
| `vapour` (smoke, flames) | x (1 - alpha) | Nothing drawn over a flame |
| `sky` | None | No depth there |

"x (1 - alpha)" means a see-through surface multiplies the mark already there and writes no depth.
