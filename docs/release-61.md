# Release 61

Built and checked on 30 December 2026, not yet online.

A small one: the loading screen says what it really waits for.

## New for players

- **The loading screen tells the truth.** Files that are already on your device count as here, a time is only shown while something really comes over the line, and it says how many of the graphics are still to be prepared
- **The game waits until its graphics are ready.** The first start after a release can take longer on an iPhone, by our count about a minute after the download. The loading screen says how many are still missing

## Loading again

- The page alone. Loaded in all: a computer 796.8 MB, a phone 627.6, all files 905.4, as before
- No shader changes, not one of the about 208 that a phone draws with in low graphics. Whoever has started 60.9 on this device already doesn't wait for them again

## Going online

- Only the page changes. The people's server stays the one of 60.9, and whoever has 60.9 open can go on playing
- The way back is 60.9's page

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
- **On phones the waterfall in Pine Hollow** loses its upper part from about 30 m away and is almost gone at 45 m. It was so in the releases before as well. A cure is written, not yet tested

## How it was checked

As Jake wished on 28 December: five minutes before the release, the rest is mended forward.

- **The loading screen:** nine new cases of what is stored, what comes over the line and what is still being prepared, green with this page; eight of them are red with the page before
- **Walking:** on foot, 100 chance walks in each of the 27 zones with this release's walker on this world. In 26 nobody stays stuck; in Mosslight Ruins the fallen column still holds people, as with 60.9
- **Smoke** with the very page and world that go online, beside 60.9's server, which stays. By the menu into the game in Chrome (in after 25.9 s, 60 pictures a second; 60.9 took 28.8) and in Safari (25.7 s, 58; 60.9 took 25.2), one visit each over a line of 200 Mbit/s, without an error. Nearly all of that is the files, and what comes after them takes no longer than with 60.9. Two players see each other and one is alone again when the other goes; music plays at the start and after a border
- **Pictures** of thirteen places in high graphics beside those of 60.9: the same
- **Tests:** the client's own on this very code, compiled anew: 593 green. 3 count as red because they didn't run, the same three as in 60.9's code: two need zones' files, and one compares with two numbers that nobody has written down yet
- **The shader kit's own tests:** all 335 green on this very code. The one for the zones' music was left out at first, for want of the music, and was run by itself afterwards. The check in Chrome that failed with 60.9 is green

## Not run before the release

- **This page on a real phone** at all; so the minute above is reckoned and not measured. 60.9 was: on an iPhone 13 its first start took 12 s and one was in the game 3 s after the tap, never under 35 pictures a second, 887 MB at most. 60.8's first start took 42.7 s there
- All other Rust tests and the TypeScript tests on this code
- **Tests that skip themselves:** in 15 test files, among them those of the menu, the loading in Safari's engine, the roads, the SDK's packing and the people's server, single tests are left out when something is missing on the computer, such as a browser or a built world, and end green all the same. That was found by reading. From now on a test that is left out counts as failed
- **What Safari draws:** the test's picture there shows the buttons and the map, the game behind them stays black in it, as in the tests of the releases before. Only its speed, its loading and that no error came are checked
- Memory beside 60.9, long walks, the page in every browser and size, the Mac app
