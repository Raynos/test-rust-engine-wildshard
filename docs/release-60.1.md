# Release 60.1

Built and checked on 29 December 2026, not yet online.

The city opens in parts, music takes less memory on computers, and nobody hangs for good on two climbs any more, on top of [release 60](release-60.md).

## New for players

- **Nobody hangs for good any more** when climbing with a sideways key held at two places: the ladder at the stair's rail in Brasscap and a wall in Nalati on the way down
- **Music takes less memory on computers:** it is unpacked while it plays, as on phones, at most 8 seconds ahead. Reckoned 5 MB instead of 24 to 31 for a piece; what it saves in the whole game isn't measured
- **A large zone opens in parts:** the city takes 29.1 MB in the program that loads it and keeps 9.6, where an earlier release took 46.7 and kept 12.0

## Loading again

- Only the page. No file of the world changes, and nothing gets heavier

## Going online

- The people's server is started anew, together with the page: both reckon the climbing. **Whoever has 60 open is asked to load the page again** and comes back to the same spot
- The way back is 60, page and server together

## Known

- **Click on the map in seven of the small zones:** the world still holds the drawing of the cook before, so one may land a few metres beside. The next world brings the new one.
- **The seventeen small zones have no residents and no voices yet**
- **They have the world's sky and haze,** not the night or the storm that some of them were built for
- **The graphics process needs more memory than with 59,** and not only in Pine Hollow: there about 400 MB (measured with 58), on the way into Nine Dragon City 600 to 1,300 MB at the highest, and in the city 372 MB at rest. A cure was built and held back: over the small zones it had the graphics card draw three to four times as many triangles, and the Night Market fell from 135 to 114 FPS. It comes back once it leaves those places as they are
- **Four places in Pine Hollow aren't whole yet** and get closed when the zone is next built: the large hole in Glimmer's cave, which is an old one, the hall's end wall from far off, and small gaps at the deep lift and the foundry
- **The fish hall's ropes aren't visible from the south**
- **The computer's own riders still go into deep water,** as with 58: in Mossgate into the village pond, where a horse stops. The cure isn't ready: with it, bots stood stuck in a pool of Pine Hollow
- **On phones with the smallest store** two chandeliers and five wall lamps over the stair between hall and market in Pine Hollow's mines can be missing for a while, perhaps for good; how much hasn't been measured. In return the hall's far wall is there again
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
- **After a fast flight through the city detail can stay coarse for a while**
- **On the roofs of Brasscap's front and tower** people can still get stuck behind the washing

## For those who work on it

- `?passes=0` turns the two passes off for one page. `?music=0` lets a computer unpack each piece of music as a whole, as before
- A zone can say how fast its lamps fade (`lampFade`). Pine Hollow's source says it, its file online doesn't yet, so nothing changes there
- The kit warns of what moves, is marked solid and stands in no list of what carries people

## How it was checked

As Jake wished on 28 December: five minutes before the release, the rest is mended forward.

- **Smoke** with the very page, server and world that go online. By the menu into the game in Chrome (in after 24.0 s, 60 pictures a second) and in Safari (26.3 s, 58), without an error; two players see each other and one is alone again when the other goes
- **Pictures** of the ten zones and three small ones in high graphics beside those of 60: the 13 look the same, and no difference above the counting threshold. The city market had not quite settled when its picture was taken
- **Music** in the real page: it plays at the start in the Village, and after the border the piece of Nalati plays. Both were unpacked in parts, none as a whole, no error
- **Tests:** 1,432 Rust tests green, none failed, 12 left out. They ran on this page with the memory cure still in it; without it they were not run again
- **Climbing** by its own count before and after the cure, with the same starts: the ladder in Brasscap 2 of 2,196 tries hung, now none; the wall in Nalati 5 of 55 downwards, now none. All 28 ladders and walls, 72,424 tries: 6 hang, the same 6 as before
- **Weight:** 797.3 MB for computers, 629.0 MB for phones, 905.9 MB all files together, as online

## Not run before the release

- Nothing was looked at on a phone
- The music in Firefox and on a real phone
- What the city's opening in parts saves, as measured in the page: the numbers above are from a count of the program's own
- Long walks, the page in every browser and size, who comes back after 60, the Mac app
