# Release 44.1

Driftwood costs the graphics card much less. Nothing else is new: the page is [44's](release-44.md), and so are the nine
other zones, all heroes and the music.

## In

- **Driftwood's ground is cheaper to draw.** At the camp, the dearest place in the world, a picture takes [? ms] instead of
  [? ms] on the test Mac's graphics card, and at the zone's start [? ms] instead of [? ms]. 120 pictures a second need 8.3
- What changed are the words of five of its shaders: `land`, `bed`, `floor`, `built_sea` and `plant_sea`
  - They look at a picture only where it shows
  - The sand's fine noise, which was looked up five times for every pixel, is now worked out from the same numbers

## In the world

- Driftwood's file is 44's with these words and nothing else: compared part by part, every shape, every place and every
  picture is the same, byte for byte. So everything counted on 44's file about walks, climbs, rides and water still holds
- The files of the world end in `-441`. 44's names stay online for one release. 16 small files get the new name, 4.5 MB in
  all, though only four of them have other bytes: a page asks for all of them with one ending. Whoever comes back loads
  them again as they are needed

## How it was checked

- All 195 shaders of the page and its ten zones pass naga 30.0.0 and 31.0.1, which is how Firefox and the Mac app read them
- [? pictures near and far beside 44's]
- [? film]
- [? from 44 to 44.1 in Chrome and Safari's engine]
- [? visit]
- No real phone was used

## Known faults

- Those of [release 44](release-44.md)
- [? what else]
