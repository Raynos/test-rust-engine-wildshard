# Short lamp lists, made on the card

Status: a design. Nothing here is built. Numbers marked (c) were counted on
the CPU from the baked light of Nine Dragon V2, at four places in its night
market. All others are estimates; none was measured on a card.

It is built only if the price list of that zone shows that reading names and
distance maps is the larger part of what its lamps cost, and not the lamps
that count or their shine.

## What it is for

A zone with thousands of small lamps keeps a list for each place of 7 m: which
lamps light something there, 32 at most. Every pixel walks through the whole
list of its place.

| For one pixel (c)                 |     Mean at four places |
| --------------------------------- | ----------------------: |
| Names read                        | 28.0, 23.4, 26.5, 22.7  |
| Distance maps asked               |     3.9, 5.4, 3.0, 5.6  |
| Lamps that change it by half a    |                         |
| step of 255 or more               |     2.7, 2.0, 2.4, 2.2  |

So nine names of ten are read for nothing. Smaller places and one list for
each way a face looks would bring that to about 5 names.

## Ways that were weighed

| Way                    |  Names read | File, MB more |
| ---------------------- | ----------: | ------------: |
| States only, 7 m       | 23 to 28    |             0 |
| 7 m by six ways        | not counted |      8 to 10? |
| 3.5 m by six, in file  |     about 5 |    32 or more |
| 3.5 m by six, on card  |     about 5 |             0 |

- **States only** saves maps and no names.
- **In the file** 3.5 m by six ways comes to more than a million names for the
  whole city, at 32 bytes each before packing. A trial stopped at that limit.
- **7 m by six ways** is guessed from that million. Bytes instead of colour
  blocks could make it 2 to 3 MB.

## The step

A ring of 24 x 12 x 24 places of 3.5 m lies round the eye: 42 m to each side,
21 m up and down. When the eye moves on by a place, the places that come in
are made by a compute step, and those that go out are written over. Standing
still costs nothing.

For each new place, and for each of the six ways, the step goes through the
long list of the 7 m place around it and leaves a lamp out only where that is
certain for **every** point of the place and every face that mostly looks that
way:

1. **Too far.** The nearest point of the place lies beyond the lamp's reach.
2. **Behind.** From every corner of the place the lamp lies more than 144.8
   degrees off that way: 90, and the 54.8 that a face may lean and still
   mostly look there.
3. **All dark.** The map of the lamp says so for every texel the place covers.

A lamp that stays has one of two states. **All clear:** every texel the place
covers says that the lamp is seen whole from there, so no pixel asks its map.
**Mixed:** everything else, and whatever isn't certain.

*The place* here is where faces stand whose light is asked there. Light is
asked half a metre before a face, so the box is moved against the way it
looks, and widened to the sides.

*The texels it covers* are all that a look from the lamp into the box can
read, with one more all round, because a map is read between its texels. Not
a few of them: a gap of one texel is a bar or an edge. If they are more than
64, the lamp is so near that it counts as mixed, and none is read.

No lamp is left out for being weak in the first version, so that the light
stays the same.

## On the card

- **No storage buffer.** Surfaces use 7, and 8 is what every card is sure to
  have. The lists lie in one texture of four 16-bit whole numbers a texel: one
  more texture binding, and none of the zone's own slots.
- **A name** is 16 bits: 14 for the lamp (16,383 at most; this zone has
  9,354), 2 for its state. 0 ends a list.
- **A list** has room for 12 names, three texels.
- **A place** has one more texel: which place of the world it is, and whether
  it is ready. A pixel compares that with its own, so an old place is never
  taken for a new one.
- **Size:** 6,912 places x (6 x 3 + 1) texels x 8 bytes = 1.05 MB.
- **The lamp's table** has to hold its full place. Today a part of that stands
  with the name, counted from the 7 m place. That is one more square for each
  lamp, about 0.3 MB in the file before packing.

## When a place isn't ready

The pixel reads the long list, as it does today. The light is the same either
way, so nothing goes dark and no edge shows; it only costs more there. That
holds:

- outside the ring, for a new place, and after a jump;
- where a list has more than 12 names;
- where a tile the step needs isn't on the card. The place stays unready and
  is tried again; the step never reads a smaller size instead.

How many pixels do so is counted in the report.

Is the ring large enough? At the four places the exact lamps end 16 to 25 m
from the eye (c), and pixels ask for lists up to 20 m farther, so 36 to 45 m.
That fits to the sides and is short looking down. In open parts lamps can end
at 54 m. 32 x 16 x 32 places would be 2.5 MB, 56 m and 28 m; it starts with
the smaller one.

## Work

| At 40 m/s         | Places a second | A picture, 60 Hz |
| ----------------- | --------------: | ---------------: |
| Level             |           3,300 |               55 |
| Straight down     |           6,600 |              110 |
| The worst slant   |           7,600 |              127 |

After a jump all 6,912 are new. At 512 a picture that takes 14 pictures, a
quarter of a second at 60 Hz. The nearest to the eye come first.

One place costs about 230 texture reads: 28 names with their lamps, and the
covered texels of some 12 maps, four texels a read.

## What a zone sees

The reading is a function of the engine, *the next lamp for this place and
this way*, with its state. So it doesn't count among a shader's 1,200 steps,
and zones no longer hold a copy of it. What light comes through (leaves,
cloth) asks twice, once for each side.

A zone asks for the step by handing over its four pictures: where the long
lists begin, the names, the lamps and their maps. For a zone that doesn't,
nothing is made: no pass, no lists, and an empty picture at the binding.

## Tests before it goes in

1. **Same light.** At random points of the quarter, with faces that look every
   way, the light from the short list and from the long one: equal to the bit,
   or within one step of 255. On the CPU first, then two pictures from the
   card with the step on and off.
2. **Rules.** Small made-up cases, each with a lamp just inside and just
   outside: reach, behind, all dark, all clear, the fold of the map, more than
   64 texels, more than 12 names.
3. **On the way.** A flight at 40 m/s and a jump, compared with the step off.
4. **Price.** The zone with and without it, in turns with another zone. The
   other zones: at most 0.3 million clocks more, which should be nothing.
5. **Low.** The same price there. Low gets the step if it pays there, and
   otherwise none.

## Still open

- How many lists have more than 12 names.
- What a texture that is written and read in the same picture costs on phones.
- Whether leaving out lamps under half a step is worth a second version. It
  changes the light, if by less than anyone sees, so it would need its own
  comparison.
