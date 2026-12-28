# Release 52

Built and checked on 28 December 2026, not yet online.

Nine of the ten zones are built anew after their rooms, and people live in seven of them. The first of these releases that looks different
everywhere. On top of [51.3](release-51.3.md).

## New for players

- **Nine zones look like their rooms:** Village, Nalati, Mossgate, Pine Hollow, Brasscap, Signal Dunes, Cratefall, Driftwood and Glowfen have
  new ground, plants, houses and light. Sky Reach stays as it was: its new form asks for more than an iPhone 13 holds, and comes with 52.1
- **People live there,** in Brasscap, Driftwood, Pine Hollow, Signal Dunes, Cratefall, Mossgate and Nalati. They stand, walk, work and dance. Walk up
  to one, and TALK appears. In Brasscap and Driftwood they also speak aloud. Phones have the same people, in a lighter form
- **The borders between the zones are closed:** no gap in the ground or in the cliffs where one zone meets the next
- **Glowfen is a fen from outside and from above too,** and no longer a flat dark blue square
- **The menu and the loading screen have new pictures** of the zones as they are now
- **In a hall one has the hall's light,** and under the open sky that of the sky
- **In low graphics the ground has a grain from close by,** and a phone has twice as much room for textures, so that what is near stays sharp
- **If the browser empties its store while the world loads,** the page goes on and loads what is missing. Until now it stood still, and a new
  visit loaded everything again

## Loading again

- **Whoever has 51.3 on disk loads about 405 MB once,** measured in Chrome and in Safari's engine in high graphics. A first visit loads about
  490 MB
- The visit after that may load up to 15 MB of it a second time, now and then: the browser's store is rebuilt while it is full. After that nothing
  comes again
- Zones load in parts, the nearest first, and one can fly long before all is there. Each zone loads once and then stays in the browser's store
- Sky Reach, the heroes and the music are those of 51.3 and aren't loaded again

## Going online

- **The server first, then the page.** Both speak a new version. Whoever has 51.3 open is told once to load the page again, goes on flying
  alone until then, and is back as the same hero after loading
- The way back is 51.3, page and server together

## Known small faults

- **Brasscap,** high up on the southern rim, 155 m above the ground: a dip of 19 cm. No sky shows through
- **Pine Hollow's wood costs the graphics card 27 % more than in 51.3:** 16.5 million clocks a picture and not 12.9, for 8.4 million triangles and
  not 6.7. The wood holds more than before. On a MacBook with an M-chip that is about 87 pictures a second at the dearest place we know
- **Brasscap's street costs 20 % more:** 10.8 million clocks a picture and not 9.0, about 130 pictures a second on the same computer
- **Memory on a computer:** 194 MB more than 51.3 at the start and 359 MB more in Pine Hollow's wood, measured with the larger store for
  pictures of the ground (16,384 tiles). The corners of the triangles aren't counted in that
- **A first visit loads the world in more parts:** about 4,700 requests in Chrome and not 2,600, and up to
  4,820 in the busiest minute at 50 Mbit/s. 52.1 asks for larger parts
- **The map in the game** no longer draws the roads inside the nine new zones as lines. The pictures from above show the paths. Comes back with 52.1
- **Brasscap's train:** a loose crate doesn't stay on its fourth car. On all other cars and lifts it does
- **Driftwood:** the windows of Nana's hut shine bright red in high graphics. The net of light on the sea ends in straight steps at the lower
  edge of the picture
- **Cratefall:** the shadow of Ines on the wall beside her is pitch black. In low graphics the ring in the square's paving shines too bright
- **Signal Dunes:** red and green streaks on the shaded side of the great spire from about 150 m on
- **Everywhere:** a line one pixel wide where a hazy neighbour stands against the sky
- Against the rooms, plants stand thinner from about 60 m on, most of all in the Village's meadow

## How it was checked

- **All ten zones,** alone and in the whole world, in Chrome and in Safari's engine: they start, the ground stands in each, also after going from
  one into the next, and nothing is missing
- **100 walks in each new zone:** nobody is trapped, falls out of the world or comes through something. No border has an open place
- **People:** two players see each other on the new page and server. Whoever still has 51.3 open is told once, and is back as the same hero after
  loading again. Inhabitants are seen in the new zones, on a computer and at a phone's size
- **Coming back:** from 51.3 only what has new bytes is loaded. When the browser deletes its store five seconds after the start, the page plays on,
  and the next visit loads nothing of the world
- **Tests:** those of Rust, of TypeScript and of the Mac app
