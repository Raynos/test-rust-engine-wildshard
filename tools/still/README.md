# still: what a standing picture costs, old against new

This is how the wood of Pine Hollow and all ten zones were priced on 25 and 26 December
2026. macOS on Apple silicon, Google Chrome, Node 24.18 or later, Xcode's `clang`.
Everything runs headless and without sound.

A side is `page:data`: the folder of a built page and the folder with its zone files.
The pages are served as fast as the disk (`tools/pages/plain.ts`). `JSON_OUT=<folder>`
writes the good loads of each place there, for `tools/pages/worse.ts`.

## Ten lines, or no number

Whoever measures FPS, ms, MB or detail begins and ends with `rules.ts`. If one of its
ten lines isn't met, the tool prints which one, and no number (exit 4):

1. The page is as a player has it; every script and switch of ours in it is named.
2. Memory is never listed while anything moves, loads or jumps.
3. The drawn size stood still for 7 s before the first number.
   A visit that measures only memory may leave it unread (`unread`). It then
   names the drawn size of the visit beside it, and what a step is worth in MB.
4. The right build and the right world, by name and checksum, above every result.
5. In as a player gets in, from the title or by the map, or it says "hard jump".
6. What was skipped or didn't run is red.
7. Old against new in both orders, and it says how many pairs.
8. Quiet or not quiet, and the load.
9. The ms are "measured" or "reckoned at 1,490 MHz".
10. No raw file is ever written over: each run has a folder of its own.

Two more are for single numbers:

11. The card's total is no more than its parts together, nor than the time from
    picture to picture. `no glow` and `no last step` break it: a pass that a
    switch leaves out keeps old time stamps, and the total grows and grows.
12. A peak is read from outside the page, without any listing in the whole
    visit, at least ten times a second. It is told as "at least".

What a tool can't know it asks for, in `MEASURE`. The checksums come first:

```sh
node rules.ts sums <page> <data>          # page 3638fd4f  world aa369d24
export MEASURE='build.old=60.8:4f56fa28; world.old=60.8:f9b72143;
  build.new=60.9:3638fd4f; world.new=60.9:aa369d24; quiet=no'
```

A script in another language writes its run down as JSON, and
`node rules.ts check <run.json>` prints its numbers or the broken line.

## How to call them

```sh
cd tools/still

# The price: old new new old old new, each a load of its own.
OLD=<page>:<data> NEW=<page>:<data> node price.ts pine-hollow-wood,village-far <folder>

# Do the pictures it took look the same?
python3 steady.py <folder> wood

# The same path on several pages, one still for each pose. For everything that switches while one moves.
SHOTS=path.json Q_old='&trunks=0' Q_again='&trunks=0' \
  node stills.ts <folder> old=<page>:<data> new=<page>:<data> again=<page>:<data>
```

A phone's first pictures have short steps of their own until the whole ones are made (`wgsl::first_steps`). Nobody may see them give
way, and if they never do, the picture must be the same:

```sh
SHOTS=path.json node whole.ts <folder> <page>:<data>      # GREEN or RED for the first pose of each walk
```

A material that says "keep my picture" (`far_NAME` in docs/architecture.md) must show it at every
distance. The gate for that measures it in real pictures of the places in `keeps.json`:

```sh
node keeps.ts path <folder>
SIZE=1920x1080 SHOTS=<folder>/keeps.path.json node stills.ts <folder> new=<page>:<data>
node keeps.ts judge <folder> new      # GREEN, or RED with the distances that show bare paint
```

Where a frame's time goes says `cost.ts`: the card's passes and the computer's parts, each with one thing left out, at a place or on a
flight over all zones. It also takes two worlds by turns, and swaps text in a zone's shaders in the page, so that a part of one has a
price before anybody cooks. Its head has all the ways to call it. Like `price.ts` it wants the card alone.

```sh
PAGE=<page>:<data> node cost.ts pine-hollow-wood,nine-dragon-v2-market <folder>
FLY=1 PAGE=<page>:<data> node cost.ts '' <folder>
```

| Setting          | Means                                         |
|------------------|-----------------------------------------------|
| `Q_OLD`, `Q_NEW` | goes behind the address, such as `&trunks=0`  |
| `ORDER`          | such as `old,new,new,old` for two pairs       |
| `BLOCKS`         | clean measurements for each visit, usually 5  |
| `SIZE`           | the picture, usually `2938x1670`              |
|                  | (two even numbers, else it stops)             |
| `LIMIT`, `LAST`  | seconds at the card, last start of a load     |
| `RUNNING`        | the file that says who has the card           |

`own-corners.js` is a trial without a build: the page keeps finished corners in a store of its own, and the card's driver only their places.
It needs `primitive-index` and ten stores in a stage, and knows the shaders' text of 30 December 2026. Copy a built page's folder, then:

```sh
cat own-corners.js <page>/worker.js > <copy>/worker.js
OLD=<page>:<data> NEW=<copy>:<data> node price.ts village,pine-hollow-wood,nine-dragon-v2-market <folder>
```

It only counts if the console says `"failed":0` and more than 0 `made`. The store has room for 4 million corners, 208 MB. A real one can
be smaller: `points` says how many there were.

`stills.ts` shares the card with up to two other pictures, `price.ts` has it alone: both wait for their turn in `out/flight/running`. In a
second worktree set `RUNNING` to the first one's file, or two measure at once.

A place is `<zone>-<view>`: `zones/<zone>/stands.json` has the views (camera, turn, tilt), and the
world that is loaded says in which cell the zone stands.

## A crowded place taken apart

`city-cost.ts` goes one step further than `cost.ts`: many ways of drawing one place by turns within a single load. A script from `swaps/`
stands in front of the page, changes the shaders' text there and adds a number to it; `"part"` says which way is drawn. Nothing is cooked.
Join `card-says.js`, `sums.js`, `folk.js` and `city-parts.js`, in this order, to one file `front.js`. Then:

```sh
PAGE=<page>:<data> FIRST=<folder>/front.js PLACES=places.json SIZE=3456x2234 ROUNDS=4 READS=2 \
  BASE='{"size":1,"still":true,"hold":1}' SHOW='own=0;own2=0;paint=101' \
  VARIANTS='today={};no scans under paint={"part":101};no lamps={"part":50};one flat colour={"part":85}' \
  node city-cost.ts nine-dragon-v2 <folder>
python3 swaps/most-off.py <folder>      # how far each picture is from today's
```

`places.json`: `{ "nine-dragon-v2": { "4": [-5.7, -21.8, 59.1, 3.3, -0.2] } }` is the market. The numbers stand at the head of each script.
`culls.js` takes the place of `sums.js` and `folk.js` for the culling. `card-says.js` hands on every error of the card word for word: a round
with one in it doesn't count.

## How to read it

- **M** are millions of the card's clocks. A time in ms changes with the card's speed, the
  clocks don't. 12.4 M are 8.3 ms at 1.49 GHz, which is one picture at 120 a second on an M5 Max.
- **Only the pairs count**, each new less the old beside it. The same page in the
  same wood gave 12.78 M in one turn and 12.86 M in another.
- **"Disturbed"** means somebody else used the card for 2 % of the time or more. Then the pair
  is no number, whatever it says.
- **Look at the line "stands at" first.** Both sides must stand at the same detail. If the
  triangles differ, you should know why.
- **When a saving is 0.0**, first check that the change was on at all, and that both sides really are
  two pages or two worlds. The far trees once came out at nothing because they weren't switched on.
- **Never add two savings up.** Two ways to leave out the same trees save them once.
- People walk through the pictures, even with the clock held. A difference with a hat is a person.
