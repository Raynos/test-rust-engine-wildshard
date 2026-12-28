# Lamp light that is kept, not reckoned for every pixel

Status: a design for Nine Dragon V2's districts. Nothing here is built.
(m) was measured on the card, (c) was counted from the baked light, the rest
are estimates. It goes on from [lamp-lists.md](lamp-lists.md).

## Where the time goes now

Median of the calm visits, ms, 3410 x 2132, a laptop under load (m).
The last two rows had one or two calm visits a place, the first two three to
six. Brasscap's street beside it: 8.4.

| Trial                      | market | walk1 | walk4 | walk5 |
| -------------------------- | -----: | ----: | ----: | ----: |
| All as it was              |   34.3 |  24.0 |  33.4 |  31.9 |
| Tiles held (same light)    |   27.5 |  20.1 |  26.1 |  26.6 |
| Held, names read, no light |   19.5 |  13.8 |  19.0 |  18.1 |
| No lamps at all            |   11.3 |   9.0 |  12.1 |  13.5 |

- Holding a tile saves 4 to 7 ms. Reading the names still costs 5 to 8.
- What is done for the lamps that pass (their place, their map, the sum and
  its shine) costs another 6 to 9.
- Without any lamp the picture is still over Brasscap's. No way of keeping
  light changes that part.

## Three ways, cheapest first

| Way                          | Same light      | ms at market |
| ---------------------------- | --------------- | -----------: |
| A. Tables bound directly     | to the bit      |     21 to 24 |
| B. A, and short lists        | to the bit      |     16 to 19 |
| C. B for shine, matt is kept | nearly, see on  |     14 to 17 |

The ms are estimates. Each step is measured before the next is begun.

### A. The three tables bound directly

Names, lamps and their maps are pictures of numbers today. Each look asks a
table which tile lies where, and checks that the tile is there. As one plain
texture that is always whole, a look is one `textureLoad`.

- **Size:** names 1.4 MB, lamps 0.1, maps 5.4: about 7 MB on the card.
- **File:** the same numbers, so about the same MB.
- One more texture for surfaces and no storage buffer. For other zones it is
  one texel.
- A name can't be missing any more, so the way out for lost names goes.

### B. Short lists, made on the card

As in lamp-lists.md: about 5 names instead of 28, and no map where a lamp is
seen whole. The step reads A's texture.

### C. Matt light, kept

**Where.** On the surfaces, not in a volume and not at the shapes' points: a
box has eight points, and a wall of 20 m has four. Each place of 1 m and each
of the six ways that a face there looks has a small picture of 6 x 6 texels,
four cells of 1/4 m and a rim, at the depth of that face.

| Kept in                       | Within 25 m of the eye, MB |
| ----------------------------- | -------------------------: |
| A volume, bricks of 1 m       |                     32 (c) |
| Pictures on the faces, colour |                    5.3 (c) |
| The same, three vectors       |                     16 (c) |

**What.** Not a colour but three vectors, one for red, green and blue: the
sum over the lamps of their light times the way to them. A matt surface's
light is the product of that with its normal. So the stone's relief stays, and
the result is exact for every lamp that both the face and its relief look at.
A colour alone would make the stone flat.

**For how far.** Cells of 1/4 m up to 24 m, cells of 1/2 m up to 48 m, about
32 MB in all. Past that the zone's own coarse cells, as now.

**Who fills it.** A compute step, when the eye has moved on by 1 m. A cell
costs about what a pixel costs now. Everything new after a jump is 0.6 M cells
(c), about 1 to 2 ms if it were done at once; walking asks for a twentieth of
that a metre. At most 40,000 cells a picture. Until a place is filled its
pixels go the way of B.

**MB in the file, whole city.** Not the light: at 1/4 m that would be hundreds
of MB. Only which places have a face, which way it looks and how deep it lies:
1 to 2 MB, to be counted before anything is built.

## What can't be kept

- **Shine.** It depends on the eye. A wet floor's streaks are nothing but
  shine, so its lamps stay live, from B's short lists. Dry walls have hardly a
  lamp whose shine makes half a step of 255, so their lists are nearly empty.
- **Lamps that flicker.** A few dozen of 9,354, in five districts and none of
  them in the night market. They are left out when a place is filled and read
  live, from a list of their own.
- **Lamps that move:** drones, barges, the lanterns that rise. The same. A
  picture never waits for a place to be filled anew.
- **Lamps nearer than 1.2 m to the face.** Their light changes within a cell.
  They stay live, or a bulb on a wall gets a square halo. This is also where a
  lamp's shadow has its sharpest edge.
- **Round and small things:** fruit, bales, cages, leaves. A place of 1 m has
  many faces there, at many depths. They stay on B.

## What could look different

Only C changes the light at all. Two things may show, and each gets a pair
beside V2 before it stays: the edge of a lamp's shadow on a wall, which gets
as wide as a cell, and relief under a lamp that only grazes the wall.

## Order

1. A, with the check to the bit that the held tile had, and its price.
2. B, if A leaves more than 3 ms for names and maps.
3. C only for large flat faces, if B is still over the goal.
4. Beside all that, the picture without lamps: it is 1.1 to 1.6 times
   Brasscap's and needs a price list of its own.
