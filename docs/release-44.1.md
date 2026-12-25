# Release 44.1

Driftwood costs the graphics card much less. Nothing else is new: the page is [44's](release-44.md), and so are the nine
other zones, all heroes and the music.

## In

- **Driftwood's ground is cheaper to draw.** Measured on the test Mac's graphics card at 2938 x 1670, three pairs of 44 and
  44.1 at each place, all of them clean:

  | Place                 | 44, clocks | 44.1, clocks | Time, about    |
  |-----------------------|-----------:|-------------:|----------------|
  | The camp, the dearest |     18.7 M |      10.15 M | 12.6 to 6.9 ms |
  | The zone's start      |     15.2 M |       8.85 M | 10.1 to 5.9 ms |

  120 pictures a second leave 8.3 ms for each, so on that card both places are now under it
- What changed are the words of five of its shaders: `land`, `bed`, `floor`, `built_sea` and `plant_sea`
  - They look at a picture only where it shows
  - The sand's fine noise, which was looked up five times for every pixel, is now worked out from the same numbers
- The ripples in the sand of the south-west beach lie a few pixels to the side of where they lay, and look the same

## In the world

- Driftwood's file is 44's with these words and nothing else: compared part by part, every shape, every place and every
  picture is the same, byte for byte. So everything counted on 44's file about walks, climbs, rides and water still holds
- The files of the world end in `-441`. 44's names stay online for one release, all but Driftwood's own table, which wouldn't
  fit the new file. 16 small files get the new name, 4.5 MB in all, though only four of them have other bytes: a page asks
  for all of them with one ending. Whoever comes back loads them again as they are needed

## How it was checked

- All 195 shaders of the page and its ten zones pass naga 30.0.0 and 31.0.1, which is how Firefox and the Mac app read them
- Pictures at the camp, near and far, beside 44's, in Chrome and in Safari's engine: no difference to see and no error. On a
  piece of plain sand the two differ by 0.6 of 255 on average and by 10 at most, the same in both
- Filmed for 10 s walking over the sand and 10 s looking far over it, beside 44: the picture flickers no more than it did.
  Walking, 103.7 of 1,000 pixels jump there and back on both; looking far, 59.1 on 44 and 58.9 now
- From 44 to 44.1 at the same address, in Chrome and in Safari's engine, three ways each: coming back later, with the old
  page still open beside the new one, and with files of both. Everybody flies, walks and meets people, with no fault
- Somebody played Driftwood for two minutes on these files: no page error, and the ground was never missing. Eleven pictures
  from the same spots were laid over 44's, from the near sand to the long view: no stripe, no edge and no seam at the grass
  or the wet sand. On sand, at three spots, the picture flickers as little as on 44 when the camera moves a tiny step
- No real phone was used

## Known faults

- Those of [release 44](release-44.md)
- Firefox hasn't drawn the new sand yet: only naga, which reads the shaders for it, has said yes
- In Driftwood's camp, whoever walks out from under the red awning towards the fire stops dead with nothing to see in front.
  Walking west leads out, and nobody stays stuck: 120 of 120 walks got away within 8 seconds. It was so in 44 too
