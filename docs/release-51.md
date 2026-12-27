# Release 51

Built and checked on 27 December 2026, not yet online.

One zone is new, Glowfen: 3 MB, with a floor and tables of its own. The other nine, all heroes but the manta, and the music are those of
[release 50](release-50.md), byte for byte.

## In

- **Whoever comes back loads only what is new.** Up to 50 the world's small files, the zones' tables and the pictures of floors ended in the
  release's number, so everybody loaded all of them again with each release, up to 25 MB, of which 3 were new in 50. Now a file whose bytes are
  online already keeps its name, and any other is called after its own bytes, such as `world-520917355.kinds`. Who comes from 50 has
  5.9 MB of the world to load again, 5.1 of them Glowfen, and once more two files of 0.34 MB whose bytes are the same: 50 never kept them.
  Coming from 50, an iPhone 13 loaded 10.8 MB in all at the first visit, 3.6 at the second and 0.03 at the third, fourth and fifth
- **Floors and the world's small files stay in the browser's store,** like the zones. An iPhone fetched 3.6 MB of floors again at every
  reload. Now it fetches them once more after the update, at the second visit, since at the first one 50's own worker is still in charge
- **One cause of a picture that stands still for good after a phone wakes up is gone.** With the numbers on, the page sends their picture to the
  drawing worker, and Safari may hand on an empty one while nobody sees the page. The worker fell over it and never drew again. It now looks at
  what has come before it takes it. There is a second cause, see below
- **The inhabitants come also where a browser refuses their script.** Then nobody came, for the whole visit. The page now starts it a second
  way at once, and says that nobody lives there only when both have failed
- **What the page had to load again at every visit.** Some files were asked for before the page's own worker was in charge, and were never kept.
  In the replay of a phone's visits 8.4 MB came again at every one; now they come once more after the update and then no more
- **The page notices when the browser has emptied its store.** The next visit says so in one report, and once the first zone is whole the page
  asks the browser to keep what it has. Firefox isn't asked, since it would put that question to the player
- **On a phone in Low PLAY comes** once all is there that the first view needs, and the rest loads in flight. In 49 and 50 it waited for the
  whole 392 MB. On an iPhone 13, with taps: with an empty store PLAY was ready after 5.9 s, with 5 of 392 MB; with a full one after 4.4 s
- **A mount under water: the manta.** H brings her in Driftwood's sea. She goes where her rider looks, at 15 m/s and at most 24, stops at rock,
  at the top and at the bed, and lets her rider go on alone in the shallows
- **Each zone says itself what it is:** its hero, its mounts, how its light is finished and what its meadows need. That stands in the zone's own
  TypeScript, and the engine names no zone for it any more. No zone has to be cooked again to change it
- **Water:** the camera stays 1 m under the still top, below the troughs of the waves. The board no longer sinks to the bed, and whoever
  leaves a sea by its lower end glides
- **E does what is nearest in front of one,** a person or a door
- **A zone may ask for more room for its own shader,** up to 12 groups of 1,600 steps, and has to give the reason. Without a word it stays at 8
  of 1,200
- **For the engine's makers:** `publish.sh` counts for each zone whether its textures fit sharp into the page's pools, on a computer and on an
  iPhone, and stops if one blurs. It stops too when the Mac app doesn't compile, or when page, engine, `world.traits` and people's server aren't
  of one commit
- **No shader is another.** All pipelines that the page has the card make were compared with those of 50 in all ten zones, 74 in Low as an
  iPhone and 215 in High on a Mac: each has the same text, constants and layout, so nobody waits for them again after the update. On the Mac 51
  made three more in that run. They are 50's too, which makes them on demand: two shadows of things with holes, and the height of the sea under
  somebody
- **Glowfen is held against its own list.** Before an upload `tools/whole` walks each finished zone and compares it with its source. It knew
  only zones with an easy-to-cross version, which Glowfen no longer has, and its list still went over the bridge that is gone with it. The
  ground of the finished file lies within 5 cm of the original's, and one wades across from border to border
- **New gates for every release:** H is pressed once in each zone, somebody has to walk in each zone and not only be there, all facts of the ten
  zones are laid beside those of the release before, and so are all shaders

## Online

- **Page and people's server speak a new version of their messages, 7.** Whoever still has a page of 50 open is told to load it again. Tried
  with 50's page on 51's server and the other way round: the notice stands under the map, the page never loads by itself and flies on, and
  after loading again one is in at once. Read in the source, not measured: the notice comes once, and one is the same hero for others
- The world's files of 50 stay online for this one release, for a page of 50 that is still open. A zone that is new in 51 it can't open any more

## How it was checked

All on the finished page and world of this release, on a Mac without a window and without sound; Safari's engine is not an iPhone.

- **The ten zones beside those of 50:** 288 facts the same (mounts, hero, light, glow, meadow, winds, music, map), 2 differ as wanted, both the
  manta. The files of nine zones are byte for byte those online
- **Somebody walks in each zone:** in two minutes 10 to 17 of the computer's players were seen in every one, and each of them went more than 8 m
- **The inhabitants come** at a first visit, loaded again and by `fresh.html`, in Chrome and in Safari's engine
- **A page hidden for 30 s, three times, goes on drawing** in both, also after an empty picture of the numbers. The same test stands still for
  good on the state before the mend
- **H in each of the ten zones** brings what the zone says, or the words that there is no mount
- **Loaded again:** in Chrome and in Safari's engine no zone, table, world file or hero that was there comes a second time. In Low, PLAY is ready
  2.1 to 2.6 s after the page is opened, with 50's files on disk as with only the first view of them
- **The two places where detail falls most,** Nalati in flight at its worst moment and Sky Reach standing in Low, were drawn with both releases
  and looked at by the lead: no difference to be seen
- **The page that was tested is `bdf7877b`'s, and the one that goes online is `dad473ff`'s.** Between them lie three functions that only the Mac
  app uses, a number in a test's list and notes. Page, layouts, server and tables of the two were compared
  file by file: they are the same bytes but for the commit's mark, so what was measured on the one holds for the other
- **Pictures near and far of all ten zones beside 50's:** they are the same but for three things. Glowfen differs, being new. From
  Pine Hollow's wood and from Nalati the lamps at the horizon are gone: those were the tall lanterns at Glowfen's gates, which its room never had. In
  Signal Dunes the edge of one shadow on a wall lies about a pixel off, as it does from one picture to the next in 50, only more so
- **600 walks in each zone** with the same dice as in 50: nobody falls, sticks or is shut in more often, and in nine zones each walk is the same
- **Tests:** 1,266 Rust tests and 635 of TypeScript are green, and both lints. One Rust test was red on `bdf7877b`: it keeps a list of how often a
  file of the engine names a zone, and `live.rs` had 37 such places where the list still said 39. In `dad473ff` the list is right and the test
  green
- **On an iPhone 13:** menu, PLAY and flight without an error. A return from another app can stop the picture, see below

## Known faults

- Those of release 50, but for the ones named above
- **On iPhones the picture can stand still after a return from another app,** and stays so. Loading the page again helps. 50 does the same, at
  the same spot. One cause is gone in 51, see above; the cure for the other comes with the next release
- **The Mac app** 0.51.0 is built for both chips, 471 MB, and not offered for download. Its tests are green; nobody has played it
