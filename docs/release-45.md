# Release 45

> Draft of 25 December 2026. What stands in `[? ]` isn't measured, tried or decided yet, and the upload refuses the file
> as long as one such gap is left.

[? one sentence: what somebody notices first]

## In

- **The village's ground and grass.** [? what changed, beside the trailer, and what still differs]
- **Signal Dunes has its light and its shadows.** Things in the shade are as bright as in the original, the shadows move with
  what throws them, and the picture gets its dark edge. [? the pair beside the original, and the price]
- **Glowfen's water is black and its light glows far out.** [? in or not, the pair, and the price]
- **Pine Hollow draws less that nobody sees.** A tree has a coarser crown inside its full one, which its own shader hides up
  to a distance. Now such a crown isn't drawn at all as long as it is hidden. In the wood that is 14.4 M of the card's clocks
  instead of 15.1 M, about half a millisecond for each picture, and the picture is the same
- **Trunks, rocks and houses hide what stands behind them,** in the same picture and not one later. In the wood that takes
  off another 0.9 to 1.2 M of the card's clocks. Where it saves too little it turns itself off, and phones go without it.
  [? the price of all ten zones against 44.1]
- **You can climb walls** that [? which ones, how many climbs, how many go right]
- **A phone that never stopped loading comes to rest.** Where a zone's pictures found no room in a small phone's memory, the
  page went on asking for them. Now it shows them a little less sharp and says that it is done. In the 24 places of the
  test the arrival ends within 5 seconds of the last load. [? tried on the built page at a phone's size]
- **Rook's scarf** no longer stands straight up over his head in every jump
- **A zone by anybody can't trip Firefox or the Mac app any more** over the way our page switched off what a zone doesn't use.
  They refused some shaders that are right. All ten zones were fine in 44 already; this is for those to come

## In the world

- [? which zones have new files, their size, and that the others are 44.1's byte for byte]
- Rook's file is new, exactly as large as the old one: only his jump and his fall differ
- The files of the world end in `-45`. 44.1's names stay online for one release

## How it was checked

- [? tests in Rust and in TypeScript, how many]
- All [? 196] shaders of the page and its ten zones pass naga 30.0.0 and 31.0.1, which is how Firefox and the Mac app read
  them, and Chrome's own reader takes all [? 131] texts of the zones
- Walks: 1,800 in each of the ten zones, with the same dice on 44's walker and files and on 45's. [? none worse]
- [? pictures of the changed zones beside the original and beside 44.1's, how many places in how many zones]
- [? the changed zones in Safari's engine, and at the size of a phone, upright and on its side]
- [? from 44.1 to 45, three ways, in Chrome and in Safari's engine]
- [? the play test: how long, where, what was seen]
- No real phone was used

## Known faults

- Those of [release 44](release-44.md) [? which of them are cured]
- In Driftwood's camp, whoever walks out from under the red awning towards the fire still stops dead. Walking west leads out
- In Driftwood, boats and swimmers go up and down with the waves only near by: other people's boats up to about 29 m
  away, other swimmers up to about 15 m, and of all of them the three nearest. Further out they stay at the height of the
  still sea, as in 44. Every tab has its own waves: each shows everybody on the waves that it draws, so two people don't
  see the same wave at the same moment
- In the desert there's a hollow at the foot of a rock where you may need F to get out
- Firefox gets no graphics card in our tests, so nobody has seen the page there
