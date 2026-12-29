# Release 59.1

Built and checked on 29 December 2026, not yet online.

Pine Hollow draws faster on computers and keeps more of itself on phones, on top of [release 59](release-59.md).

## New for players

- **Faster in Pine Hollow's wood on computers with much graphics memory:** the world is drawn in two passes there, and the second one leaves out what the first one hides. On a Mac, looking over the wood, a picture took 9.8 ms instead of 11.5 (measured on 28 December with an earlier release)
- **Pine Hollow on phones:** the struts under the tree town's platforms are there from afar again, and so are the walls of the mines' cave round the market and the great hall's walls as seen from below

## Loading again

- The page, the lists of the whole world and Pine Hollow (44.7 MB). Nothing gets heavier

## Going online

- The people's server is started anew. Whoever has 59 open can stay
- The way back is 59, page, server and world together

## Known

- **While the world is drawn in two passes, the graphics process needs about 400 MB more** (measured in Pine Hollow's wood with 58: 2,681 against 2,278 MB, middle of three visits each). Jake knew of a cost of this size and said yes to it
- **Pine Hollow's shafts of sun are laid another way** where the two passes are on: a little less of them on what is near, a little more on what is far. In five looks towards the sun beside 59, one of them with strong shafts, no difference could be seen by eye. Somebody close by in front of the sun wasn't looked at. Nothing else in the picture is meant to change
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

## For those who work on it

- `?passes=0` turns the two passes off for one page, `?passes=2` has them everywhere

## How it was checked

As Jake wished on 28 December: five minutes before the release, the rest is mended forward.

- **Pine Hollow** by the zone's own team on two stores, and by a count of holes; its solid shapes are the same bytes as before, so nobody walks anywhere new. The detail of the ground at rest on the smallest store: finer in the camp and at the falls, coarser in the great hall (0.44 to 0.37), where the pair of pictures shows no difference
- **A first visit** on this Mac, from its own server: Chrome in after 25.3 s, Safari after 27.8 (24.8 and 26.9 with 59, one visit each), 60 and 58 pictures a second, nothing refused. Two people met, saw each other and wrote to each other. One picture in each of the ten zones, all looked at, no page error
- **Weight:** 728.8 MB for computers, 563.7 for phones, 841.0 in all, as online. 93 files are the same bytes as online, 11 are new: Pine Hollow's and the lists of the whole world
- **The page's memory at rest,** 20 minutes each in the Village and at the Night Market on a Mac, one visit each on 59's page: the page's process stood at 444.1 MB after 20 minutes and at 444.2 after two in the Village, at 542.9 and 549.7 in the market, each right after a clean-up. Between two clean-ups it climbs by 50 to 70 MB and then stays level

## Not run before the release

- Nothing was looked at on a phone
- The engine's own tests on this page. They were green on 59's page, and only the switch for the two passes differs
- The memory with the two passes on this page: the number above is from 58
- Long walks, the page in every browser and size, who comes back after 59, the Mac app
