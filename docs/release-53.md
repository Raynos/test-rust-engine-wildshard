# Release 53


Built and checked on 28 December 2026, not yet online.

Nine Dragon City opens as the eleventh zone. On top of [52.1](release-52.1.md).

## New for players

- **Nine Dragon City,** an early version: streets one above the other, neon signs and the Night Market. It has a card of its own in the
  menu. The nearest one lies three zones east and two south of the Village where one starts
- **On computers the Night Market is full:** 690 people stand, sit, shop and walk there. Five cooks and 62 keepers stand at their stalls and
  talk to whoever walks up to them. On phones it is six people
- **The far towers have windows**
- **It is made for computers.** On phones the menu and the map say so and don't put anybody there. Whoever flies in on a phone gets a plainer
  city
- **The map draws the roads again,** in every zone that has them
- **Brasscap:** the bills on the walls wear their woodcuts, stencils no longer have a ground behind them, and the corral has its straw
- **Pine Hollow:** the cliff over the dock no longer hides half the pond
- **Nalati:** its sky costs phones less, with the same picture, and flowers and far grass end where the room ends them. On phones the meadow
  is lighter
- **Fourteen horses graze in Nalati** by the yurt and along the path, three of them foals
- **Two strings of camels walk through Signal Dunes,** eleven in all, loaded, through the gorge and past the town, their drivers beside them
- **People no longer throw a shadow towards the sun,** as the armourer in Cratefall did on the post beside them
- **Low graphics have haze past a zone's border too:** red cliffs no longer stand in full colour behind Pine Hollow's misty trees
- **Talking on a phone** goes on while the other thumb walks or looks around, and the buttons in the connection's line take a touch
- **On phones less is painted anew** when a stick or a button changes

## Loading again

- **Whoever has 52.1 on disk loads about 150 MB in Chrome and 170 MB in Safari's engine,** and nothing a second time. A first visit takes about
  495 MB, with 52.1 it was 480 to 490

## Going online

- **Page and people's server speak the same version as in 52.1.** The server gets the new page and the new zones and starts anew. Whoever has
  52.1 open is out for a moment, comes back in alone, and meets those with the new page. Nobody has to load again
- The way back is 52.1, page and server together

## Memory and speed

- **Driftwood took up to 168 MB more on some starts.** One cause is a shader that kept a whole row of pictures for each pixel. It is cured
- **An iPhone 13 needs about 200 MB less in Driftwood** with music on and somebody talking: 870 MB at most, before 1,079
- **All ten older zones on an iPhone 13:** 868 MB at most with music on, before 941 without, and 51.5 FPS, as fast as with 52
- **A talk on an iPhone 13 takes 14 to 30 MB for a moment,** before 89. The page stays at 869 MB at most
- **People are unpacked in less memory on computers:** by our reckoning 59 MB for a moment in Pine Hollow, before 106
- **On phones the glow in the haze no longer slows the picture** where two zones meet.
- **Computers need about 210 MB more graphics memory than with 52.1:** 2,510 MB at the start, before 2,297, without the triangles' corners.
  The city needs a larger store, and whoever has a graphics card with room for it gets it in every zone. We are working on bringing this down.
  The page itself takes 668 MB, before 615
- **One can steer as soon as with 52.1:** after 1.95 s, before 1.85, four visits each in turns on a busy Mac
- **The city needs more memory than any other zone:** at its start 2,682 MB of graphics memory without the triangles' corners, and 835 MB for the
  page. With 52.1, where a second Brasscap stands at that place, it was 2,291 and 697
- **An iPhone 13 in the city:** 48 FPS over three minutes of flight and 25 in its worst second, 56 FPS standing in the market. The longest
  pause was 0.09 s, and the page took 838 MB at most, without music. It is ready after 9.5 s on a first visit, after 7.8 s later on
- **A picture in the Night Market costs the graphics card 18 million clocks,** and 17 million at the city's start. Pine Hollow's wood was
  16.5 million in 52

## What the city still lacks

- **It is sharp near by and soft further off:** the graphics card has no room yet for all of it at once. Whoever flies fast sees houses and
  signs become sharp late
- **In the full market it runs slower than the other zones.** 60 FPS there at any size, and 120 after that, are the next goal
- Jumping into the Night Market takes about 10 s until one can steer. Out of the city into the Village it is 1.3 s
- Some walls behind the market's lamps are too dark, and leaves far away are black
- The striped cloths at Foundry Stair and the washing at Wash Steps look drawn out
- Goods in open rooms and on tables appear only when one is near, whole groups at once
- Nobody dances on the lantern stage yet, nobody walks the tracks of Hum Street, and one noodle counter in the Kite Makers' has no keeper
- The city's people don't speak aloud
- On an iPhone it takes up to a minute in the market until everything is as sharp as it gets
- Flying low along the city's east side, one sees the undersides of the neighbouring zones below the road. At one place there, 12 m up, a narrow
  opening half a metre wide lies in the edge. Behind it are the road and the rock
- On phones two soup pots and the top of one noodle counter are missing, so their rims, bowls and handles hang in the air

## Known small faults

- **Sky Reach** is still the one of 51: its new form comes with 53.1. **Mossgate** stays as in 52
- **Brasscap,** high up on the southern rim: a dip of 19 cm. No sky shows through. Deep below the ground, 175 m down, is a place where one can
  get stuck, in 52.1 too. The map gets one out
- What else stands under "Known small faults" in [release 52](release-52.md) and isn't named above as mended stands here too
- For builders: one finding of Rust's linter stays until 53.1

## How it was checked

- **All eleven zones,** alone and in the whole world, on a real graphics card: they start and stay without an error. The page starts in Chrome and
  in Safari's engine, also after 52.1 and when the browser has emptied its store
- **The way into the city** over the map, on a computer and at a phone's size, and out again. Talks there by E and by touch
- **The borders** of the city, Brasscap, Nalati and Pine Hollow are shut. In the city only its two gates are open
- **People:** two players see each other on the new page and server. Whoever still has 52.1 open comes back in alone
- **On a real iPhone 13,** with exactly these files: start, market, flight and Cratefall's square, no error and no crash
- **Tests:** those of Rust and of TypeScript. One of TypeScript's is red: its own test bench hands the shaders a buffer that is too small for this
  engine, and is mended with 53.1. The Mac app isn't part of this release, its tests didn't run
