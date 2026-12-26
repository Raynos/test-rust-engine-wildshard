# Release 45: the Village, Signal Dunes and Glowfen

> Written by: Claude, 25 December 2026. Split off from [release 44](release-44-list.md), which is the clouds and what was
> already built.

## The plan for 26 December

Online now are 44, and 44.1 with Driftwood's cheaper ground. 45 goes up on 26 December, with what is ready by then. What
isn't there at its hour rides in 46, and nobody waits for anybody. Names as in [DONE.md](DONE.md).

| Step | Hour |
| --- | --- |
| Every branch for main is with the release's helper | 10:30 |
| Engine and page: last change on main | 11:00 |
| Zones: last cooked file ready | 11:30 |
| All checks on the final files | 11:30 to 16:30 |
| The card is for 45 alone | 11:40 to 16:15 |
| Yes to the pairs and prices, and the notes closed | 14:45 |
| Rehearsal of the upload, then somebody plays | 15:15, 15:45 |
| Online | about 17:00 |

**After 14:00** nothing new comes in; things are only taken out. If the code itself is at fault by then, 45 goes online later
or on 27 December. No check is dropped to hold the hour.

**In.** An hour says when it is on main with its proof, or when the cooked file is ready.

| What | How | Hour |
| --- | --- | --- |
| The Village's final file, 513989f8, with ears and flowers | cooked | there |
| Pine Hollow: hidden crowns aren't drawn | page, file changed | on main |
| Pine Hollow: its water runs on, 4ab862be | file changed | there |
| Signal Dunes: its light and its shadows, adac27dc | page, cooked | there |
| Glowfen: black water, mist and the wide glow, fa8cb070 | page, cooked | there |
| Climbing walls | page | on main |
| Rook's scarf, which stood straight up in every jump | page, his file | on main |
| Another hero comes at once, also among others | page | on main |
| Boats and swimmers follow the waves | page | on main |
| The phone that never stops loading | page | on main |
| Shaders that only some browsers take | page | on main |
| Trunks, rocks and houses hide what stands behind them | page | on main |
| The wood's cuts that are measured by then | page | 11:00 |
| The cure for walkers left hanging: not needed, see the ladders | page | out |
| A page that loads slowly doesn't load itself again | page | on main |
| Finer land in Sky Reach on phones, models with a floor | page | on main |
| Maybe: light and shadows for Brasscap, Driftwood and Nalati | page | 10:30 |
| Maybe: the Village's tall meadow without its edge at 35 m | page | 10:30 |

**When a zone rides:** its pair beside the original is a yes, and its price is at most 0.3 M of the card's clocks over 44's.
Both, or it waits for 46.

**In 46, unless finished on their own by the hours above:** Cratefall, Nalati, Mossgate, Pine Hollow's cook,
the sea, Brasscap and Driftwood, and heroes that come before far land.

**Ducking is out, and waits for 46.** With it, walkers went through a rock in Cratefall 36 times in 2,880 walks; without it,
never. The places are (-218.6, 24.8, 237.7) and (-229.5, 32.2, 246.2). So the red awning in Driftwood goes on holding
people back, and the release notes say so.

**Pine Hollow is in, without a new cook** (the lead, 25 December): the finished file with one byte changed in 69 packs of
placements (sum 595f7716), the page's part for it (`d7ee80ff`) and the guard (`47f92262`): with it, the program that lays
out a world refuses 44's Pine Hollow. A tree no longer draws its coarser crown where its own shader hides it anyway.
Measured in the wood: 15.1 to 14.4 M clocks, 0.67 and 0.76 M less in two pairs, and the same picture. The file keeps 44's
tables, needs new ways, and passes every check below like a cooked one.

In the night to 26 December 4ab862be took its place: the same file with two new texts, for the river and the waterfall, so
that both still move right after half an hour. The river costs 0.60 M less, the waterfall 0.16 M more. A cheaper formula for
the waterfall drew the same picture, but wasn't cheaper when measured, so it is dropped.

**What the final files have to pass,** between 11:30 and 16:30. No turn at the graphics card lasts longer than 5 minutes.

| Check | Which zones | Card |
| --- | --- | --- |
| 600 walks with each of three dice, old and new in pairs | changed | no |
| Climbs, rides and water, if a solid is another one | changed | no |
| Every test of the final commit, in Rust and in TypeScript | all | a minute |
| Every shader through both versions of naga and Chrome's reader | all | no |
| Every shader text in a file is the one in the source, or on a list | all | no |
| The page starts in software and opens itself only once | all | no |
| Pictures beside the original and beside 44's | changed | yes |
| Price, in clean pairs against 44: trunks and rocks hide everywhere | all | yes |
| Zones with 44.1's file look as before, near and far | all others | yes |
| From 44.1 to 45, three ways, Chrome and Safari's engine | all | yes |
| The size of a phone, both ways up | changed | yes |
| Each changed zone drawn in Safari's engine | changed | yes |
| Rehearsal of the upload | all | yes |
| Somebody plays, as the last gate | changed | yes |

**Page, Mac app and people's server come from one commit.** `crates/net/build.rs` makes a mark from all source files of
`crates/net` and `crates/physics`, and a server lets in only programs with its own mark. One changed line there, and the
app and a tab no longer see each other. So before 45's app goes to anybody, all three are built from the page's commit.
If a cure in one of the two crates comes in after that, all three are built again. Yes when app and tab have met with
those three: they see each other, see each other wave and read the names.

**What the play test does,** besides flying, walking and climbing in the changed zones: it stands among others, in Driftwood
for one, and chooses three heroes, one after the other. Yes when each has come within 5 s. In Driftwood it also chooses
another hero while it swims, and sails past somebody who swims.

## 120 pictures a second in the two heaviest places

This is no longer what 45 is about. 45 takes the cuts that are measured by 26 December, 11:00; the rest goes on in 46.
Driftwood's camp is done with 44.1: 12.6 to 6.9 ms. Pine Hollow's wood is still over.

A picture may take 8.3 ms. When last measured, Pine Hollow's wood took 11.5 and Driftwood's camp 12.6, and nobody has
written down where the 4 ms come from. First comes a table for each of the two: every thing in that picture, what it
costs, what would be cut, what that gives back, and how the look is kept. Each number says whether it is measured or
worked out, and what can't be explained has a row of its own.

Yes when the rows add up to the measured whole within 5 %, when the cuts end under 8.3 ms, and when both places, measured
after the cuts, are there and nobody sees a difference in the pictures.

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

## Light and rock

1. **Warm shade.** Walls and ground out of the sun are as bright and as warm as in the original. Yes when, at ten
   matching spots, the shade is within 15 % of the original's brightness and has its hue, and the sunlit side hasn't
   moved.
2. **Real shadows of palms and roofs,** on walls and on the ground, near and far. Yes when the pair beside the original
   shows the same patches of sun and shade.
3. **Cracks and layers back in the cliffs,** near and at 300 m. Yes when the pair beside the original holds.

Found on the way: folds in far rock no longer shine (a corner's glow was blended the wrong way;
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

## The village

**Their shade on the land.** In the film the grass by the path lies in half sun. That shade is no cloud's: it is a noise
pattern over the ground, its broadest patches about 240 m wide, and it takes away up to half the sunlight. The Village's
own shaders get the same pattern at the same depth, standing still, and darken each surface by the sun's share of its
light; the cook then carries it into the far land. Cooked on 25 December, price not measured yet. Yes when

- the grass by the path lies in half sun like the film's, in a picture from the same camera;
- near and far land match, with no edge where one becomes the other;
- its price and the clouds' together stay within the clouds' bar;
- people and animals in the shade don't stand out. They don't darken with it, so this needs a picture of its own.

It is in the fourth channel of the land's colour picture and in the colour of all that grows, so nothing is read twice.
Where corn grows it is a third weaker. Houses, trees, people and animals don't get darker. By the path, in a trial before
the cook, eleven spots of grass and path are 0.85 to 1.25 times as bright as in the film; 44 had 1.21 to 2.04. From the
air the cooked land's lower half has a brightness of 0.152, the film 0.136, 44 0.218. Up close neither the two houses in
the darkest patches nor the windmill stands out. Open: the price, people and animals in the shade, and the path on the
cooked file.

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

**The grass by the path** is lighter and more even than in the trailer. The missing shade above is one cause; whether it
is the only one isn't known. Yes when both hold beside the film's picture from the path.
First numbers, from 43's first village at the same camera: at nine spots of grass it is 1.3 to 4 times as bright as in the
film, on the path itself 1.7 to 1.8 times. By the film's formula nearly all these spots lie in half sun, which explains
at most twice. So the path may be the shade alone, and the grass has a second cause.
With the shade, in a trial before the cook, the nine spots are 0.85 to 1.25 times as bright as in the film. So most of it was
the shade, and no second cause has to be looked for now. The grass is still a little more even than the film's.

**The haystack's loose stalks come in bursts.** For the Village's next repack. Seen from afar the stalks sink into the
heap in five shares, each over 11 to 15 m of the way. But a share lies just under the skin for nearly all of that, and
comes into sight within 1 to 2 m. Measured on 25 December in 413 pictures of the walk from 60 to 6 m, on a trial of 44's
village with the same stalks: light dots cover 4.9 % of the heap's upper part at 44 m and 11.0 % at 42 m; smaller bursts
follow near 33 and 28 m. The heap is about 130 pixels wide there, and its outline and colour stay. How the heap of 43
does on the same walk isn't measured yet.

Yes when, on the same walk, the share of light dots, averaged over each metre, never rises by more than 1 percentage
point from one metre to the next.

**The fences vanish from 280 to 480 m on,** whole stretches of 11 m at once, and the bean poles with them; the well goes at
512 m and the signpost at 729 m. In the sheet of all models 43 lose a clear part by 500 m and 106 by 1 km (43: 35 and 93).
The cure is the one for Cratefall's rails, the rule for thin parts below. It counts more here, because these models stand
close to where people start.

Yes when, in the sheet, no fence, pole, well or signpost vanishes as a whole while it covers a pixel, and the start view
costs no more than 0.1 M clocks more.

**A loose board** lies in the middle of the village's crossroads, in 43 too. Yes when it is known where it comes from, and it
is gone or lies where the trailer has it.

**Old pictures in the menu.** Its large picture and the village's small one still show the old village with pale trees. Yes
when both are taken in the village that is online.

**The hay hangs through the cart.** For the same repack. The load is a round body, and its underside reaches 39 cm below
the top of the planks. From wheel height one sees it under the cart, dark and in the shade. 43 has it too.

Yes when no corner of the hay lies below the top of the planks, at both carts, checked by the zone's own test beside the
one for the heaps' cores.

**Faint squares inside one thin cloud,** seen from the footpath when looking away from the sun, at the upper right. The
cloud itself is soft; the cause is how the cook packs the picture. 44 keeps the root of the opacity in it, which made the
cloud's stepped edge soft. A grain against the squares puts dots on the other thin clouds, so that isn't the cure.
Yes when, in the three views from the footpath, no square and no dot shows, even with three times the contrast.

**The clouds' price at phone size** has to be known. Yes when it is measured in Safari's engine at phone size, with and
without them.

## Signal Dunes

**Its town wall has gaps.** The bottom row of bricks has black gaps between the bricks, and one dark opening floats at the
wall's top edge. To see from (-9.9, 54.3) at heading 2.2. First look whether the original room has both too. Yes when the
wall looks like the original's from there, or it is written down that the original has them.

## Loading

**"Fly early" on a slow line.** At 10 Mbit/s 44 let go after 5.4 s and then held the walker for 43 steps, because the ground
was still loading; 43 let go after 6.7 s and held nobody. One visit each, so nobody may call it a change yet. Yes when 43 and
44 have been measured in turn, at least six visits each at 10 Mbit/s, and nobody is held after "Fly early".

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

**Safari's engine once loaded the world file again.** Tried on one Mac, going from 42 to 43: on the second visit to 43 it
fetched `world-43.wsworld`, 0.75 MB, although the first visit had just brought it. That was one visit of one. Chrome kept
it, and from 41 to 42 Safari's engine did too. Everything worked, it only cost the loading. We don't know whether it was
chance or comes with the new name. The page's own store and the villagers' worker both ask for this file, and the
worker goes through the browser's cache alone.

Yes when Safari's engine comes back to an unchanged release five times, each in a new profile, and fetches nothing of the
world but the small files, about 0.2 MB. If it does fetch more, when the cause is known and cured.

**The page is silent in one such case too.** Read in the code on 25 December: if a zone's file or its tables can't be had,
or half of the file is missing, the page says so and offers to reload. But if a piece of the file comes damaged each
time, the loader gives it up, only the browser's console says it, and the place stays coarse. Mended on the app's branch,
in the same words as in the app: "A part of the world can't be read: Village. Everything else goes on." The page then
advises to reload, the app to get it anew.

- Yes when the built page, with 4 MB of rubbish in a copy of a zone's file, shows that panel in the menu and in flight,
  shows it once for each zone and not for each piece, and shows nothing with the whole file.

**Shaders that only some browsers take.** Firefox and the Mac app read our shaders with a library called naga. It refuses
some correct ones while it makes a pipeline, though it reads and checks the same text without complaint: 4 of 131 in 44,
all in Signal Dunes, cured there in the zone's own text. A zone by somebody else can't hit this fault any more: the page's
shaders have no `override` in them now, the word that sets it off. Three checks, each through naga the whole way that a
pipeline goes:

1. **In the release checks:** `tools/nagaboth` takes a release's data folder and reads every shader of its zones and the 64
   of the engine, with both versions of naga that Firefox and the app use. Before that it must refuse a small text that has
   the fault. Yes when the checks for 45 run it by themselves and it says 195 shaders and 0 refused.
2. **In the cook:** a shader that naga refuses is an error, which names the shader and the line in the author's own text.
   Yes when all ten zones still cook.
3. **In the unit tests of `crates/gpu`:** done. The engine's own shaders stand in one list, `wgsl::own`, `cover.wgsl` with
   its two constants among them. The test fails when a text is refused, or when the list gets longer or shorter.

**The shore of Mossgate's pond** (`7d2074f5`) needs a cook of the zone and its proof. Yes when no water ends over open
ground there and the walks along the shore are as good as online.

**A phone that never stops loading,** in one corner of Driftwood: cell [1, 1], x 246, z 246, 2 m up. Whoever only stands
there makes the page ask for the same 946 things over and over, 91 MB unpacked in 20 seconds. Counted without a browser,
at the memory a phone gets; 41 did it too. Nothing of it can be seen, but it costs battery and perhaps data. It happens
where the textures don't fit even at their coarsest. A cure is written, not built and not proven.

Yes when somebody who stands still there for 60 seconds causes no more asks after the first 10, the same in the built page
at phone size, and no other place in ten zones is found that never comes to rest.

## Cratefall

Cooked for 44 on 25 December and turned down the same day: 43 % more triangles at 500 m than the file that is online, and
it still loses its rails. In the sheet of all models, railings, struts and posts lose up to 98 % of themselves between
about 260 and 600 m, and single pieces stay hanging. 471 of 13,553 things and crowns are red there. Which of these losses
the online file has too is being counted.

**The cure, before the next cook:** the rule for rarely used models, which healed 35 of 45 in Pine Hollow for 7 % more
triangles, and a new one: a thin part may get coarser, but never vanishes as a whole while it covers a pixel. Each rule is
tried alone and then both together, on the worst models first.

**Pale patches in the flat ground around z 0,** from x 60 to 220: from about 280 m on they break into speckles or lie
mostly under the ground beside them. Two at (-148, -28) and (-172, -44) are nearly covered from 163 m and 56 m. Seen in
the sheet only, not in the game yet; the cause isn't known.

**What held in that cook:** 192 rides on the lifts, none wrong, with 44's walker; all 10 ladders; no gap in 129,132 looks.
The next cook is another file, so all of it is run again.

Yes when the new sheet shows no thin part that vanishes while it covers a pixel, and the patches are whole from the same
distances in the game's own picture. Only then come lifts, walks and price, where no view may cost over 0.2 M clocks more
than with the file that is online.

## On foot and on rides

**Five rides on lifts that still go wrong,** of 704 with 44's walker on the files online:

- Two boards that start on the outermost rim of Mossgate's root-lift fall beside it, 83 and 86 m, onto the floor at its
  foot and a ledge 3 m above. Unharmed, and they can ride again.
- Three people who stand in the middle of Cratefall's course-lift are pushed 0.52 to 0.55 m aside once, on the first way
  up. Half a metre is the limit. Cratefall's new file has none of the three.
- A test walker that stepped onto the root-lift at its foot lost it on the way up in 5 of 16 tries. **That is real, and it
  is the same fault as the two boards:** they stand outside the rail. The rail runs straight from post to post, so in the
  middle between two posts up to 0.35 m of deck lie outside it. Whoever comes from the side without the gap gets onto that
  strip, the rail holds them there, and at a height of -67 m the shaft wipes them off. All who came in by the gap were kept.
  The cure is the zone's: something solid but unseen round the deck's edge, from post to post, with the gap left open. It
  is written on the branch `rail-cure` (`1a2cd44b`), and needs a cook of Mossgate; not cooked or ridden yet.

**From where a player can really get to, nobody falls off a lift.** 400 people were put down at each stop of four lifts,
in Brasscap, Cratefall and Pine Hollow, and only those counted who could have walked there. Out of place at the end: 0 of 82
on the course-lift, 0 of 115 on Consolidated, 4 of 108 on the Powder Hoist, 0 of 63 at the whisper-lift's top and 15 of 103
at its foot. All 19 stand safe on the landing: they stepped off or never got on. The root-lift waits for its rail.

Yes when nobody can stand outside that rail, the 704 rides and the root-lift's 64 have none wrong by the rules in [DONE.md](DONE.md), and
the film shows all 11 lifts for one whole round each.

Places where a ride gets caught, found on release 42's files (`eb985ad1`) without a page, in each zone's own metres:

- The sailboat in Driftwood: 5 of 400 voyages, and turning round doesn't free it. Four times at (-229, -207), once at
  (-67, 238).
- The horse in Sky Reach: 1 of 234 rides, at (152, -17, -31). No way and no jump led out of there in 8 s.
- The horse in Nalati: 1 of 283 rides ends inside something, at (95, 52, -230).

Yes when the same rides, from the same starts, leave none of them caught.

**The camp's red awning in Driftwood holds back whoever walks out from under it,** a2f47f70, after the ten pairs. At its front
edge, feet at (-72.0, 2.4, 100.7), one stops dead on the way to the fire with nothing to see in front, and a jump doesn't
help. In the play test of 44.1 somebody stood there for 21 s, pressing south-west, south and south-east; west let them out
at once. Counted on 44's file, without the card: 120 walks of 15 s from there, nobody stuck, the slowest away after 7.6 s,
and 51 times somebody was put back out of something. F isn't needed. Likely, not proven: the front edge hangs lower than a
body is tall, 1.8 m.

Yes when one walks straight out to the fire from anywhere under the awning, and the picture stays the same.

**The gap behind the camp's yellow-striped awning is no trap,** and is only written down. Feet from (-79.5, 3.3, 98.2) to
(-80.1, 4.5, 98.1), between the awning and the cliff: whoever keeps pressing west there runs up a leaning stone and slides
back, 14 s in the play test of 44. 120 walks from there: nobody stuck, the slowest away after 3.0 s.

**The ladders and climbing walls, all 28 with people who come running.** With 44's walker 1,358 climbs were played on six
of them; 2 get stuck, 54 never reached the ladder. For 45:

- **`eyrie-3` in Nalati: cured, in the walker and not at the wall.** Whoever got stuck beside a ledge was brought to the
  wall's middle, and the sideways key pulled them straight back: they went round and round there or lost their hold. Now
  they stay in the middle until they are 1 m past it. Pressing back in 11 directions, 57 of 165 fell more than 7 m from
  `eyrie-3` before and none does now. On 27 of the 28 there were 4,114 such tries, and nobody hangs or goes in circles.
  On `dl_chamber` in Cratefall the count found no hold to begin from, so it isn't tried this way yet.
- One of 2,135 people who came to `eyrie-2` and `eyrie-3` stood still on top of the crag at (-127.8, 79.5, -198.1). They
  pressed back and to the side against its rim, and S alone frees them. With 44's walker it is the same.
- Under a flat overhang right over a wall's middle, W with a little sideways gets nobody further; sideways alone does.
  Only seen on a wall made for a test, with 44's walker too. Still to count: the way up in all directions.
- `hw_scramble` in Cratefall stays as it is, 1.6 m to each side: 2 of 603 who aim at its right edge hang under the
  wall's foot, at x 131.5, z 89.65, until they let go. Narrower is worse: 1.5 m gives 12, 1.4 m 9, 1.3 m 6.
- **`eyrie-1` in Nalati: cured in the zone's source, waits for the next list of walls.** 27 of 309 came out wrong, most
  because they touch the rock 4 to 6 cm deep while they climb, where 2 cm are allowed. A wall 0.9 m wide and 0.155 m aside:
  0 of 300, 21 of 21 down from the top, 15 of 15 edges. A first try with a foot 9 cm lower had 4 of 306 wrong, so it goes
  by centimetres there: whoever changes that crag counts again.
- The place beside `eyrie-3`, (-116.7, 66.0, -203.1), holds nobody: 0 of 9 people put down there are stuck.
- Of the 14 others that people came running to, 11 have nobody wrong. `wallA` 9 of 308, `dl_chamber` 2 of 56 and `walk_3`
  1 of 100 are open.
- **On the way up with W and a sideways key held** nobody hangs on 27 of the 28 when everybody begins where they have
  room: 3,894 tries. The 13 counted before on `walk_1` and `walk_6` had been put inside a beam, which was the count's
  fault, so no cure goes into 45. The 11 on `hw_scramble` hang under the wall's foot at its very edge; S or a jump frees
  them, and its width stays, as above. Who grabs `chimney_1` out of the air 0.6 m under its head and 0.34 m aside stays
  there too, from 2 of 487 places; S or a jump frees them, for 46. 40 go in circles (`snow-1` 20, `snow-3` 20), and any key frees them.

Yes when all 28 are played by people who come running and nobody gets stuck on any of them, and then the film.

**Walks are judged by pairs.** Up to 44 each zone's 600 walks ran once and were held against the release before. That
can't tell chance from change: the Village of 43 alone gives 11, 24 and 20 holes with three different dice. From 45 on
each zone is walked with three dice, 600 walks each, on the old file and on the new one with the same dice (`SEED` in
`crates/physics/examples/stroll.rs`), and the sums are compared.

Yes when the judge of the walks works that way for all ten zones, and turns red on a file made worse on purpose.

**Done:** `tools/walks/pairs.ts`. A Village with holes made on purpose turns red. 43 against 44, three dice of 600 walks in each
of ten zones: nine are not worse. The Village asks to be looked at, for one walk that stayed caught only in 44: it is pocket
a, right below. Falls and holes there are 8 and 8, 55 and 61, which chance alone gives.

**Two pockets at the foot of the Village's outer hills**, a at x -228.9, y -6.3, z -70.5 and b at x 107.4, y -4.3,
z -236.5. In 44 a walker stayed caught there in 2 of 4,800 walks, in 43 in none, but both files have both pockets. 600
people at each, within 3 m, from the same starts and with the same dice; how many are still within 3 m of their start:

| Pocket, file | Who | 15 s | 30 s | 60 s |
| --- | --- | --- | --- | --- |
| a, 43 | wants out | 114 | 2 | 0 |
| a, 44 | wants out | 123 | 9 | 0 |
| b, 43 | wants out | 44 | 0 | 0 |
| b, 44 | wants out | 35 | 0 | 0 |
| a, 43 | walks by chance | 365 | 315 | 254 |
| a, 44 | walks by chance | 363 | 317 | 261 |
| b, 43 | walks by chance | 223 | 102 | 39 |
| b, 44 | walks by chance | 234 | 115 | 42 |

F frees everybody who was still there after 15 s. Yes when of 600 who want to get out nobody is there after 15 s, at
either place.

**Boats follow the waves.** Built on the branch `sea41` (`0a6b8ee0`), which changes 65 files of the engine, so it was too
big for the evening of 44. Yes when that branch is merged with all tests green, a boat rises and falls with the water
under it in Driftwood, and a second tab sees the same. The box "Others look right" waits for this.

## Rides along if green

Cratefall's and Pine Hollow's grass out to 45 m, and Brasscap's street, whose dark patches probably come from a height
that was stored with loss. In Sky Reach one arrives over solid ground: whoever drops straight down now falls 165 m
beside the island. On phones the land in Sky Reach gets too coarse in places, as in 41 and 42.

A way out of the Maelstrom's Deep; the sea of cloud and its wall; memory that stays the same
with a hundred kinds of zones; lids over Pine Hollow's clefts; steps of a model that open no holes; far ships that move
in every picture. They don't get the graphics card or the processor before what is in the plan above.
