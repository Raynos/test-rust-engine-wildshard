# Release 58

Built and checked on 29 December 2026, not yet online.

Horses get up stairs, and detail comes back where it had stayed coarse, on top of [release 57](release-57.md).

## New for players

- **Horses, camels, boars and elks get up stairs** of up to 50 degrees. They used to stop before the first step. Counted in the city, six tries at each of 388 flights: at 160 no horse got up before, now at 1
- **23 more people walk in eleven streets and squares of the city** (computers): along the river, in Hum Street, Sparrow Town, Lantern Terrace, Temple Street and others. Until now people walked only in the market, and one in Hum Street
- **On a journey by the menu the still picture really fades in.** It used to go black for a moment first. The other place begins to load while it fades, which makes the first journey into the city a few tenths of a second shorter
- **In the city some things at one's feet come sooner** while detail is still low. They had waited for pages that nobody asked for: up to 72 pictures in a calculation on the city's file, now 7
- **Detail comes back.** Where parts of a place arrived late, the picture could stay coarser than it needed to, even for somebody who stood still. Now it looks again whenever something has come
- **On computers with little graphics memory the picture comes to rest** also when the memory left over lies in pieces too small for what is still missing. Before, everything behind it had to wait

## Loading again

- The page, and on computers the city's people (4.6 MB, 0.28 more than before). No zone has changed

## Going online

- The people's server is built anew. Page and server go out together, for both know how a horse takes a step
- The server goes first and the page right after it. Whoever still has 57 open is told that the server is updating and gets the new page
- The way back is 57, page, server and the city's people file together

## Known

- **The far towers of Nine Dragon fade to their painted colours between 700 and 1,100 m,** the round one in the middle too. Their windows go with it
- **Some large buildings of the city still vanish from afar**
- **From about 1,100 m on the city's outer wall is as pale as before,** and turns dark as one comes nearer, down to 700 m
- **The first journey into the city by the menu still takes 6 to 10 seconds** until one can walk
- **After a jump the market's people can come a little late**
- **The city's phone file is the one of 55:** nothing of the new evening light is in it
- **From 340 m on some of the city's lit squares lie on beams and on the temple**
- **White flecks on Cratefall's lake on phones** are still there
- **Steep gullies can still hold somebody for some seconds,** one chance walk in twenty in the Village
- **On computers with little graphics memory Nine Dragon City stays the plainer one**
- **On computers with a middling amount of graphics memory a large shadow beside the city's arrival square is missing**
- **In Pine Hollow's wood the browser takes about 0.5 GB more than with 56.1,** as 57 already did. Middle of five visits each on a Mac: 4,860 MB with 56.1, 5,358 with 57. 58 is as heavy as 57
- **After a fast flight through the city detail can stay coarse for a while**

## For those who work on it

- **A zone made elsewhere comes into the world as one checked file, by one command**
- **The Mac app compiles again**
- The world in two passes still sleeps ([two-passes.md](two-passes.md)). Where it's turned on, it stays off for good once the graphics card has been lost
- The flight tool knows again what the loaders are asked

## How it was checked

As Jake wished on 28 December: five minutes before the release, the rest is mended forward.

- A real first visit in Chrome and in Safari's engine, two players who see each other on the new server, and one look into each of the ten zones: green on this page.
  Nine of the ten pictures differ from 57's in at most 0.07 % of the pixels, Sky Reach's in 1.05 %, where far trees and rocks stand in another detail
- The tests of the page and the drawing on exactly this page, those of the streamer, the ground and the server on the same sources: green
- One red test, without a word of code behind it: a comment in the cook names one of our zones, and none may. It's mended right after
- The download by its sums: 728.3 MB for computers, 0.28 more than 57, all of it the city's people; 563.8 for phones, as before. 96 of the world's files are as online
- The market's picture with the walkers in the city against 57's: 0.17 and 0.24 ms dearer in two pairs at the graphics card, on a busy Mac
- A boar rides up Mossgate's Long Stair in the page, and one walker was looked at in each of the eleven districts
- The first jump into the city, two each in turns, these parts on 57's state and not on the joined page, on a busy Mac: 6.4 and 7.1 s before, 6.1 and 6.5 with the early loading. Few jumps, so only "a few tenths". The fade was looked at in two films each
- **The browser's memory in Pine Hollow's wood,** two visits each by turns with 57 on a Mac, before the last joins: 57 took 4,981 and 5,395 MB, 58 took 5,341 and 5,033. On average the same; two visits don't show differences below about 360 MB

## Not run before the release

- Nothing was looked at on a phone
- The browser's memory in other places than Pine Hollow's wood
- Long walks, the page in every browser and size, who comes back after 57, the Mac app
