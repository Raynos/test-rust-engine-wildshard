# Release 44: clouds, light and rock

> Written by: Claude, 25 December 2026. Split off from release 43, which is the village alone.

## First: the trailer's clouds

The trailer has large white clouds standing over the horizon, ours are thin smears, and that is half the picture on the
way into the village. Yes when the picture from the path holds beside the film, the price in milliseconds is known on the
computer and on a phone, and each zone says for itself whether it has such clouds.

Built on the branch `clouds44` (`0d2b97f1`), and its picture from the path is accepted. Still to cure: one patch of thin high
cloud has a slightly hard edge, seen from the footpath when looking away from the sun, at the upper right. Yes when its
edge is as soft there as the film's thin clouds.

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

**The village's grass, cheaper.** 43's village costs the card more than 42's, and all of that is plants: with the plants
off, both cost the same within 0.1 M clocks. Measured on 25 December on 42's page while other programs drew too, so the
start view's price is rough. Walls, thatch and stones are not worth a look, nor are the meadow flowers beyond 136 m.

1. **The dense grass near the eye**: two fields that end at 44 m (lawn) and 48 m (tall grass). They are about 0.26
   million triangles at the start view. That is counted on paper, from where the plants stand, and not measured; the
   0.55 million that stood here came from a measurement too noisy to say so. Leaving them out saved 0.45 M clocks on the
   path and about 0.7 M at the start view, the latter measured roughly. Idea: let both end at 32 m. Yes when nobody sees
   a difference in pictures from the start, the path, near the house and the lawn, and it saves at least 0.4 M clocks at
   the start view.
2. **The other 0.9 M on the path.** Probably the wider blades of the lawn and the tall grass, which cover more of the
   picture; not measured by itself yet. Yes when it is known what costs it, and any cure passes the same four pictures.

Two small things for the eye in the same place: a little more brown earth between the tufts right before the house, and
flowers in the near lawn like the film's. Yes when both hold beside the film's picture.

**The signpost and the second hay cart are missing at the village's crossroads.** The trailer has both. We leave them out
on purpose: in the version one can ride through, nothing may stand within 8.5 m of the middle of a road
(`zones/village/parts/travel.ts`), and they stand at (-6.4, -6.2) and (13, -7.4). The well and other small things near
the roads may be gone for the same reason.

Yes when whatever the rule leaves out stands just outside the free way instead, the signpost can be seen in the walk-in
film from the same place as in the trailer, and the village's check of its free ways still passes.

**In front of the big house** two things differ from the trailer, seen in the last three seconds of the walk-in film. The
barrel and the basket stand to the right of the red door and the bench to its left; in the trailer it is the other way
round. And in the trailer the straw's edge throws a fringe of narrow shadows on the wall, the shutters and the door; ours
is a faint, soft edge without single straws. The cause of neither is known. To see from (-11.9, 1.7, -9.9) in both.

Yes when, in the film's last picture, barrel, basket and bench stand on the trailer's sides, and when single straws can be
told apart in the shadow on the wall as in the trailer, without flickering while one walks up to the door.

**A hard line round the village,** where its yellow meadow meets the green strip along the roads. The colour changes from
one side to the other with nothing in between, dead straight, at both corners looked at. 42 has it too. At the north-west
corner it got stronger in 43, because the meadow turned yellow and the strip stayed as it was: the step between the two
is 13 there now and was 9 (distance in Lab, mean of three places). At the south-east corner it is 12 and was 14, measured
at one place. To see from (-225, 14, -225) and (225, 14, 225), in each case looking out over the crossing.

Yes when, in the same two pictures, the meadow fades into the strip over at least 5 m, no straight line is left to see
from there or from the road, and the strip still meets the neighbours' strips across the road as it does now.

**A black step at the village's south-west corner,** on the same line: south edge, x from -245 to -222.5. The strip lies up
to 0.8 m above the meadow there, because in the last 40 m before a corner it goes over to the corner's height while the
meadow keeps its own. A rock face closes the step, and in its own shade it is nearly black. 42 has it with the same
heights; new in 43 is a bright, saw-toothed rim along its top. Nobody falls through: 84 walks from both sides of the line
and a search on foot all round found no hole there. The small notch at x -240 is ground too. To see from
(-225, 14, 225) and from (-232, 3.2, 242), looking south-west.

Yes when, in the same two pictures, the strip runs into the meadow without a black face or a saw-toothed rim, the ring's
check still finds no hole, and the same walks still find none.

**What a really cold start costs.** Loading must be fast for somebody who comes for the first time, and our "first visits"
don't show that yet. Each has a new, empty browser profile, but in a trial on 25 December only the first visit of a turn
was slow to make the engine's own shaders ready, and the next one, in another new profile, was not. Probably macOS keeps
compiled shaders for Chrome outside the profile; that isn't proven. Old against new still compares, since both sides are
equally warm after the first visit. But a newcomer waits longer than those numbers say, and nobody knows how much.

- To measure without touching anybody's Chrome or the Mac's own caches: each visit gets shaders whose text differs in
  some harmless way, so that no cache knows them. A changed comment may not be enough, if the cache goes by what the
  browser makes of the text.
- Yes when the engine's shaders take as long on the sixth visit of a turn as on the first, when at least six such visits
  give the time from the address to the running picture, and when it is known which shaders one waits for.

Places where a ride gets caught, found on release 42's files (`eb985ad1`) without a page, in each zone's own metres:

- The sailboat in Driftwood: 5 of 400 voyages, and turning round doesn't free it. Four times at (-229, -207), once at
  (-67, 238).
- The horse in Sky Reach: 1 of 234 rides, at (152, -17, -31). No way and no jump led out of there in 8 s.
- The horse in Nalati: 1 of 283 rides ends inside something, at (95, 52, -230).

Yes when the same rides, from the same starts, leave none of them caught.

**Climbing walls where one gets stuck on the way down,** found on 42's files with 42's walker, in 34 of 1,358 climbs
that began at a run or a walk from the ground round six ladders and walls:

- `hw_scramble` in Cratefall, 26 times: a boulder stands in front of its left half. Whoever climbs down over it stops
  between (131.6, 7, 87.9) and (131.6, 6.2, 88.7), 0.5 to 1.3 m over the foot.
- `eyrie-2` in Nalati, 6 times: at (-128.5, 72.4, -195.1), 1.7 m over the foot.
- `eyrie-3` in Nalati, twice, by people who went up `eyrie-2` and came down next door: at
  (-126.05, 73.9, -197.1), 4 m up, they go round and round above a ledge. Once, in
  another run, somebody stepped off that ledge and fell 5.5 m.

They hang there for as long as they press S. A jump or going back up helps, going aside to one of the two sides too.
Nobody is lost. One more on `hw_scramble`, in 3 of 90 runs and only when they aim at its right edge, z 89.6: they take
hold in a hollow under its foot and don't rise until they let go once.

**The cure is built** and comes with the lifts' cure, it is the walker and needs no cook. The walker found no way on as
soon as a ledge lay less than 25 cm below, but let go only 6 cm over it; it never let go over rock too steep to stand
on; and beside the middle of a wall its wait for the next try never ended. With it 2 of the same 1,358 climbs still get
stuck, both on `eyrie-3`, by people who press sideways against the rock as well; S alone gets them down. The 28 ladders
and walls come out as before, line for line.

Yes when the 1,358 climbs and the 28 are played again on 44's own files with no more than those 2 stuck, and somebody
has looked at the ledge on `eyrie-3` and the hollow on `hw_scramble`: these two are not cured.

**The other zones cost no more than in 42.** With 43 every zone runs the longer shader, although only the village uses its
new parts. In millions of the card's clocks a picture, at full size, that is 0.16 more at Nalati far (2 %) and 0.32 more
at Brasscap near (4 %). Cratefall far costs 0.08 to 0.16 more (2 %, 4.68 to 4.79); near it other browsers disturbed the
measuring, so there is no number yet. The cure is in work: a zone's shader leaves out the parts that the zone doesn't use.

Yes when it is at most 0.1 more than in 42 at all three places and at Cratefall near, and the zones look the same.

**Safari's engine once loaded the world file again.** Tried on one Mac, going from 42 to 43: on the second visit to 43 it
fetched `world-43.wsworld`, 0.75 MB, although the first visit had just brought it. That was one visit of one. Chrome kept
it, and from 41 to 42 Safari's engine did too. Everything worked, it only cost the loading. We don't know whether it was
chance or comes with the new name. The page's own store and the villagers' worker both ask for this file, and the
worker goes through the browser's cache alone.

Yes when Safari's engine comes back to an unchanged release five times, each in a new profile, and fetches nothing of the
world but the small files, about 0.2 MB. If it does fetch more, when the cause is known and cured.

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
