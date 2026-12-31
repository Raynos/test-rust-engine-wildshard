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

All 5,817 are in `assets/things.bin`, `things.jpg` and `things.json`, 32 MB, since 30 December 2026. `tools/import-things.ts` and
`tools/pack-things.ts` made them from the room.

## The finished light

`assets/light*.br` and `assets/light*.png`, 19 MB, are in this repository since 30 December 2026. `assets/light.json` holds their SHA-256.
They come from `tools/light.ts`, which needs the full list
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

## The cook of the file online

The file of release 60.4 (29 December 2026) was cooked with these words. Its cook came to main a day later. There `posts` was
always on, here it's a word. A part of the city, 60 m round, comes out the same with both, but for the file's head.

```sh
cook city.wspack one.wshard far-grid=8 lists=0.75,0.15 single posts          # 20 to 34 minutes; the pack has its ring
cargo run --release -p cook --example ways -- one.wshard two.wshard cloth=double
cook renew two.wshard three.wshard city.wspack --places
cook relink three.wshard four.wshard
cargo run --release -p cook --example solid -- city.wspack city.solid
cargo run --release -p cook --example swapsolid -- four.wshard city.solid nine-dragon-v2.wshard
cook floor city.wspack nine-dragon-v2.wshard nine-dragon-v2.floor
```

`cook far city.wspack` says in advance whether the last shape has room. The pack was built with `NINE_BOTH=1`, which gives far
houses a plainer form too. Then `node tools/far.ts <pack> city.wspack` keeps only the far shapes that are online, so that the
file fits: 44 of 106 houses have none, 52 the plainer form. `assets/far-kept.json` names them.

## The version before this one

Until 26 December 2026 this folder rebuilt V2 piece for piece. Its last state is kept
apart from this repository. A quarter of the city weighed 63.7 MB, and had three times the clusters that a zone may have.
