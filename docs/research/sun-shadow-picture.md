# Sharp sun shadows from a picture

**Recommendation: give each zone one picture of heights, seen along the sun's rays, and take the sun's share of the
light from it near the eye.** It shades land, things, decks and caves alike. It costs 1 to 3 MB a zone at 25 cm a texel,
and I'd reserve 16 MB for it on a laptop's card. Keep a place for it in the new file form now, build it for Driftwood
first, and decide about the other zones once it is timed on the card.

*(The room, today's file, land only, heights: the picture showed an original and isn't in this repo any more.)*

Driftwood's camp and beach. The two on the right are **reckoned, not drawn by the engine**: I took the engine's own
frame, worked out the surface colour of each pixel and lit it again with Driftwood's own light and the new sun share.
Copies such as plants keep today's light in them. Small yellow patches are left where my reckoning of today's shade
differs from the frame. The room's long thin line across the blue tent is missing because nothing in our pack throws it.

[m] = measured, on a busy Mac (load about 130; sizes and counts don't depend on that). [e] = estimate.

## Two forms

| | Light on land, from above | Heights along the sun |
|---|---|---|
| A texel holds | share of sun, 0 to 1 | height of the topmost thing |
| Shades | the topmost land | every solid, still surface |
| Decks, caves | keep their corners | the same picture answers |
| Marks needed | per triangle | per material |
| Walkers, horses | no | get shade, but throw none |
| Bytes a texel, card | 1 | 2 |

**Why one height is enough:** a sunray is lit down to the first thing it meets and dark below it. So a point is in the
sun if it lies at the stored height or above. The point (x, y, z) reads the texel at
(x - y sun.x / sun.y, z - y sun.z / sun.y). Heights seen from straight above can't do this, since the sun doesn't stand
there.

## Size

On disk, zstd 19, each tile of 120 texels packed alone [m]:

| Zone | Land 25 cm | Land 12.5 cm | Heights 25 cm | Heights 12.5 cm |
|---|---|---|---|---|
| Driftwood | 0.05 MB | 0.14 MB | 1.0 MB | 2.9 MB |
| Signal Dunes | 0.07 MB | 0.24 MB | 1.1 MB | 3 MB [e] |
| Pine Hollow | 0.05 MB | 0.13 MB | 3.2 MB | 9 MB [e] |

Land is counted at one bit a texel; the filter makes the soft edge. Heights are in steps of 2 cm; every fourth tile was
packed and the rest reckoned from those. Pine Hollow costs more because of its crowns. Our small-picture coder is made
for photos and wasn't tried: plain zstd is small enough.

On the card only what is near the eye is kept [e]. Laptop: 12.5 cm out to 60 m and 25 cm out to 240 m, about 370 tiles.
Phone: 12.5 cm out to 40 m and 25 cm out to 88 m, about 100 tiles.

| | Laptop | Phone |
|---|---|---|
| Land, in today's tile pool | 6 MB | 1.6 MB |
| Heights, a pool of their own | 12 MB, reserve 16 | 3.2 MB, reserve 6 |

A low sun stretches the picture of heights, so Sky Reach's will be much larger than these three. That isn't measured.

## Time

**Not measured.** I estimate 0.1 to 0.3 ms a picture on the laptop at 3,492 x 1,964: one table read and one gather of
four texels for each pixel, and four gathers where the 12.5 cm tiles are used, as in the proof. I have no basis for a
number on the phone.

## Far away and under things

- **Far away** nothing changes. The picture fades to the corners' sun over the stretch in which the engine changes to
  paint, which ends at 88 m (720 rows), 163 m (1,330) or 240 m (from 1,964). Paint already has its light in it.
- **While a tile loads** the corners' sun is used too, so the corners must stay right on average.
- **Under things** the height answers. Sky light and lamps stay at the corners.
- **Coarser steps of a shape** lie a little off the true surface and could turn dark all over. The margin has to grow
  with the error of the step that is drawn. This is the largest risk, and the proof picture doesn't test it.
- **Leaves and cut-outs** keep their corners' light. A texel is coarser than they are, so they would get spots.

## What the format needs

Sun and sky are already stored apart at each point, so splitting costs nothing. New are one optional chunk (kind, texel
size, origin, sun direction, tiles), one mark per material, and one mark per file: "the points hold no sun edges". The
picture can be made from pack and finished file, without a new cook.

## What gets smaller

Land on an even grid, thinned by our own rule to 5 cm, with and without shadow edges [m]:

| Zone | For shadow edges, 1 m grid | 2 m grid |
|---|---|---|
| Driftwood | 19,212 of 142,736 (13%) | 8% |
| Pine Hollow | 26,998 of 135,928 (20%) | 6% |
| Signal Dunes | 56,546 of 212,112 (27%) | 13% |

This is a model of the land, not the zones' own triangles. The cook's own cuts come on top: within 60 m of the camp,
2,437 of 30,773 triangles (8%), for sun and sky together. I guess 1 to 3 MB a zone, not measured, so at 25 cm the
picture may about pay for itself.

**The reason to build it is the look, not the size.** The cook's judge found 4,619 m2 of Driftwood's land in full sun
stored as 203 instead of 255, and 3,715 m2 too bright on the shadow side. Extra corners can't cure that.

## Next

1. Driftwood's heights as a chunk, read by the engine behind a switch: camp and beach beside the room.
2. Its time on laptop and phone, and the same spots at each coarser step.
3. The judge's count with the picture. If it holds, a cook without sun edges, and the file weighed.
