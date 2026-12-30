# Release 61.1

Built and checked on 30 December 2026, not yet online.

A small one: a loading screen that says more clearly what it waits for.

## New for players

- **The loading screen** says what it's really waiting for, and shows the time left sooner. Where nothing can be saved, such as in a private tab, it says that the world loads as you play

## Loading again

- The page alone. Loaded in all: a computer 796.8 MB, a phone 627.6, all files 905.4, as before
- No shader changes, not one of the about 208 that a phone draws with in low graphics. Whoever has started 61 on this device already doesn't wait for them again

## Going online

- Only the page changes. The people's server stays the one of 60.9, and whoever has 61 open can go on playing
- The way back is 61's page

## Known

- **Names over heads and the "E" hints in Nine Dragon City** get coarser along with the picture where the market is fullest. A cure is built, not yet proven
- **One of the residents' places in Sky Reach,** at the east gate, still can't be reached
- **The city's railings are solid on computers only.** The phones' city stays as it is, so one can still run through its railings there
- **On phones and small computers 41 drawn pieces of floor in the city don't hold a person,** counted anew today. One spot lies on a main way, between The Dyers Hall and The Tower Stair, the others 3 to 8 m off
- **The Village's far meadows** are still too yellow. On phones in low graphics a few thin posts of the fence at its vegetable bed show from above
- **Signal Dunes' tallest tower:** from beyond about 10 km its tip stands 20 m above its body, on phones
- **The seventeen small zones have no residents and no voices yet**
- **They have the world's sky and haze,** not the night or the storm that some of them were built for
- **The graphics process needs more memory than with 59,** and not only in Pine Hollow: there about 400 MB (measured with 58), on the way into Nine Dragon City 600 to 1,300 MB at the highest, and in the city 372 MB at rest. A cure was built and held back: over the small zones it had the graphics card draw three to four times as many triangles, and the Night Market fell from 135 to 114 FPS. It comes back once it leaves those places as they are
- **Four places in Pine Hollow aren't whole yet** and get closed when the zone is next built: the large hole in Glimmer's cave, which is an old one, the hall's end wall from far off, and small gaps at the deep lift and the foundry
- **The fish hall's ropes aren't visible from the south**
- **On phones with the smallest store** two chandeliers and five wall lamps over the stair between hall and market in Pine Hollow's mines can be missing for a while, perhaps for good; how much hasn't been measured. In return the hall's far wall is there again
- **The far towers of Nine Dragon fade to their painted colours between 700 and 1,100 m,** the round one in the middle too. Their windows go with it
- **Some large buildings of the city still vanish from afar**
- **In the river bed below the city** one can't climb out by oneself; whoever tries is led out after a while
- **In a very fast flight through the city,** about 90 m a second, a row of houses can vanish for a moment. It was already so with 58; the cause isn't known yet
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
- **At the city's south border,** near its chute, two of 80 walks that press against it on purpose still fall out of the world (60.4: four), and one roof there has no way down
- **Nine Dragon City's houses still come late from afar,** as in 60.4; its better outlines are being checked
- **Two of Brasscap's ways end at the shooting booth's painted wall,** which is solid in the original too; one gets round both ends
- On two lifts in Sky Reach the hoverboard can still slide off.
- In Mosslight Ruins you can get stuck inside a fallen column. Press F to fly out.
- On phones, big things can be missing from about 100 m away, such as two sections of the tower on Driftwood's island and trees in Nalati. The cause is found, the cure comes next.
- **On phones the waterfall in Pine Hollow** loses its upper part from about 30 m away and is almost gone at 45 m. It was so in the releases before as well. A cure is written, not yet tested
- On Cratefall's two rope bridges, if you get on the hoverboard facing the side ropes and press nothing, it ends up lying across them in 23 of 100 rides; before 60.9 it was 15, and 5 of 100 were flung 3 m into the air, which is over. Any key gets you off.
- Whoever flies into the middle of Sky Harbor and lets go can hang in the air there, and from the gondola's roof one can get into the airship's hull and not come out on foot. If you get caught in the airship: with noclip on, as the game starts, press F, fly out sideways for a few seconds, and press F again. Pressing F twice on the spot doesn't help.
- **On phones chimney smoke** still has a hard white ribbon in it. That is another fault than the waterfall's
- Computers with less than 8 GB of memory still get the simpler city. The full one that we announced in release 55 doesn't fit there yet; we're working on it.
- The Mac app doesn't start at the moment.

## How it was checked

As Jake wished on 28 December: five minutes before the release, the rest is mended forward.

- **The loading screen and the menu:** all 138 page tests about them green on this very code, in Chrome without a window and with stand-ins for the engine, none left out
- **Walking:** on foot, 100 chance walks in each of the 27 zones with this release's walker on this world. In 26 nobody stays stuck; in Mosslight Ruins the fallen column still holds people, as with 60.9
- **Smoke** with the very page and world that go online, beside 60.9's server, which stays. By the menu into the game in Chrome (in after 27.6 s, 60 pictures a second), in Safari as a phone (26.3 s, 58) and in Safari as a Mac (27.8 s, 58), one visit each over a line of 200 Mbit/s, without an error. Two players see each other, and one is alone again when the other goes. The Mac app doesn't start, which is known
- **Pictures** of thirteen places in high graphics, looked at and compared with those of 61: the same. On average eleven differ by 0.0 %, the Village by 0.1 % and Sky Reach by 1.3 %
- **A real iPhone** 13, over a test address, with a build that has this loading screen and one more change that isn't going out yet: two long visits without a crash, a reload or a frozen picture. This very page hasn't been on a real phone
- **Loaded a second time:** in Chrome as a computer, with the world already stored, then a card and PLAY 0.3 s later: one stands in the chosen zone, without an error. That visit was made with the build that has one more change, not with this very page
- **When the server asks to slow down:** one visit in Chrome in which it refused 37 of 3,393 requests. The page paused twice and went on by itself; one was in after 185 s. Also made with the build that has one more change, not with this very page
- **Tests:** the client's and the Mac app's on this very code, compiled anew: 645 green, among them one that drops walkers in all 27 zones and one that compares what a phone asks for to the byte. Tests that need more than that are named below
- **The shader kit's own tests:** all 335 green on this very code

## Not run before the release

- All other Rust tests and the TypeScript tests on this code
- Long walks, the page in every browser and size
- **The Mac app in play:** it doesn't start
- **Known red for longer, not made worse here:** two Rust tests that are left out on purpose. A look that is no longer chosen stays until its room is needed, and somebody who rides down a column of discs isn't kept on it to the end; no zone has such a column. A third one, red since 60.7, was only found today: one word in a comment of the engine names a zone, which our own rule forbids. The correction comes with the next build
