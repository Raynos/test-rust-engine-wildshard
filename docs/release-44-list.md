# Release 44: clouds, light and rock

> Written by: Claude, 25 December 2026. Split off from release 43, which is the village alone.

## First: the trailer's clouds

The trailer has large white clouds standing over the horizon, ours are thin smears, and that is half the picture on the
way into the village. Yes when the picture from the path holds beside the film, the price in milliseconds is known on the
computer and on a phone, and each zone says for itself whether it has such clouds.

**Their shade on the land.** In the film the grass by the path lies in half sun. That shade is no cloud's: it is a noise
pattern over the ground, its broadest patches about 240 m wide, and it takes away up to half the sunlight. The Village's
own shaders get the same pattern at the same depth, standing still, and darken each surface by the sun's share of its
light; the cook then carries it into the far land. Not cooked and not built before 43 is online. Yes when

- the grass by the path lies in half sun like the film's, in a picture from the same camera;
- near and far land match, with no edge where one becomes the other;
- its price and the clouds' together stay within the clouds' bar;
- people and animals in the shade don't stand out. They don't darken with it, so this needs a picture of its own.

On paper there is room for it without another read on the ground: the fourth channel of the land's colour picture is
empty, and the shader reads that picture anyway. The mask's four channels are all taken. Grass, houses and trees don't
read that picture, so they need the pattern some other way. Open: what a fourth channel does to the picture's size and
to the cook, which may take it for opacity.

## The headline: light and rock

1. **Warm shade.** Walls and ground out of the sun are as bright and as warm as in the original. Yes when, at ten
   matching spots, the shade is within 15 % of the original's brightness and has its hue, and the sunlit side hasn't
   moved.
2. **Real shadows of palms and roofs,** on walls and on the ground, near and far. Yes when the pair beside the original
   shows the same patches of sun and shade.
3. **Cracks and layers back in the cliffs,** near and at 300 m. Yes when the pair beside the original holds.

Found on the way and part of the headline: folds in far rock no longer shine (a corner's glow was blended the wrong way;
needs a look at all ten zones, and nothing that is meant to glow from afar may go dark), and the dark edge of the
picture that eight of the ten originals have, each zone its own, blended like the sky.

**How it is built.** Signal Dunes first, in the page alone if that is possible. Then the same cure in Brasscap, to see
whether it holds. Then the other zones where the patches of sun are missing: Cratefall, Driftwood, Pine Hollow. A zone
keeps its old light until its own pictures have been looked at.

**Where it stands,** 25 December, 08:15. In Signal Dunes all three are on one trial page, and twelve measured spots are
within 7 % of the original's brightness. Light and shadows also hold in Brasscap and the Village. Open: Brasscap's far
cliffs, the cracks on sunlit rock (fainter than in the original), the film for edges that crawl, and the price.

**What it costs.** Shadows take time. Their price is given in the card's clocks, next to what drawing trunks before
boughs gives back in the forest.

**How it is judged.** The same picture again, the original, 42 and the new one side by side.

## Rides along if green

Cratefall's and Pine Hollow's grass out to 45 m, and Brasscap's street, whose dark patches probably come from a height
that was stored with loss. In Sky Reach one arrives over solid ground: whoever drops straight down now falls 165 m
beside the island. On phones the land in Sky Reach gets too coarse in places, as in 41 and 42.

Lifts that lose nobody; a way out of the Maelstrom's Deep; the sea of cloud and its wall; memory that stays the same
with a hundred kinds of zones; lids over Pine Hollow's clefts; steps of a model that open no holes; far ships that move
in every picture. They don't get the graphics card or the processor before the headline does.

Places where a ride gets caught, found on release 42's files (`eb985ad1`) without a page, in each zone's own metres:

- The sailboat in Driftwood: 5 of 400 voyages, and turning round doesn't free it. Four times at (-229, -207), once at
  (-67, 238).
- The horse in Sky Reach: 1 of 234 rides, at (152, -17, -31). No way and no jump led out of there in 8 s.
- The horse in Nalati: 1 of 283 rides ends inside something, at (95, 52, -230).

Yes when the same rides, from the same starts, leave none of them caught.

**A climbing wall where one gets stuck half a body over the ground:** `hw_scramble` in Cratefall, foot at (131, 5.7, 88),
found on 42's files with 42's walker. A boulder stands in front of its left half. Whoever climbs down over it, between
z 87.5 and 88.2, stops at (131.6, 7, 87.9), 0.9 to 1.3 m over the foot, and hangs there for as long as they press S. A
jump always frees them, going right does too, going left doesn't. Nobody falls and nobody is lost. The way down onto the
boulder is too steep to stand on, and the walker only lets go over ground that one can stand on. Yes when people come
down from 21 places across the wall and from every place round its foot, and none of them still hangs there, and when
the other 27 ladders and walls come out as before.

## A new zone that can go into the world

Somebody new followed the instructions on 25 December and had a zone of their own cooked. It can be looked at alone, but
not go into the world: the zone that `wshard new` makes fails `wshard check --variant travel` with 12 faults, untouched.
No route reaches any of the four gates, the gates aren't joined, and no ride waits at them or in the middle.

- Yes when a zone fresh from `wshard new` passes `wshard check` and `wshard check --variant travel` without a change,
  a test makes one and runs both, and that zone stands in a small world between two others, with its roads joined.

## The Mac app

It goes to main with this release. Its proofs are being made on its own branch: it remembers where one stood, even after
a crash, and it runs without a network in all ten zones. Found there and mended on the branch, not proven yet: when the
village's file is missing, one stands on an empty plain and the app says nothing.

**The page is silent in one such case too.** Read in the code on 25 December: if a zone's file or its tables can't be had,
or half of the file is missing, the page says so and offers to reload. But if a piece of the file comes damaged each
time, the loader gives it up, only the browser's console says it, and the place stays coarse. Mended on the app's branch,
in the same words as in the app: "A part of the world can't be read: Village. Everything else goes on." The page then
advises to reload, the app to get it anew.

- Yes when the built page, with 4 MB of rubbish in a copy of a zone's file, shows that panel in the menu and in flight,
  shows it once for each zone and not for each piece, and shows nothing with the whole file.
