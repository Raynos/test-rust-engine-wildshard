# Release 45: where a picture's time goes, camp and wood

> Written by: Claude, 25 December 2026. Belongs to [the list for 45](release-45-list.md).

The two dearest places: Driftwood's camp and Pine Hollow's wood. The goal is 8.3 ms, which is 120 pictures a second.
Everything here was measured on 25 December on an M5 Max, at 2938 x 1670 pixels, with all detail there.

**How to read it.** M is a million of the card's clocks. The card changes its speed by itself: in the wood it ran at
1.49 GHz with the other jobs at rest, and at about 1.4 GHz under heavy load. The same work then takes 6 % longer. So
cuts are compared in clocks, and the bar of 8.3 ms counts on a quiet Mac.

**"Not explained" is zero by construction.** One thing after another was taken out of the picture, and each row is one
such step. So the rows always add up. Taken out alone, things give other numbers, since what stood behind them is
drawn instead: the boughs alone give back 7.65 M and not 10.39.

## Driftwood's camp

Measured on release 43's page. Its file for Driftwood is the same as 44's.

| Row | M | ms |
| --- | --- | --- |
| Ground, with its shadows and light | 13.12 | 8.65 |
| Choosing what to draw | 1.94 | 1.28 |
| Huts, rocks, trunks | 1.55 | 1.02 |
| Leaves, and clearing the picture | 1.53 | 1.01 |
| Far painted, and the sky | 0.84 | 0.55 |
| Post work | 0.62 | 0.41 |
| Bushes | 0.13 | 0.09 |
| Water and what is see-through | 0.08 | 0.05 |
| People, small props | -0.08 | -0.05 |
| Not explained | 0.00 | 0.00 |
| **Whole** | **19.73** | **13.0** |

Inside the ground, each part taken out alone, so they overlap:

| Part | M |
| --- | --- |
| Fine noise, read five times at each pixel | 5.4 |
| Painted tile | 3.3 |
| Ground shade | 0.6 to 0.85 |
| Light and haze | 0 to 0.6 |

**The cut** is meant for 44.1 (`fa8d01ec`): the leaner text of `9ff4f430`, and the fine noise worked out in the
shader. On 44's page (`8880352b`), three clean pairs each:

| Place | 44 | with the cut |
| --- | --- | --- |
| Camp | 18.7 M, 12.6 ms | 10.15 M, 6.9 ms |
| Driftwood's start | 15.2 M, 10.1 ms | 8.85 M, 5.9 ms |

Two films of ten seconds show no more shimmer than before. Not tested: Safari and Firefox with the table of 256
numbers in the shader.

**Other zones' grounds** have no such gift waiting. That is read from their code and not measured. Pine Hollow and Sky
Reach work their noise out already. Signal Dunes, Nalati, Cratefall and Brasscap take several channels from one read,
with up to five layers of noise in each, so working them out would cost more than the read.

## Pine Hollow's wood

Measured on release 43's page. Its file for Pine Hollow is the same as 44's. The zone has no shadow picture.

| Row | M | ms |
| --- | --- | --- |
| Boughs, and clearing the picture | 10.39 | 7.04 |
| Far painted | 3.24 | 2.20 |
| Choosing what to draw | 2.63 | 1.78 |
| Trunks and rocks | 0.59 | 0.40 |
| Post work | 0.59 | 0.40 |
| Sky | 0.26 | 0.18 |
| Water and what is see-through | 0.22 | 0.15 |
| Forest floor, ferns, grass | 0.01 | 0.01 |
| People, small props | 0.00 | 0.00 |
| Not explained | 0.00 | 0.00 |
| **Whole** | **17.93** | **12.2** |

How boughs and trunks share their 10.98 M is worked out: trunks painted in one colour give back 0.59.

**The cuts, measured in turns** of old and new page, each opened two or three times. Disturbed visits don't count:

| Cut | M before | M after | In pairs |
| --- | --- | --- | --- |
| Holes in leaves end first | 17.05 | 15.2 | -1.8 to -2.7 |
| Hidden crowns aren't drawn | 15.15 | 14.4 | -0.7, -0.8 |
| Trunks and rocks hide, on top of both | 14.0 | 12.9 | -0.9 to -1.2 |
| The last two together, one page | 15.1 | 13.1 | -1.8 to -2.2 |

**With what is measured the wood stands at 12.8 to 13.1 M: 8.6 to 8.8 ms at the quiet Mac's 1.49 GHz. Missing to
8.3 ms, which is 12.4 M: 0.4 to 0.7 M.** The page of the last row had a fault that let far trunks take the places of
near ones; the row above it is without that fault.

The 17.93 M above and the 15.1 to 15.5 M of the later turns aren't the same condition: the first is release 43's page
with the measuring layer inside, nothing cut. 44's own page without the layer takes 17.05 M, and the later turns
already had the first cut in.

- **Holes** (`d0c0b69a`). 1,019 single pixels on leaf edges, 0.02 %, differ by at most 23 of 255.
- **Hidden crowns** (`d7ee80ff`, `47f92262`). A tree's coarser crowns stand inside its full one, and their shader hides
  them up to 105, 155 or 230 m. They were drawn all the same. Now the cut leaves them out. Three pixels of the wood's
  view differ. It needs Pine Hollow's new file; with the old one nothing changes.
- **Trunks and rocks.** They go into the depth picture in the same frame, by their own shader, so they sway as in the
  picture. 1.9 M fewer triangles; choosing costs 0.25 M more, which is in the numbers. Only up to 150 m, and not on
  phones. Where they save too little they turn themselves off: at Driftwood's camp they would cost 0.15 to 0.3 M, and
  with that it is nothing (+0.06, -0.09). A full turn in a quarter of a second: 29 single pixels differ in 15 pictures,
  22 in the control, never more than 2 in one square of 16.

**Limits, not measured as a page:** a test that knows the finished picture says that near solid things alone give back
1.5 to 1.7 M of the main pass. A real test finds less.

What was tried and gives nothing:

- **Near boughs as hiders:** +0.19 to +0.28 M. They took part and hid about a hundred clusters more. Their sprays have
  holes nearly everywhere, so hardly a square of the depth picture stays closed.
- 32 steps of order gave 0.27 M on top of the holes, without any hiding. With it: not measured.
- Less detail on purpose gives about 0.65 M for each 5 %, worked out, and changes the look.
- Smaller pieces of land as hiders: +0.11 to +0.19 M.
- Worse than nothing: the leaves' depth first costs 1.4 M more, and 128 steps of order cost more in choosing than they
  give back.
- Leaving out a tree's inner boughs by the side one looks from gives 2 to 6 % of the spruces' drawn pixels and nothing
  on the pine. Counted without the card on the three commonest trees, from 8 sides, 25 and 80 m away, in clusters of up
  to 10 sprays. From any single eye 20 to 28 % of a spruce's sprays are hidden, but they are others a few steps on. A
  spruce alone is 7 layers deep, so most of the 47 layers in the wood are other trees.

## What a measurement has to show

A total is the last time stamp less the first. While the choosing was held, one early pass kept its old stamp, and the
totals grew by the clock on the wall. So a pair counts only if its total fits the sum of its parts. For the rows with
hidden clusters the main pass alone is quoted.
