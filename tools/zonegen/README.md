# zonegen: zones that differ in everything

Makes made-up zones for testing the engine with a big world. No two share a page, a shader
or a picture, so the engine can't save anything by finding copies.

```sh
node zonegen.ts --seed 7 --out ../../out/gen --preview     # one zone and its picture
node zonegen.ts --seed 1-9 --jobs 4 --out ../../out/gen --preview 640
node sheet.ts ../../out/gen 3                              # all pictures on one sheet
node check.ts ../../out/gen                                # proves that nothing is shared
```

Each zone is a `.wspack` for the cook, with a `.json` beside it: what it holds, what it was
expected to weigh, and how long it took. The same seed always gives the same bytes.
`--land`, `--size` and `--set water=2,grass=0` choose instead of the seed, for blocks of the
worst zones side by side. More than 81 zones need `--many`.

## A world of them

```sh
node honest.ts make --seeds 1-81 --out ../../out/honest    # makes, rings with roads, cooks
node honest.ts sum                                         # time and disk, and for 6,561
node honest.ts world --size 9 --heavy 2,2                  # the nine heaviest side by side
node fly.ts "http://127.0.0.1:8260/?world=honest-81" --out ../../out/honest/fly --heavy 2,2
```

`make` cooks one zone at a time on four threads and goes on where it stopped. `fly` runs
headless and writes down ten times a second how full everything in the page is. It takes the
place in `out/flight/running`, so only one browser at a time uses the card; if that isn't free
within a minute, it ends with code 75. `told.ts` prints what flights measured, side by side.

## Variants: a new zone in a second

Cooking takes minutes, and 6,561 zones need too many of them. `vary` makes a new zone from
a cooked one:

```sh
cd vary && cargo build --release      # a small program of its own, outside the workspace
vary make in.wshard var-00001-07.wshard --variant 7 --level 9
vary check *.wshard                   # nothing is shared? The same marks as check.ts
vary alike a.wshard b.wshard          # if something is: which part
vary count *.wshard                   # what each asks of the engine's tables
vary heavy in.wshard donor.wshard out.wshard   # topped up to the heaviest: see src/heavy.rs
node honest.ts world --size 27 --zones <folder>
```

- **Shape:** every point moves by nought or one grid step (4 mm) along each axis, drawn from
  where it is, so no crack can open and every promised error still holds. Points on the zone's
  border and on the line at 250 m stay, or the cook's proof can't see that line. Points and corners
  come in another order. To the eye the shape is the source's: a bend that one could see
  would break the errors, since long triangles can't follow it.
- **Plants:** every plant of a field stands elsewhere, on a map with other numbers.
- **Look:** other colours (points, materials, lamps, far record, ground picture), another
  sky and haze, other picture blocks, normals a little off.
- **Shaders:** three more steps round each one, drawn like the others, so that its
  structure differs too. That makes each a little dearer than its source's.
- **Files:** some 7% larger than the source, since their points are less regular.

What a variant can't stand for: its tree of detail is the source's (the same groups, pages
and links), so 81 variants of a zone load in the same pattern. Its land, layout and most of
its shaders' steps are the source's too. Not turned or mirrored: the page refuses turned
cells, and nothing in the engine depends on which way a zone faces. Solid
shapes move by a step of their own grid (8 mm), like the drawn ones.

## Worlds of 9 to 1,000 kinds

    node kinds.ts --kinds 9,32,100                               # into out/honest/kinds, 33 x 33 cells

For `flight kinds` (tools/flight): variants of five sources, and one world for each number. A cell
comes from the same source in every world. 1,000 kinds take about 17 GB.

## What a seed decides

- **Land:** plain, islands (in a sea or in the sky), canyon, forest, city, dunes,
  mountains, stacked floors, or cliffs with sea caves. The first nine seeds are nine
  different lands.
- **Size:** in every 81, 57 light, 20 middling and 4 heavy. They aim for 8, 26 and 56 MB
  once cooked.
- **Nine features at three levels each:** water, movers, spaces, overhang, high edges,
  grass, pictures, shaders and light. Any 81 seeds in a row, starting at 1, 82 and so on,
  have every pair of them.
- **Overhang** is something solid past the edge at 250 m, up to 280 m. The zone's own half of
  the road ends at 281.25 m, and the cook refuses a world where a zone goes past that.

Colours come from 12 palettes and 9 kinds of light, chosen by hand and moved a little.

## How the zones are kept apart

- **Shaders** are drawn as random trees of patterns, so their steps differ, not only their
  numbers. The check compares them with all numbers and names taken out.
- **Pictures** are painted for each zone.
- **Shapes** are made for each zone, and even their triangles come in another order.

`check.ts` also takes about one in 1,024 stretches of 48 bytes from the unpacked cooked
files, wherever they are, and looks for them in the other zones. A 16 KiB page has some 16
of them. Last, it compresses zones in pairs: if two had much in common, together they would
be smaller. The tests hand it copied zones, shaders, pictures and pages, which it must find.

## Limits

- **At most 64 shaders in a zone:** the format allows 8 groups of 8. The biggest sample
  zone had 80.
- **Roads run round the zones, not through them.** `tools/world` gives each zone its half of the
  ring; no gate is level enough to drive in. The ring's kit is the one thing that zones share.
- **The preview is not the engine:** it runs each shader's own steps, but has no waves,
  glow round bright things or reflections.
- **Size is an estimate:** a triangle counts 37 bytes, each copy of it 4, a texel 1.05,
  fitted to seven cooked zones.

## How it stands (22 December 2026, paused)

The honest run is step 5 of the plan: the real page over 81, 729 and 6,561 zones that share
nothing. So far only 16 kinds have flown.

| Kinds | On opening | In flight |
|---:|---|---|
| 16 | ready after 18 s, 130 shaders | none late, nothing left out, pages 48% |
| 32 | never ready, seen twice | couldn't fly |

That was with a page from the morning, before `gone` and solid shapes, at three flights:
200 and 500 m/s and a dive. At 500 m/s 303 groups came late, all round sharp turns on the spot.

**Limits the page meets**, which all come from loading every kind on opening. The first two
were seen, the others counted from the code and the files:

| What | Room | Full at about |
|---|---|---:|
| shaders kept, none can make way | 192 | 24 kinds |
| the page waits for shaders that never come | - | 24 kinds |
| draw lists | 256 | 34 kinds |
| the shader queue's table | 512 | 63 kinds |
| a list's number has 10 bits | 1,024 | 125 kinds |
| the loading worker keeps whole files | 4 GB | 220 kinds |
| maps of plants, in words | 12 Mi | 3 Nalatis |

**Open, in this order:**
1. Weigh the thinned-out shapes. Crowns of copied trees are leaves now, trunks, small rocks and
   lamps leave. No zone has been cooked with them yet. Before, light zones took 58 to 247% of a
   full grid's triangles (`cost --limits`); a grid of the usual mix should fit at 85%. Start with
   seeds 4, 7 and 2 (forest, mountains, islands), then 5 (city). Heavy ones may stay heavy.
2. Cook seeds 1 to 7 again, one variant of each, and `cook check` source and variant. They pass
   if there is no crack and the variant's gaps at 250 m are its source's. The last seven did,
   but for zone 4 past 4 m of error, where the source's figures weren't kept.
3. Make 81 variants, prove them with `vary check`, make the world, fly 16 kinds with a page built
   from main. 32 and more only once the first two limits are gone.
4. 729 zones take some 15 GB as variants, 6,561 some 130 GB: ask before making those.
5. Wild land doesn't meet its road ring at the same height (gaps up to 12 m): the generator's.
