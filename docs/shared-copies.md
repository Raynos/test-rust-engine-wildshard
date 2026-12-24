# Copies that share their shape in the zone file

> Design, 2026-12-23. Nothing of it is built yet. It is part of packing 5 of the
> [zone form](format.md).

## The idea

The cook writes many copies into the zone's own shape, because each needs its own sun and sky at every
point. Such a copy is stored in full today, and only about 5 % of its bytes are light. From now on the file
stores the shape once, and a copy's points as **what the shape says, plus what is off**. The reader works out
exactly the numbers that today's file holds.

So steps of detail, shared edges, changes between steps, pages, renderer and memory on the card stay as
they are. Only the file gets smaller, and a page needs one more pack to be made.

## Why not whole groups or real placements

- **A model of its own** joins the zone's shape at the half-metre step, and is written out there again. Most
  of the bytes lie in just that step.
- **A whole group as a copy** needs a border of its own at every step, which means more triangles far away.
  Today the finest groups mix copies with each other and with the land: in Cratefall 11,995 of the 19,420
  finest clusters with copies hold more than one thing.
- **A light list that the shader reads** needs a new binding and new proofs for each change. The file would be
  the same size.

## In the file

1. **Parts.** The cook cuts each shape once into parts of at most 64 points and 96 triangles. Its points have
   place, normal, texture place, author's colour, extra values, baked colour without tint, and light.
2. **Kit packs.** Parts lie in groups of the usual kind that nothing draws, several shapes to a pack, by where
   they are used. They have their own `PACK` and `DATA`, beside those of the finest step that uses them.
3. **Copies.** One table: 3 x 3 turn and scale, position, tint.
4. **Runs.** A cluster of a group may begin with runs: kit pack, part, copy. A run stands for all points and
   triangles of the part, in the part's order. What follows the runs is stored as today.
5. **What is off.** For the points of a run each column holds the difference to what the shape gives: place,
   normal, texture place, author's colour, extra and baked colour. Nearly all are 0. Light has the same point
   in the shape as a second guess. The aim at the coarser shape is stored as today, since it is each copy's own.

The reader works places out with plain 64-bit `+` and `*`, no fused steps, and normals with `/` and `sqrt` as
well. These give the same bits on every machine. Where the cook rounded otherwise, the difference says so.
So a wrong guess costs bytes and never a crack.

## In the cook

- `clusterize` takes the parts of copies whole, and fills clusters with several small ones. A part of which a
  copy has triangles cut for its light is written out for that copy alone.
- `renew` finds the runs itself, from the pack's placements and the places in the finished file. It needs no
  notes from the cook.

## Numbers so far

Today's files, finest triangles of the zone's own shape, things with 2 copies or more. Shapes and copies are
from the packs, bytes from the coder's own tables.

| | Cratefall | Sky Reach |
| --- | ---: | ---: |
| Shapes | 1,000 | 1,077 |
| Copies | 5,141 | 7,512 |
| Points of a shape, middle one | 128 | 120 |
| Triangles on copies | 746,329 | 956,341 |
| of them with the author's own corners | 91 % | 94 % |
| Copies with their own tint | 990 | 658 |
| Mirrored copies, copies on movers | 0 | 0 |
| Corners with another baked colour | 26 % | 14 % |
| Bytes today, MB | 9.44 | 13.32 |
| of them aims, MB | 0.61 | 0.79 |

- **Hidden faces:** none come back, since the triangles stay those of today's file.
- **Expected saving:** about 5.8 MB in Cratefall and 9.1 in Sky Reach, worked out and not measured. Part of
  it is texture places, which the cure for those may take first.

## Proof

1. The new file opens to the same numbers as the old form of the same cook, point by point (`renew`'s own check).
2. The new cut of clusters against today's: number of clusters and groups, pictures, milliseconds.
3. Time to make a page, on this Mac and in the browser.
