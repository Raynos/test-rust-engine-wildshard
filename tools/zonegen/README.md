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

## What a seed decides

- **Land:** plain, islands (in a sea or in the sky), canyon, forest, city, dunes,
  mountains, stacked floors, or cliffs with sea caves. The first nine seeds are nine
  different lands.
- **Size:** in every 81, 57 light, 20 middling and 4 heavy. They aim for 8, 26 and 56 MB
  once cooked.
- **Nine features at three levels each:** water, movers, spaces, overhang, high edges,
  grass, pictures, shaders and light. Any 81 seeds in a row, starting at 1, 82 and so on,
  have every pair of them.
- **Overhang** is something solid past the edge at 250 m, up to 308 m. The neighbour starts
  at 312.5 m.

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
- **No roads between zones.** Paths and bridges stay inside a zone.
- **The preview is not the engine:** it runs each shader's own steps, but has no waves,
  glow round bright things or reflections.
- **Size is an estimate:** a triangle counts 37 bytes, each copy of it 4, a texel 1.05,
  fitted to seven cooked zones.
