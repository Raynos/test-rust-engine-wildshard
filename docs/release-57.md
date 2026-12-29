# Release 57

Online since 29 December 2026, 03:24.

Mossgate's rope bridges can be crossed, Brasscap has its evening sun again, and nobody gets stuck any more at one place between the Village's rocks, on top of [release 56.1](release-56.1.md).

## New for players

- **After a jump by the menu nobody is let go before the lamps are lit.** In one film the paving of Nine Dragon City had been dark at first; on a quick line this was hardly ever seen
- **At one place between the Village's rocks people no longer get stuck.** Of the same 400 walks there 26 got stuck before, and none do now
- **At a border the hard shadows change softly** and no longer in one single picture
- **Brasscap has its evening sun again**
- **One can stand in the boat on Windfall's pond in Sky Reach.** Before, one sank through its deck
- **Nine Dragon City from outside:** the outer houses and the foot of the wall are as dark as the city behind them, the yellow squares on the rock are gone, the river is bluer, and some more far walls show their windows
- **The city is asked for earlier at the start**
- **Mossgate on phones and in low graphics:** the blue spikes at the arrival have small bells in place of giant petals, and the stone pillars at the root lift show their joints
- **Both rope bridges of Mossgate's Canopy Walk can be crossed.** Thin ropes above them had stopped everybody

## Loading again

- The lists of the whole world, Nine Dragon City on computers (225 MB) and Mossgate (51 MB)
- Phones load Mossgate anew, but not the city

## Going online

- The people's server is built anew. Page and server go out together, for both know the new way out between rocks
- The server goes first and the page right after it. Whoever still has 56.1 open is told that the server is updating and gets the new page
- The way back is 56.1, page, server and world together

## Known

- **The round tower in the middle of Nine Dragon has no windows from about 900 m on.** Up to 700 m, and so from the ground in Signal Dunes, all towers have theirs, as seen in pictures after the release
- **Some large buildings of the city still vanish from afar;** that comes with 58
- **From about 1,100 m on the city's outer wall is as pale as before,** and turns dark as one comes nearer, down to 700 m
- **The first journey into the city by the menu still takes 6 to 10 seconds** until one can walk
- **After a jump the market's people can come a little late**
- **The city's phone file is the one of 55:** nothing of the new evening light is in it
- **From 340 m on some of the city's lit squares lie on beams and on the temple**
- **White flecks on Cratefall's lake on phones** are still there
- **Steep gullies can still hold somebody for some seconds,** one chance walk in twenty in the Village; that comes with 58
- **On computers with little graphics memory Nine Dragon City stays the plainer one**
- **On computers with a middling amount of graphics memory a large shadow beside the city's arrival square is missing.** What throws it stands 157 m off and is let go at 143 m. Seen after the release, by the code it was so in 56.1 too
- **In the woods of Pine Hollow the browser takes about 0.5 GB more than with 56.1:** 5.4 GB instead of 4.9, the middle of three visits each. At the start and in the Night Market there is no clear difference. Measured after the release; 0.1 GB of it is explained, the rest is being looked for
- **The Mac app doesn't compile from this release's sources:** one comparison in crates/gpu/src/timers.rs is unknown there. The cure comes right after

## For those who work on it

- **834 lamps a zone** in place of 255, and room for 82 shaders of zones at once in place of 80. Shaders get their seats by how far away they draw. By reading and by tests, not looked for in pictures
- `routes` swims where a zone has water. Before, whoever's way led through the sea counted as fallen off
- With another build's start table a page opens all ten zones at once and says "SLOW START" only in its log. Make world.kinds with the same build's `tables`
- **The world in two passes sleeps in this release** ([two-passes.md](two-passes.md)): `?passes=1` turns it on for one visit. It draws less of what stands behind other things, and holds more on the graphics card while it is on, about 370 MB as reckoned. It wakes up once that is weighed

## How it was checked

As Jake wished on 28 December: five minutes before the release, the rest is mended forward.

- A real first visit in Chrome and in Safari's engine, two players who see each other on the new server, and one look into each of the ten zones: green on this page, and the ten pictures were looked at.
  Eight differ from 56.1's in 0.05 % of the pixels, Mossgate's in 0.09 and Brasscap's in 16, from its evening sun
- The tests of the page and the drawing on exactly this page, those of the server, the ground, the people and the files' format on the same sources: all green
- The download by its sums: 728.1 MB for computers and 563.8 for phones, 0.03 more than 56.1 each. 90 files of the world are as online, 16 are new
- What the city costs the graphics card against 56.1's: 19.37 ms a picture against 19.45 in the fullest view from the air, 19.99 against 20.01 in the fullest street. One and two pairs only
- All 162 main ways of the city can be walked, and its people stand on the new file as on the old one
- The same 400 walks at one place between the Village's rocks, on the file that is online: 26 got stuck with 56.1's rules, none with these
- 2,400 chance walks of 15 s through the whole Village: 119 were held for some seconds and helped out, 121 with 56.1's rules, and nobody fell out of the world. 2,384 of them are the same to the bit
- The first jump into the city, six times each in turns, a fresh browser every time, on a busy Mac, 57 without its last changes: 56.1 took 6.8 to 10.0 s, half of them more than 8.7; 57 took 6.3 to 10.4 s, half of them more than 7.5. No slower, and too spread to say more
- Both rope bridges of Mossgate's Canopy Walk, walked on the solids: 34 of 34 get across, before 0 of 34

## Not run before the release

- Nothing was looked at on a phone
- The browser's memory
- Long walks, the page in every browser and size, who comes back after 56.1, the Mac app
