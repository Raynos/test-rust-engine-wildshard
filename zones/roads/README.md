# The roads between squares

> Written by: Claude. Pieces the world file can put round any cell, and how the cook fits them
> to the land. Measures come from the trailer (`shard-showcase@65485a9eae81`).

Squares are 500 m wide and 562.5 m apart, so 62.5 m lies between two of them. Y 0 is the road.

| Piece | Where it goes | Holds |
| --- | --- | --- |
| `strip` | Middle of each side | 500 m of road, verges, turn-ins, 20 lamps |
| `round` | Each corner | Roundabout, four corners of verge, 4 lamps |
| `cliff` | A border too steep for a verge | A rock face, 1 m tall as drawn |

Build one with `node packages/sdk/src/cli.ts build zones/roads/strip` from the repo root. Tests:
`pnpm --filter @engine2/zone-roads test`.

## Placing

- With cell (i, j) centred at (562.5 i, 562.5 j) in x and z, the strip on its east side is at
  (+281.25, 0) from it, and the strip on its south side is at (0, +281.25) and turned -90
  degrees about y. The roundabout is at (+281.25, +281.25).
- A strip runs along its own z. Its low side is at negative x. Turned -90 degrees, its low side
  is the north square, and its z runs from east to west, so read that square's edge backwards.
- A cliff stands on the high side, x = 31.25. For the low side turn it 180 degrees and read the
  edge backwards again.

## Bending

`bend.ts` holds these rules as plain functions. `test/bend.test.ts` says what must hold.

1. **Read the edge.** For each side of a square, take the height of the solid ground every
   2.5 m, on the border itself, or 1.5 m in where the land ends short of it. Each sample is the middle one of five, 0.8 m apart, so a
   post doesn't count. No ground counts as -60 m.
2. **Work out the verge.** It is the edge, held to 12 m up or down, at the gate as well: the turn-in climbs or falls
   to the land. Over the last 40 m it goes over to the corner's height. Where a zone ends in water, `ashore` holds it
   just under the still water, as a beach, and a cliff goes on down to the bed.
3. **A corner's height** is the mean of the two edges of its own square that end there, each
   held to 12 m. The strip and the roundabout both use it, so their seam closes.
4. **Move the points.** `slope(u)` is 0 up to 10 m from the road's middle and 1 at the border,
   as a smoothstep.
   - Strip: `y += verge(s) * slope(x)`.
   - Roundabout: `y += corner * slope(x) * slope(z)`, for each corner.
   - Cliff: `y = verge(s) + y * (edge(s) - verge(s))`.
5. **Copies** such as lamps stay whole: move their origin by the same rule. All of them stand
   on level ground. The kerbs are closed blocks about 10 m long that bend with the verge; the
   shader draws the stones.
6. **Add a cliff** where the verge misses the land by more than 0.4 m anywhere along a side.
7. **After bending,** work out the normals again, and bend the solid shapes too.

Each verge and cliff is a single copy with a tint. Write the colour of that square's edge there:
the shader goes from gravel to it between 8 and 20 m from the road's middle.

## The demo

`demo` puts the kit round the village with made-up neighbours: rolling land, a 60 m cliff, a drop
and high ground. It isn't part of the world. After building it with `--no-cook`,
`node zones/roads/tools/compare.ts <folder>` draws it, once from the film's own camera.
