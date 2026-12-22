# fartrial · scenery from afar as a tree of coverage

A trial of step 1 in `docs/research/codex-far-detail.md`. It is not part of the
engine. It bakes a placed pack into a sparse tree, draws the tree by walking a
ray per pixel, and puts the result beside the triangles.

## Run it

Needs `out/<zone>.travel.wspack`, Google Chrome and rustup's `rustc`.

    node tools/fartrial/bake.ts village     # pack -> out/fartrial/village
    node tools/fartrial/shoot.ts village    # triangles and tree, same cameras
    node tools/fartrial/time.ts village     # GPU time for a world of villages
    node tools/fartrial/serve.ts            # fly round; drop &far for triangles

Everything baked goes to `out/fartrial` (or `FARTRIAL=<folder>`), not to git.

| Setting    | For   | Meaning                                         |
|------------|-------|-------------------------------------------------|
| `ASK`      | bake  | places asked about per 1 m cell and way, 1 or 2 |
| `KEEP_ALL` | bake  | keep cells that no ray from outside reaches     |
| `WAYS`     | bake  | directions of those rays, 160 if not set        |
| `GAP_CM`   | bake  | centimetres between those rays, 90 if not set   |
| `PIXELS`   | both  | width in pixels an octant may have, 1 if not set |
| `TRUE`     | shoot | draw triangles this many times larger each way  |
| `BOTH`     | shoot | show backs of one-sided triangles, 1 for yes    |
| `PICTURES` | time  | also save a picture of each view                |

## Files

| File          | What it does                                        |
|---------------|-----------------------------------------------------|
| `bake.rs`     | triangles to 1 m cells, hidden cells out, the tree  |
| `bake.ts`     | runs it, and asks the zone's shaders for colours    |
| `hook.js`     | put into Nine Dragon's viewer: the asking, the tree |
| `trace.wgsl`  | the walk through one zone's tree                    |
| `far.js`      | loads a tree into buffers                           |
| `compare.py`  | both pictures in numbers: filled pixels and colours |
| `world.js`    | 81 x 81 zones, 562.5 m apart, and the GPU's clock   |
| `shots.json`  | cameras: metres from the zone's edge, by direction  |

## What is in a word

`trace.wgsl` reads four `u32` a word. A word covers 1, 2, 4, 8, 16 or 32 m.

1. Bits 0-7: which octants hold something. Bits 8-22: how much of the view it
   covers along x, y and z, five bits each.
2. The first child. Children lie side by side in the order of their octants.
3. Its light seen from above: square roots of a sixteenth, ten bits a channel.
4. The same, seen from the side.

The design has one `u32` a word and a palette, whose entries can hold both
colours. That is not done here.

## How it is timed

`time.ts` draws into an `rgba16float` target of 3456 x 2234 in one render pass,
one sample a pixel, with a WebGPU timestamp at its start and its end. Each view
runs 24 times and the least, middle and most are printed, with the Mac's load.
The tone curve is outside the clock. The worst view is `1 km, ahead`.

Compare two versions of the walk in the same minute: other work on this Mac
moves the middle by a third. Check that the pictures stay the same.

**The times flatter the design in two ways.** Every zone reads the same tree,
and all of it is in memory with no page to look up.

## Not in the trial

Alpha masks (a masked triangle counts as whole), see-through materials, movers
(they stay triangles), small plants, streaming, and the slide between levels.
