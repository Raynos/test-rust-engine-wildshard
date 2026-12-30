# Release 60.8

Built and checked on 29 December 2026, not yet online.

Whoever opens the game from a link inside X, Instagram or another app hears at once how to get into it.

## New for players

- **Links opened inside another app:** X, Instagram, Facebook and others open links in a window of their own, where the game can't run. People got stuck there and read that private windows were the trouble. Now the page says at once that this is the app's window, and shows the way to the real browser
- Nothing else changes. Whoever already plays in a browser sees no difference

## Loading again

- Only the two small first pages. Loaded in all: a computer 796.8 MB, a phone 627.6, all files 905.4, as with 60.7. Inside another app nothing of the game is loaded any more

## Going online

- Engine, world and server are those of [60.7](release-60.7.md). Our server starts again once, since it hands out our own page: **whoever is playing reads "Server restarting" for a moment** and is back at the same spot by themselves, without loading again
- The way back is 60.7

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

## How it was checked

As Jake wished on 28 December: five minutes before the release, the rest is mended forward.

- **The new screen,** nine first visits with an empty profile, served as GitHub does it. X and an unnamed app, on iPhone and on Android: it stood there after 0.8 to 4.0 s, and nothing of the game was asked for. Safari on an iPhone, Chrome on Android and on a computer, and Safari and Chrome once more on a slow line (1 Mbit/s, 300 ms): never there, looked at in every picture until the world had begun to load
- **Smoke** with the very pages, server and world that go online. By the menu into the game in Chrome (in after 28.4 s, 60 pictures a second) and in Safari (25.0 s, 58), without an error; two players see each other and one is alone again when the other goes; music plays at the start and after a border
- **Pictures** of thirteen places in high graphics beside those of 60.7: the same
- **Tests:** the new screen's own, 49 of 49, and after a last change to how one line breaks 19 of them again; six test files of the page's tools on this release's own code, 50 of 50

## Not run before the release

- **A real phone and the real X app:** their windows were only acted, by their name and by what they lack
- How long "Server restarting" stands there wasn't measured; the page dials again after a second
- Rust's tests: no line of Rust has changed since 60.7
- Memory, long walks, the page in every browser and size, the Mac app
