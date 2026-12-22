# Laying out a world

> Written by: Claude. Makes the `layout.json` that `cook world` reads, and gives each zone
> its roads.

## 1. Give a zone its roads

```bash
node tools/world/world.ts ring out/glowfen.travel.wspack out/v2/roads/glowfen.wspack \
  --look out/v2/glowfen.travel.wshard
```

The result is the zone and its own half of the roads round it, as one ordinary pack: half of
four strips, a quarter of four roundabouts, and cliffs where the land is too high or missing.
Cook it like any other. Use the travel version, which has four gates.

- **Why halves work:** `zones/roads/bend.ts` bends a verge, a corner and a cliff by the edge of
  one square alone, and the middle of every road is level at 0. So any two halves meet, and
  nine kinds need nine sets, not one for every pair of neighbours. The world file needs no roads.
- `<out.wspack>.from.json` beside the result names the source pack and its sha256, the same number
  that `wshard check` prints the start of. If they differ, ring the zone again.
- `--look` takes the colour of the verges from an earlier cook of the zone, with
  `target-stream/release/audit --sides`: the zone's own level ground within 20 m of each side. It prints
  the colours. Where a zone lights itself, they are worked back from the light its ground gives off.
  Without `--look` the verges are plain green.
- It warns with `!!!` when the pack is older than the last commit to the zone's folder or to
  `packages/sdk/src`.
- The road pieces come from `out/road-{strip,round,cliff}.wspack`. Build those first.
- The land's edge is the floor nearest to road level. Rocks that float over the border, and the
  other floors of a zone with many, don't count.
- **No slit at the border:** where the land ends exactly on the 250 m line and no more than 0.6 m from
  the verge, the verge takes over the land's own points, and the land gets the verge's (`src/rim.ts`).
  Points in one place move together in the cook, so nothing opens there at any distance. A cliff ends
  in the land's points in the same way. **So end a zone's ground exactly on 250 m, in one sheet.**
- Elsewhere the two only touch. A lip (`src/bank.ts`) closes that near by, though from kilometres away
  a slit can show: a low wall between the two, and a sheet that runs 1 m in and at
  least 0.1 m down under the land. At the gates nothing stands up out of the ground.
- **Cliffs:** one stands wherever the verge can't climb to the land's edge. Where the zone has a closed
  wall of its own there, the ring builds none; where that wall is only partly closed, the cliff stands
  0.4 m behind it. This goes by stretches of 2.5 m.
- **The check:** `ring` looks for holes under the land's edge, seen from the road, and for parts of the
  ring within 20 cm of a zone surface that faces the same way (`src/faults.ts`). If it finds any, it
  lists them and leaves the pack as `<out>.faulty`. `--anyway` lists them and goes on.
- A zone with roads fills its cell exactly, 281.25 m each way. The cook refuses neighbours that
  overlap at all.

**Look first at what stands in the way.** `node tools/world/world.ts over <zone.wspack>` lists what a
zone puts past its own 250 m. Tarmac starts 23 m further out, except at the gates, so low rocks
and bushes on the verge are fine, and so are boughs from 5 m up. Trunks on the tarmac aren't.
Nothing may reach past 281.25 m: the cook refuses it.

## 2. Lay out the world

```bash
node tools/world/world.ts layout out/v2/roads/world-5.json --size 5 \
  --kinds village,glowfen --packs out/v2/roads --ending ""
target-cook/release/cook world out/v2/roads/world-5.json out/v2/roads/world-5.wsworld
```

| Option | Meaning | Normally |
| --- | --- | --- |
| `--size` | Cells each way, odd | 81 |
| `--seed` | Another number, another world | 81 |
| `--kinds` | Zones to shuffle | The first demo's nine |
| `--middle` | The zone in the middle | `village` |
| `--packs`, `--ending` | Where to look at the gates | `out`, `.travel` |
| `--shards` | Ending of the cooked files | `.wshard` |
| `--turn` | Turn zones by quarter turns | Off |
| `--no-trailer` | Don't put the trailer's eight round the middle | |

- **No zone touches its own kind,** corners included. That needs four kinds or more.
- **No 3 x 3 block comes twice.** With four kinds only rows or columns of two work, so blocks
  must repeat. The tool prints how many times each rule is broken, and why.
- **Turns are off** because the page can't draw a turned zone yet. With `--turn`, only zones that
  a road can enter on all four sides are turned, and never the trailer's nine.
- The same options give the same file, byte for byte.

## Tests

`node --test 'tools/world/test/*.test.ts'`. The tool needs no packages of its own.
