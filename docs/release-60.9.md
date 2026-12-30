# Release 60.9

Online since 30 December 2026, 04:15.

A small one: the hoverboard in Cratefall, and brighter lamps in Pine Hollow.

## New for players

- In Cratefall the hoverboard no longer gets pushed off the platforms that circle.
- **The market in Pine Hollow's pit is brighter,** as it is in its room: its lamps reach further

## Loading again

- The page, and two small texts of the world. Loaded in all: a computer 796.8 MB, a phone 627.6, all files 905.4, as before

## Going online

- The people's server is started anew, together with the page. **Whoever has 60.8 open is asked to load the page again** and comes back to the same spot
- The way back is 60.8, page, server and world together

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
- On Cratefall's two rope bridges the hoverboard no longer gets flung into the air. If you get on facing the side ropes and stand still, it now ends up lying across them more often, about one time in five. Any key gets you off.
- In Mosslight Ruins you can get stuck inside a fallen column. Press F to fly out.
- On phones, big things can be missing from about 100 m away, such as two sections of the tower on Driftwood's island and trees in Nalati. The cause is found, the cure comes next.
- The shader kit's own check in Chrome fails on this code: it still draws with the engine's old places. That is the check's fault and nothing players see; it's mended with 61.

## How it was checked

As Jake wished on 28 December: five minutes before the release, the rest is mended forward.

- **The hoverboard:** 640 counted rides on Cratefall's circling platforms, 9 went wrong with 60.8's rider and none with this one. On foot 3,477 rides end at the same millimetre as before. On all 61 lifts, 3,195 rides with each rider: 15 falls with 60.8's, 7 with this one, all 7 on the two lifts in Sky Reach and there with 60.8 as well. On Cratefall's two rope bridges, facing the side ropes, 807 rides with each: 60.8's rider was flung more than 3 m up in 67, this one in none; the board ended across the ropes in 73 with 60.8's and in 165 with this one. Every one gets free with any key; with the back key the longest took 0.13 s more than with 60.8. The other lifts were counted facing one way only. On still ground nothing changed in 26 zones; the city wasn't counted, nothing there carries anybody
- **Pine Hollow's lamps:** in the pit the picture had 0.71 to 0.81 of the room's brightness and has 0.92 to 1.07 now. A picture takes as long as before: 6.07 ms at the market, 6.28 at the floor, five rounds by turns
- **Walking:** on foot, 100 chance walks in each of the 27 zones with this walker on this world. In 26 nobody stays stuck, Cratefall and Pine Hollow among them. In Mosslight Ruins one does, at the fallen column, exactly as with 60.8
- **Smoke** with the very page, server and world that go online. By the menu into the game in Chrome (in after 28.8 s, 60 pictures a second) and in Safari (25.2 s, 58), without an error; two players see each other and one is alone again when the other goes; music plays at the start and after a border
- **Pictures** of thirteen places in high graphics beside those of 60.8: the same. Two places in Pine Hollow's pit, taken with both releases: the market 29 % and the floor 30 % brighter on average, nothing else differs to the eye
- **Tests:** the physics' on this very change, 294 passed, none failed. No other line of the engine is new since 60.8

## Not run before the release

- **This page on a real phone** at all
- All other Rust tests and the TypeScript tests on this code
- **What Safari draws:** the test's picture there shows the buttons and the map, the game behind them stays black in it, as in the tests of the releases before. Only its speed, its loading and that no error came are checked
- Memory beside 60.8, long walks, the page in every browser and size, the Mac app
- Whether low graphics on a phone show Pine Hollow's brighter lamps as well
