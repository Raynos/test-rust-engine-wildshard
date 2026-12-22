# fartrial · scenery from afar as a tree of coverage

A trial of step 1 in `docs/research/codex-far-detail.md`. It is not part of the
engine. It bakes a placed pack into a sparse tree, draws the tree by walking a
ray per pixel, and puts the result beside the triangles.

## What came of it

Stopped on 2026-12-22: it looks right and costs too much. The aim was 4 ms for
the whole far world, then 2 ms for leaves alone. Worst view, 1 km up looking
ahead, 6,561 villages, 3456 x 2234, best of 24 runs with the middle in brackets:

| Drawn                                   | GPU ms       | Mac load |
|-----------------------------------------|--------------|----------|
| Everything from the tree                | 9.6 (14.0)   | 31       |
| Leaves and thin things, up to the solid | 6.3 (8.1)    | 49       |
| The same, octants up to 2.2 px          | 3.8 (5.5)    | about 48 |
| The same, octants up to 4.5 px          | 2.7 (3.5)    | about 48 |
| Solid things as simplified triangles    | 0.2 (0.7)    | 49       |

`flight.ts` and `shimmer.py` work on any two ways of drawing, so they can judge
what is built instead.

## Run it

Needs `out/<zone>.travel.wspack`, Google Chrome and rustup's `rustc`.

    node tools/fartrial/bake.ts village     # pack -> out/fartrial/village
    node tools/fartrial/shoot.ts village    # triangles and tree, same cameras
    node tools/fartrial/time.ts village     # GPU time for a world of villages
    node tools/fartrial/serve.ts            # fly round; drop &far for triangles

Leaves from the tree over solid triangles, after a full bake of the zone:

    THIN=1 node tools/fartrial/bake.ts village
    node tools/fartrial/solid.ts village
    THIN=1 node tools/fartrial/time.ts village
    THIN=1 node tools/fartrial/shoot.ts village

Everything baked goes to `out/fartrial` (or `FARTRIAL=<folder>`), not to git.

| Setting    | For   | Meaning                                         |
|------------|-------|-------------------------------------------------|
| `ASK`      | bake  | places asked about per 1 m cell and way, 1 or 2 |
| `FILL`     | bake  | half metres filled behind walls, 1 if not set   |
| `KEEP_ALL` | bake  | keep cells that no ray from outside reaches     |
| `WAYS`     | bake  | directions of those rays, 160 if not set        |
| `GAP_CM`   | bake  | centimetres between those rays, 90 if not set   |
| `PIXELS`   | both  | width in pixels an octant may have, 1.12 if not set |
| `TRUE`     | shoot | draw triangles this many times larger each way  |
| `BOTH`     | shoot | show backs of one-sided triangles, 1 for yes    |
| `ROOM`     | time  | pages in the pool, 65,536 if not set            |
| `SIDE`     | time  | zones a side, 81 if not set; 1 for a zone alone |
| `PICTURES` | time  | also save a picture of each view                |

## Files

| File          | What it does                                        |
|---------------|-----------------------------------------------------|
| `bake.rs`     | triangles to 1 m cells, hidden cells out, the tree  |
| `bake.ts`     | runs it, and asks the zone's shaders for colours    |
| `hook.js`     | put into Nine Dragon's viewer: the asking, the tree |
| `trace.wgsl`  | the walk through one zone's tree                    |
| `far.js`      | loads a tree into buffers                           |
| `flight.ts`   | 100 m/s, a picture for each frame of a 60 Hz screen |
| `shimmer.py`  | what flickers in that flight, and a film of it      |
| `compare.py`  | both pictures in numbers: filled pixels and colours |
| `world.js`    | 81 x 81 zones, 562.5 m apart, and the GPU's clock   |
| `solid.ts`    | the solid part as triangles, at six error steps     |
| `both.js`     | times triangles, then leaves up to their depth      |
| `shots.json`  | cameras: metres from the zone's edge, by direction  |

## What is in a word

One `u32`. A word covers 1, 2, 4, 8, 16 or 32 m.

- Bits 0-7: which octants hold something.
- Bits 8-22: how much of the view it covers along x, y and z, five bits each.
- Bits 24-31: one of the zone's 256 pairs of colours, from above and from the
  side. Colours are square roots of a sixteenth, ten bits a channel.

Words lie in Morton order in runs of at most 3,624, one run to a page of 4,096
`u32`. A run is:

- 16 places in the pool where the runs of its children start. 0 is "not here",
  and the walk then draws the word itself.
- Blocks of nine: how many children come before this block, then eight words.

A child is found by counting the octants before it, then through that table.
The root is one page or more in a row: the colours, a grid of 32 m places, the
run of 32 m words, and the run of 16 m words if it fits.

## How it is timed

`time.ts` draws into an `rgba16float` target of 3456 x 2234 in one render pass,
one sample a pixel, with a WebGPU timestamp at its start and its end. Each view
runs 24 times and the least and middle are printed, with the Mac's load. Go by
the least when the Mac is busy.
The tone curve is outside the clock. The worst view is `1 km, ahead`.

Compare two versions of the walk in the same minute: other work on this Mac
moves the middle by a third. Check that the pictures stay the same.

Every zone has its own pages at scattered places in the pool, as many as its
distance asks for. What the pages say is the same in each zone. Turn about, a
frame lets all zones read one shared set, to show what sharing would hide.

## Not in the trial

Alpha masks (a masked triangle counts as whole), see-through materials, movers
(they stay triangles), small plants, streaming, and the slide between levels.
