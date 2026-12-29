# Laying out a world

> Written by: Claude. Makes the `layout.json` that `cook world` reads, and gives each zone
> its roads.

## 0. Take in a zone from outside

```bash
node tools/world/take-in.ts mill-hand-in.tgz --check   # says what is wrong, and writes nothing
node tools/world/take-in.ts mill-hand-in.tgz
```

It checks the parcel as its author's tool did, cooks the pack anew, and lays each file where the steps below and
a release look for it: the pack, the cooked zone and the small files in `out/`, pictures and thanks in
`zones/<slug>/`, and a line for its hero and its own mounts at the end of `world.head`. Nothing out of the
parcel is run. Read its `credits.txt` and look at the zone before it goes out.

That is the way into a release. To see the zone in the world at once, on a test page on this computer, one line does
it all: `tools/taking/zone-online.ts`. It asks the same judge (`tools/taking/judge.ts`), cooks the pack with a limit on
what a stranger's pack may ask of this computer, puts the zone into a copy of the world, lays the page out and brings it
to a server on 127.0.0.1. The world that it begins with stays as it is, and the list before is one line away:

```bash
ZONE_KEY=<16 signs or more> node tools/taking/shelf.ts <folder> --port 8300        # the test server, in a shell of its own
ZONE_KEY=<the same> node tools/taking/zone-online.ts mill-hand-in.tgz --world <data folder> --page <built page> \
  --out <new folder> --at 1,1 --to http://127.0.0.1:8300                           # says what would change
```

The same line with `--go` puts it there. No other address than this computer's is taken.

## 1. Give a zone its roads

```bash
node tools/world/world.ts ring out/glowfen.wspack out/v2/roads/glowfen.wspack \
  --look out/v2/glowfen.wshard
```

The result is the zone and its own half of the roads round it, as one ordinary pack: half of
four strips, a quarter of four roundabouts, and cliffs where the land is too high or missing.
Cook it like any other.

- **Why halves work:** `zones/roads/bend.ts` bends a verge, a corner and a cliff by the edge of
  one square alone, and the middle of every road is level at 0. So any two halves meet, and
  nine kinds need nine sets, not one for every pair of neighbours. The world file needs no roads.
- A zone whose land has a material named `land-and-verges` gets it on its verges and cliffs too, such as Glowfen, whose mist
  would otherwise end at a sharp line. The material has to use the points' colours.
  Named `land-and-banks` it goes on the verges only, and the cliffs stay stone, as in Signal Dunes, whose sand is laid on from above.
- `--shore -1.6` for a zone that ends in water: no verge goes lower than that, so the road's bank ends as a beach just under the
  still water, and a cliff goes on down from there.
- `--hollow 12` for a zone of islands, whose own bridges hang out over the strip (Sky Reach): the verge lies that many metres
  deeper under them, the bridges end in the far bank, and the road itself stays where it is. Nothing of the ring stands in the
  zone's square. Because those bridges are barred, a tongue of the gate's own land leads in beside each (`src/tongue.ts`), from
  the road into the land's edge; where that ends before the border, the tongue ends at the border and one jumps. Stairs lead out
  of the passage under the road. Close behind the road the bank breaks off (`src/drop.ts`): a wall without ledges falls 240 m to
  the zone's clouds, and only a spur of the bank stays at each gate. Its brink goes in and out and has crags on it. If the land's own shader has a function called `veil`, the ring tells it in the second value of its first list how much cloud lies over the rock there. Each side wears the grass and rock of the island at its gate, and `--look`
  changes nothing. The wall has to be whole: without it one looks from the islands under the neighbour's land.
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
  Where two cliffs meet at a corner they share one upright, 2 cm outside both lines, so no slit stays open there.
- **A tall side as a mountain's flank** (`src/flank.ts`): a zone that says `zone.cliffs({ rock, flank: true })` gets no smooth sheet and
  no stones there. The sheet itself stands out over the bank by up to 13 m: buttresses and gullies, beds that step back, blocks, teeth on
  the brink. Its rim stays point for point, its foot goes on under the bank, and two sides that share a corner fan out to one nose. All of it
  hangs on the place alone. The points' colours tell the rock how open to the sky each place is, so its material has to read them that way, or
  it says `pillars`, and the ring makes the numbers its rock wants out of place and openness (Driftwood's basalt).
- **The check:** `ring` looks for holes under the land's edge, seen from the road, and for parts of the
  ring within 20 cm of a zone surface that faces the same way (`src/faults.ts`). If it finds any, it
  lists them and leaves the pack as `<out>.faulty`. `--anyway` lists them and goes on,
  but not past an open border: a place between verge and land that one sees through, from the road where
  the land stands higher or from the land where it lies lower, longer than 0.5 m and higher than 5 cm.
- A zone with roads fills its cell exactly, 281.25 m each way. The cook refuses neighbours that
  overlap at all.

**Look first at what stands in the way.** `node tools/world/world.ts over <zone.wspack>` lists what a
zone puts past its own 250 m. Tarmac starts 23 m further out, except at the gates, so low rocks
and bushes on the verge are fine, and so are boughs from 5 m up. Trunks on the tarmac aren't.
Nothing may reach past 281.25 m: the cook refuses it.

### A new ring, step by step

1. **Build** the zone's pack. Its hash is what counts: `shasum -a 256 out/<zone>.wspack`.
2. **Ring it** with the command above, and read what it prints. "Stale" is a warning about commits, and
   harmless if the builder just made the pack. Each line with "within 20 cm" is a place that may flicker.
3. **Cook it and run the height test.** It looks at both lines, 250 m and 281.25 m, at every step of detail.
   A test in the pack alone isn't enough: most gaps open only once shapes are simplified.
4. **For each line the test refuses,** look there:

```bash
node tools/world/look.ts line  <ringed pack> west 170 182    # every point on the line, by shape
node tools/world/look.ts edge  <zone's pack> west 170 182    # the land's own points
node tools/world/look.ts sides <zone's pack> west 170 182    # verge, cliff and the zone's walls
```

| What you see | Whose it is |
| --- | --- |
| Two shapes meet, but one lacks a point or differs in the last digit | The later shape's |
| `cliff` stands more than 0.02 m in, and its top isn't on the line | The ring's, `src/ring.ts` |
| `NOT JOINED` in the land's edge, or no edge at all | The zone's: its land has a slit |
| Only a wall of the zone's own there | The zone's |
| All points equal, open only at far steps | The cook's |

5. **After a change to `src/`,** ring the finished zones again and compare the hashes. If one that is
   proven comes out different, it has to be cooked and proven again.

## 2. Lay out the world

**The big world, by a plan.** `plan.json` says which zone stands alone in the middle, how often each of the others comes, who stands round
the middle, and which heavy zone keeps its distance. Its world comes out in under a second, the same to the byte each time:

```bash
node tools/world/world.ts deal world.json            # tools/world/plan.json, or --plan FILE
node tools/world/world.ts deal world.json --check    # what a finished world breaks of the plan
```

Nobody stands beside a copy of itself, corners included, no 3 x 3 block comes twice, and each zone has its share to the cell.
`apart` keeps two of a heavy zone so many cells from each other and from the middle; `company` limits how many kinds stand round it.

**Small worlds, by hand:**

```bash
node tools/world/world.ts layout out/v2/roads/world-5.json --size 5 \
  --kinds village,glowfen --packs out/v2/roads --ending ""
target-cook/release/cook world out/v2/roads/world-5.json out/v2/roads/world-5.wsworld
```

| Option | Meaning | Normally |
| --- | --- | --- |
| `--size` | Cells each way, odd | 81 |
| `--seed` | Another number, another world | 81 |
| `--kinds` | Zones to shuffle | All in `--packs` |
| `--middle` | The zone in the middle | `village` |
| `--packs`, `--ending` | Where to look at the gates | `out`, none |
| `--shards` | Ending of the cooked files | `.wshard` |
| `--own a=24,b=20` | How many shaders of its own a zone has | None |
| `--turn` | Turn zones by quarter turns | Off |
| `--no-trailer` | Don't put the trailer's eight round the middle | |

- **No zone touches its own kind,** corners included. That needs four kinds or more.
- **Zones with many shaders of their own don't meet at a corner,** if `--own` says how many each
  has. Four zones share 74 there, and `cook world` refuses a world where they ask for more. `cook
  check` counts them. Up to 18 a zone stands beside any other.
- **No 3 x 3 block comes twice.** With four kinds only rows or columns of two work, so blocks
  must repeat. The tool prints how many times each rule is broken, and why.
- **Turns are off** because the page can't draw a turned zone yet. With `--turn`, only zones that
  a road can enter on all four sides are turned, and never the trailer's nine.
- The same options give the same file, byte for byte.

## Rooms

`rooms.json` holds, for each zone, its clean room's commit and a sum over the room's files in the zone, and a
test compares them. A merge can put a zone back to an older state without a conflict; this makes it red. The
same test fails if a zone gets a travel version or roads of its own again. After taking a zone from a newer
room: `node tools/world/src/rooms.ts --write <zone>`.

**A zone that stands in no cell** has a `not-in-the-world.txt` in its folder (Glowfen since 53.1). Its source, its tests and its
finished file stay, but the page and the Mac app get no picture, music or thanks of it. Its cells went to the other zones with
`without.py`, which moves nothing else and keeps the rules above. Leave `<zone>.*` out of the data folder, and make `world.*` anew.

`old-zones.json` names zones that go out for one release in the state of an earlier one, with their finished file of
then, while the source here is newer. Most often it is `{}`. `src/old.ts` says what the words mean and who reads them.

- **On:** `{ "<zone>": { "until": "<release>", "from": "<commit with its old files>", "file": "<shasum -a 256 of its old .wshard>" } }`, and that file into the data folder.
- **Off:** `{}` again. The tests and the upload refuse any other file of that zone until then.

## Tests

`node --test 'tools/world/test/*.test.ts'`. The tool needs no packages of its own.
