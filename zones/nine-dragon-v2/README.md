# Nine Dragon City

A walled city in a gorge, 500 m high, at dusk: V2 of the room
[nine-dragon-clean-room](https://raynos.github.io/nine-dragon-clean-room/), rebuilt in spirit for this world.
Why, how and in which order: [docs/nine-dragon.md](../../docs/nine-dragon.md).

**Now:** V2's own city, every piece at its place, in lighter forms. The Night Market quarter comes first.

## Where to change what

| File                  | What it is                                          |
|-----------------------|-----------------------------------------------------|
| `src/room/`           | V2's own code, bundled by `tools/import-room.ts`    |
| `src/convert.ts`      | The districts: copies, and blocks of what is left   |
| `src/fronts.ts`       | House fronts within 20 m: copies of V2's near kit   |
| `src/flats.ts`        | House fronts up to 110 m: V2's own flat form        |
| `src/plain.ts`        | The plain city, and what stands in for a district   |
| `src/solids.ts`       | What people stand on and walk against               |
| `shaders/`            | V2's surfaces and dusk                              |
| `heroes/ren-tao.ts`   | Whom one is here: V2's own main person              |
| `study/`              | Far forms of the city, to be measured by themselves |

`NINE_NEAR="60 -9.7 250 124"` builds only the fronts and districts within 60 m of that place (V2's coordinates).

## The map

After each new `map.txt` run `node tools/street-map.ts`. It keeps only the standing places at the height of the start and
the four gates. Without it a click on the map sets people down by the river, 187 m below, in every second square.

## The full list of things

The commits hold the things of the Night Market quarter only: 517 of 5,817. The full list is 32 MB and is kept apart from
this repository; whoever builds the whole city lays its three files over those in `assets/`. The build refuses the
whole city without them. Their SHA-256:

| File          | Begins with                        |
|---------------|------------------------------------|
| `things.bin`  | `f1c95ddc0541a9ee72ed273daff5934b` |
| `things.jpg`  | `4bba837809e04d76a7883ecef2bf31ad` |
| `things.json` | `b0ad9edec02d22fedb140d2d6c694c12` |

## The finished light

`assets/light*.br` and `assets/light*.png`, 19 MB, are kept apart from this repository too. `assets/light.json` is in it
and holds their SHA-256. The city can't be packed without them. They come from `tools/light.ts`, which needs the full list
of things, 2 GB of disk for its sums, and 37 minutes on an M5 Max. In this folder, with `<sums>` an empty folder:

```sh
export THINGS=<folder of the full list>/things.json
SHARE=raw node --max-old-space-size=60000 tools/light.ts <sums>   # lamps and sky
SHARE=0/4 node --max-old-space-size=14000 tools/light.ts <sums>   # the sun: also 1/4, 2/4 and 3/4, all four side by side
node --max-old-space-size=60000 tools/light.ts <sums>             # everything put together, into assets/
```

- **Only a strength in `shaders/common.ts` changed:** the last line alone, with the sums of the last time.
- **A lamp added or moved:** an empty folder with nothing but `light-1-sun.bin` of the last time in it, then the last line.
  The sun doesn't hang on lamps, so this takes 8 minutes.
- **A house or a thing added or moved:** everything anew. The tool refuses sums that were made with another number of lamps,
  but it can't see that a house has moved.

## The version before this one

Until 26 December 2026 this folder rebuilt V2 piece for piece. Its last state is kept
apart from this repository. A quarter of the city weighed 63.7 MB, and had three times the clusters that a zone may have.
