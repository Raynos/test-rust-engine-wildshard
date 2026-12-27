# Crossing zones: the travel version

> Written by: Claude, 2026-12-22. Jake asked for zones that are easy to cross, with no
> quests in the way and a ride you get by pressing one button.

**The problem.** The clean rooms were built as games you explore slowly. In the grid you
have to pass *through* a zone to reach the next one. So each zone gets a **travel
version**, and the 81 x 81 grid uses those.

God mode comes first and flies over everything. The travel version matters now anyway,
because roads and islands change the shapes, and those are being built now.

## Rules for every zone

1. **Four gates,** in the middle of each side, at road height.
2. **Two wide roads** join them and cross near the middle. At least 12 m wide, no slope
   over 20 degrees, no gap, nothing solid in the way.
3. **You can always see where to go.** The far gate, or a tall landmark beside it, shows
   from the near one.
4. **A ride waits at every gate and at the middle.** Press one button and you are on it.
   No quest, price, level or taming. Leave it anywhere; it comes when called.
5. **Crossing takes under 30 seconds.** Rides cruise at 25 m/s and boost to 40. That is
   faster than in the rooms, where most do 10 to 15.
6. **Nothing blocks you.** No locked doors, story walls or cutscenes.
7. **The hoverboard works everywhere too.** The zone's own ride is the fun choice, never
   the only one.
8. **Up and down stay.** Lifts, vents, shafts and dives are all open from the start.

A travel version is a setting in the zone's own code, not a second copy of the zone:
`wshard build <zone> --variant travel`.

## One clean ride for each zone

One clear ride each, made well, instead of several half-made ones. Speeds are the
rooms' own, read from their code. "Rail" rides stay as things you can hop on.

| Zone | Its ride | Own speed, boost | Rail rides |
| --- | --- | ---: | --- |
| Road and village | Hoverboard | new | |
| Sky Reach | Windskiff, flies | 21 to 26 | whale, ferry |
| Pine Hollow | Elk | 9.5 | lifts, mine cart |
| Cratefall | Its own hoverboard | 13, 19 | cranes, belts |
| Signal Dunes | Camel | 11.5 | caravans |
| Brasscap | Horse | 13, 15.5 | train, ore cart |
| Driftwood | Sailboat | 13, 31 | bell, root lifts |
| Driftwood, under water | Manta | 15, 24 | bubble risers |
| Nalati | Horse | 14.8, 17.8 | |
| Mossgate | Boar | 12.5, 19.5 | lifts, barrel |
| Nine Dragon V1 | Hoverboard, neon | new | monorail, cable car |

- Pine Hollow also has a horse and a ram. The elk is the one only it has.
- Nine Dragon V1 has nothing you can steer, so it gets the hoverboard.
- All of them use one riding system with different settings, as
  [traversal.md](research/traversal.md) proposes.

## Sky Reach, the hardest one

**What makes it feel chaotic** (counted by running its own layout code):

| | Count |
| --- | ---: |
| Islands someone designed | 38 |
| Random filler islands | 128 |
| Random loose rocks | 548 |

**What makes it hard to cross:**

- The four gates exist, but no road joins them. From west to east the widest hop is about
  49 m. From north to south it is about 63 m, with three more over 50 m.
- The flying ship already exists. It is locked behind a quest and a shop.

**The travel version:**

1. **Free windskiffs** at all four gates and at Anchorhold in the middle.
2. **Two sky roads,** west to east and north to south, crossing at Anchorhold: wide
   bridges between bigger, flatter islands.
3. **Much less clutter.** Every designed island stays. Filler drops to about a third,
   keeping the big ones, and none sits near the roads. Loose rocks stay only where they
   lead somewhere.
4. **Three clear layers** with open air between them: cloud sea, road level, heights.

The full version stays as it is, so we can always compare or go back.
