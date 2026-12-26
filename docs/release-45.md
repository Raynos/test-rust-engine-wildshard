# Release 45

Online since 26 December 2026, 07:09.

The village, Signal Dunes and Glowfen look more like their originals, Pine Hollow's water no longer slows down, and boats and
swimmers ride the waves.

## In

- **The village looks more like its trailer.** Barrel, baskets and bench stand where the trailer has them at all 13 houses.
  The straws under the eaves throw their fine shade on the walls. Five hoverboards have the shape of the hero's own, and
  none floats over the crossroads any more. No grass stands in the beds by the trailer's path. It costs 0.22 M more of the
  card's clocks. What still differs from the trailer:
  our oaks and lindens have fewer and larger leaves, the thin lawns show less bare earth, and the tall meadow ends in an edge
  at about 35 m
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
  The finished page was held against 44.1's in the four changed zones, near and far, two pairs each: the dearest is Glowfen from afar with
  0.10 M more in one pair and nothing more in the other, and Pine Hollow in the wood takes 4.3 to 4.4 M fewer. Some of these pairs were
  disturbed by other work on the computer. Sky Reach and Mossgate cost no more on the page before the last one. Brasscap, Cratefall,
  Nalati and Driftwood have no clean pair on a page of 45: in the trial of this change alone they took at most 0.14 M more
- **At a climbing wall, whoever presses to a side gets past a ledge and keeps their hold.** On `eyrie-3` in Nalati, pressing
  back in 11 directions, 57 of 165 fell more than 7 m before, and now none does. That was counted without the page, by the
  walker alone. On the finished page 4 of 12 tries with the keys fell on 44.1 and none on 45. What still goes wrong at walls
  and ladders stands under the known faults
- **A phone that never stopped loading comes to rest.** Where a zone's pictures found no room in a small phone's memory, the
  page went on asking for them. Now it shows them a little less sharp and says that it is done. In the 24 places of the
  test the arrival ends within 5 seconds of the last load. On the finished page at a phone's
  size and memory, in the corner of Driftwood where 44.1 never came to rest, 45 loaded nothing more after 7 seconds. That was
  in Chrome on a Mac, not on a real phone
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
- 44.1 stays complete in the release `online-44.1`

## How it was checked

- All tests are green on the page's own commit: 1,157 in Rust, 54 more on the graphics card and 543 in TypeScript. A second count
  shows that every test in the source ran
- Three people in Driftwood, on the finished page with its own server: on foot, on mounts, in the water, in a boat, on the
  lift and with crates, all 21 points right. Sailing past a swimmer wasn't tried
- All 323 shaders of the page and its ten zones pass naga 30.0.0 and 31.0.1, which is how Firefox and the Mac app read
  them, and Chrome's own reader takes all 258 texts of the zones
- Walks: 1,800 in each of the ten zones, with the same dice on 44's walker and files and on 45's. No zone is worse
  beyond chance. In Signal Dunes one walker more is held for a while in a hollow that is the same in 44, and F frees them
- Pictures on the graphics card, one near and one far in each of the ten zones, beside 44.1's: no zone was refused, and the page
  never opened itself again. The four changed zones were looked at beside 44.1, and from afar beside the original too. In the
  other six only what moves by itself differs. Pine Hollow draws 3.1 million triangles near by instead of 4.4, and nothing is
  missing. That was looked at from one near and one far place only
- The four changed zones in Safari's engine, near and far, at a laptop's size and at a phone's, upright and on its side: 24
  pictures beside 44.1's, nothing missing and no error. This ran on a Mac
- Every zone as two of its neighbours see it, once in a small window: 20 views beside 44.1's, nothing missing
- From 44.1 to 45 in Chrome and in Safari's engine, three ways each: first 44.1 and then 45, 45 while 44.1 is still open, and
  with only half of the new zones there. Every time one could fly, and no fault came up
- Played for 113 seconds on the finished page, in Chrome on the graphics card, from an empty store on a slowed line: flying and
  walking in the Village, by the map to Signal Dunes, climbing in Cratefall, Glowfen on foot, Pine Hollow's river, and
  a boat, swimming and changing heroes in Driftwood. All 5,146 requests were answered, none of 5,005 pictures was lost, and
  nothing was missing in the 120 that were looked at
- No real phone was used

## Known faults

- Those of [release 44](release-44.md), except these, which are cured: the ledge at the climbing wall `eyrie-3`, barrel, bench and
  the straw's shadow in front of the big house, and the loose board at the crossroads. Whether the two places at the foot of the
  village's outer hills are among the pits that were filled hasn't been tried
- Four of Brasscap's ladders (`tower`, `walk_1`, `walk_4`, `chimney_1`) can hold whoever takes hold of them out of the air. On
  Nalati's `snow-1` and `snow-3` one key held can lead over the top, down the next wall and up again without an end. At the end
  of Nalati's six walls, whoever presses only sideways gets no further; any other key frees them. 46 cures the first two
- On a very slow computer the page can open itself again in flight, as in 44: after about 5 seconds without a new picture it takes the
  graphics card for lost. Seen twice in two tries with the processor drawing on a busy Mac. While it loads it now waits a minute
- In Driftwood's camp, whoever walks out from under the red awning towards the fire still stops dead. Walking west leads out
- In Driftwood, boats and swimmers go up and down with the waves only near by: other people's boats up to about 29 m
  away, other swimmers up to about 15 m, and of all of them the three nearest. Further out they stay at the height of the
  still sea, as in 44. Every tab has its own waves: each shows everybody on the waves that it draws, so two people don't
  see the same wave at the same moment
- In Driftwood, whoever dives to the bottom at the shore by the Trench's edge can get caught under the shore. Press F to
  fly out; on a phone tap WALK, which flies too. 44.1 has it too, and 46 cures it
- In the desert there's a hollow at the foot of a rock where you may need F to get out
- On a trip to Signal Dunes by the map, the picture shown until one arrives is still 44.1's, with dark palms and houses. So the
  light jumps on arrival
- Signal Dunes' cliffs are smooth from afar, without the beds and cracks of the original. They come in 46 at the earliest
- Against the original, Glowfen's mushrooms don't show in the water, its wide green haze is weaker, and the zones around it
  shine as if it were day. In Pine Hollow the hole in the floor is still too black, and from afar the boughs are too dark. Both
  zones were so in 44.1 too
- The page keeps a record of its last pictures, which takes up to 25 MB in the first 18 minutes and then stops. 44.1 has it
  too. In 46 it gets much smaller
- Firefox gets no graphics card in our tests, so nobody has seen the page there
