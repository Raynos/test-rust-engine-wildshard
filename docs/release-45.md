# Release 45

> Draft of 25 December 2026. What stands in `[? ]` isn't measured, tried or decided yet, and the upload refuses the file
> as long as one such gap is left.

[? one sentence: what somebody notices first]

## In

- **The village looks more like its trailer.** Barrel, baskets and bench stand where the trailer has them at all 13 houses.
  The straws under the eaves throw their fine shade on the walls. Five hoverboards have the shape of the hero's own, and
  none floats over the crossroads any more. No grass stands in the beds by the trailer's path. It costs 0.22 M more of the
  card's clocks. [? what still differs]
- **Signal Dunes has its light and its shadows.** Things in the shade are as bright as in the original, the shadows move with
  what throws them, and the picture gets its dark edge. It costs 0.12 M more of the card's clocks at
  the dearest place. While the camera moves, a few more pictures come late: 11 of 3,690 took the card over 8.33 ms with the
  shadows, 5 of 3,872 without them
- **Glowfen's water is black and its light glows far out.** Mist lies on its land, its verges and its cliffs as in the
  original. It costs at most 0.08 M more
- **Pine Hollow draws less that nobody sees.** A tree has a coarser crown inside its full one, which its own shader hides up
  to a distance. Now such a crown isn't drawn at all as long as it is hidden. In the wood that is 14.4 M of the card's clocks
  instead of 15.1 M, about half a millisecond for each picture, and the picture is the same
- **Pine Hollow's water runs on.** The longer the page was open, the slower the waterfall fell: worked out, it lost a third
  of its motion after half an hour and nine tenths after two hours. The river turned to fine grain where its way changes.
  The cure stood in the source and had never got into the zone's file. Now it is in: at second 1800 the waterfall moves as
  much as at minute 1, and the river looks as it did then. At the
  river that takes 0.60 M fewer of the card's clocks (9.73 to 9.14). Right in front of the waterfall it takes 0.16 M more
  (12.31 to 12.46), a tenth of a millisecond
- **Trunks, rocks and houses hide what stands behind them,** in the same picture and not one later. In the wood that takes
  off another 0.9 to 1.2 M of the card's clocks. Where it saves too little it turns itself off, and phones go without it.
  [? the price of all ten zones against 44.1]
- **You can climb walls** that [? which ones, how many climbs, how many go right]
- **A phone that never stopped loading comes to rest.** Where a zone's pictures found no room in a small phone's memory, the
  page went on asking for them. Now it shows them a little less sharp and says that it is done. In the 24 places of the
  test the arrival ends within 5 seconds of the last load. [? tried on the built page at a phone's size]
- **Far land in Sky Reach is finer on a phone.** Where a small phone's memory is full, land was shown too coarse in 68 of
  29,184 views over all ten zones, and now it is in 15, all in Sky Reach. Too coarse means at less than 60 % of the distances
  it should have. Models give way a little for it, never below half of theirs. This is counted without the card, standing
  still after a jump. Whoever stops out of full flight there can still get land that is too coarse, in 8 of 96 views tried,
  and it stays so until they move. The cause is known, and the cure is for 46
- **Whoever chooses another hero becomes them, also among others.** With people of other kinds near, the new hero came only
  after 12 to 24 seconds, sometimes not for over a minute. Now it takes under 2.4
- **Boats and swimmers ride Driftwood's waves.** They used to stay at the height of the still sea while the waves went
  through them. How far off that ends stands under the known faults
- **A slow graphics card may load in peace.** Whoever's card took long over a shader had the page load itself again, up to
  three times, and then read that the card was lost. Now it only does so after a minute in which nothing moved at all, and
  the next page says why
- **Rook's scarf** no longer stands straight up over his head in every jump
- **A zone by anybody can't trip Firefox or the Mac app any more** over the way our page switched off what a zone doesn't use.
  They refused some shaders that are right. All ten zones were fine in 44 already; this is for those to come

## In the world

- Four zones have new files: the Village (27.0 MB, before 25.4), Signal Dunes (42.0, before 41.9), Pine Hollow (38.9) and
  Glowfen (3.0), both as large as before. The other six are 44.1's byte for byte
- Two pits at the village's outer hills, up to 7 m deep and hard to get out of, are filled. In 1,800 walks 43 end in a hole
  there instead of 61
- Rook's file is new, exactly as large as the old one: only his jump and his fall differ
- The files of the world end in `-45`. 44.1's names stay online for one release

## How it was checked

- [? tests in Rust and in TypeScript, how many]
- All [? 199] shaders of the page and its ten zones pass naga 30.0.0 and 31.0.1, which is how Firefox and the Mac app read
  them, and Chrome's own reader takes all [? 134] texts of the zones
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
- [? stays only if a run without the measuring shows it too] The page's memory grows while it draws: by about 3 MB a minute at 120 pictures a second. No run was longer than ten
  minutes at that speed, so nobody knows how far it goes. It isn't new in 45: ten minutes each in the same run gave 2.9 to
  3.3 MB a minute for 44.1 and 3.1 for 45, give or take 0.2 to 0.5. It was only measured in Sky Reach, and with the
  measuring attached, which may itself be part of it
- Firefox gets no graphics card in our tests, so nobody has seen the page there
