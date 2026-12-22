# How seamless online worlds stream land, players and state

Researched 22 December 2026. Written to guide a new Rust multiplayer engine:
a browser client (WebAssembly and WebGPU) and one Rust server process.

Our demo, for reference:

- 81 x 81 cells of 562.5 m, so 45.56 km a side and 2,076 square km.
- Players move at up to about 100 m/s, so a cell takes 5.6 seconds to cross.
- 120 FPS on an iPhone 17 Pro, so 8.3 ms per frame.
- Memory must never grow. Up to 1,000 players, about 100 to 200 visible.
- No NPCs, quests or combat.

## The short answer

1. **Keep a coarse copy of the whole world loaded, always.** World of Warcraft,
   Sunset Overdrive and Spider-Man all do this. It means the player can never
   outrun the land. At WoW's far-terrain density, our whole map is about 7 MB.
2. **Load a small square of detailed cells around the player.** Most games
   here use 3 x 3 to 5 x 5. Our cell size is already close to WoW's 488 m tile.
3. **The hitch comes from setting a cell up, not from reading it.** Insomniac
   measured this. Spread setup *and* removal over many frames.
4. **Let speed set the cell's byte budget.** Insomniac's sum is the one to
   copy: cell size, divided by speed, divided by cells loading at once.
5. **One process is enough for 1,000 players who only move.** Splitting a world
   across servers solves problems that we do not have.
6. **Send nearby players often and distant ones rarely.** Encode each player
   once per tick and copy those bytes to every viewer.

## How to read the evidence

Each claim is marked by how good its source is:

- **[dev]** the developer said it: a talk, blog, documentation or interview.
- **[code]** read directly from published source code.
- **[RE]** reverse engineering or a server emulator, not the developer.
- **[wiki]** the game company's own wiki, which users can also edit.
- **[notes]** someone else's written notes of a developer talk.
- **[second-hand]** press, a fan wiki, or a search extract of a page that I
  could not open. Treat these as weaker.
- **[ours]** my own arithmetic or advice.

Sources are listed by number near the end.

---

## 1. World of Warcraft

The nearest match to our land: a large outdoor height map, crossed very fast.

- **Unit.** A continent is up to 64 x 64 tiles. A tile is 533.33 yards (488 m)
  and holds 16 x 16 chunks of 33.33 yards (30 m). [RE] [1]
- **Files per tile.** Since the Cataclysm expansion, a tile is split into
  separate ground, texture and object files, plus a later detail-level file.
  Each kind of data can therefore be loaded separately. [RE] [1]
- **Far land.** One small file holds coarse heights for a whole continent. Each
  tile is a 17 x 17 grid plus a 16 x 16 grid between, 1,090 bytes in all.
  It is used for distant land and flight paths. [RE] [2]
- **How far.** In 2016 the Legion expansion moved full fog on the "Ultra"
  setting from 1,300 to 2,600 yards (2.4 km). Level 10 reached 3,500 yards
  (3.2 km). Blizzard did it by drawing fewer land and water vertices far away
  and by adding simpler distant trees and buildings. [dev] [3]
- **Memory.** The longer views were offered only in the 64-bit client, "due to
  memory considerations". [dev] [3] I found no published budget.
- **Hiding hitches.** Fog. Beyond the fog distance everything is fog-coloured,
  so land fades in rather than popping. [dev] [3]
- **Speed.** Blizzard says there is "a limit on how fast we could go since we
  have the dynamic loading", and that dragonriding was its first fast travel
  over large open land. [dev] [4] An add-on author measured up to 100 yards
  (91 m) per second in the Dragon Isles and 85 elsewhere, in October 2026. [RE]
  [5] The wiki lists 58 yards per second. [second-hand] [6]
- **Server: who sees whom.** The TrinityCore emulator uses the same 533-yard
  grid, with 8 x 8 cells in each. Its default sight range on continents is 100
  yards, which its authors describe as about the live game's value. Sight lists
  refresh every 1,000 ms. Land unloads after 5 idle minutes. [code, RE] [7]
- **Server: movement.** The emulator relays a movement message to players
  within sight range. [code, RE] [8] I found no reliable update rate.
- **Failure.** At the 2022 Dragonflight launch, one misplaced line made
  simulation servers recompute hidden records over 100 times a second. The
  result was lag and disconnects. [dev] [9]
- **Lesson for us.** A game shipping today moves players at about our speed
  over tiles of about our size. Our land plan is ordinary, not exotic. Copy
  its coarse always-loaded horizon.

## 2. Black Desert Online

- **Unit, distance, detail levels and memory.** No reliable source found. A
  community file decoder treats a world-map tile as 12,800 units. [RE] [10]
  That is a map picture tile. I found nothing showing that it is the unit in
  which land is streamed.
- **Hiding hitches.** Not documented. Asked in 2016 about scenery popping in,
  Pearl Abyss said: "Since our world is seamless and also very big, it was an
  unavoidable problem". [dev] [11]
- **Speed limit and server design.** No reliable source found.
- **Successor engine.** Press reports of a 2026 talk say that Crimson Desert
  loads by player position *and* direction of view. [second-hand] [12]
- **Failure.** Visible pop-in, as above.
- **Lesson for us.** Without a stand-in for unloaded scenery, players notice.
  The coarse horizon has to include large objects, not only the ground.

## 3. Guild Wars 2 (contrast: it has zones)

- **Unit.** A whole map, reached through a loading screen. A "megaserver"
  system chooses which copy of a map each player joins. [dev] [13]
- **Distance, detail levels, memory and speed limits.** No reliable source for
  its terrain found.
- **Server: who sees whom.** At launch the server capped how many characters it
  would report to each client, nearest first. ArenaNet said this was to limit
  bandwidth and client load. [dev, quoted in 14]
- **Failure.** In big battles, whole groups of enemies were invisible. ArenaNet
  removed the cap in 2013. In its place came settings for how many characters
  are drawn, and how well. The rest appear as name plates. [14, 15]
- **Capacity.** The wiki says that large battle maps have a limit "based on the
  server resources being used", followed by a queue. [second-hand] [16]
- **Lesson for us.** Never let a nearby player vanish because of a cap. Send a
  cheaper version instead, and let the client choose how to draw it.

## 4. New World

- **Unit, distance, detail levels and memory on the client.** No reliable
  source found.
- **Server division.** Each world has four entry servers, which hold the only
  public addresses. Behind them, seven simulation machines ("hubs") each own
  two separate squares of the map. Players are handed from hub to hub. [dev]
  [17]
- **Load.** One world holds 2,500 players, more than 7,000 AI creatures and
  hundreds of thousands of objects. It writes about 800,000 database records
  every 30 seconds. [dev] [17]
- **Rate.** The simulation runs 30 times a second. Amazon compares that with
  about 5 for a traditional MMO. [dev] [17] Bytes per player: not published.
- **Authority.** Clients send controller inputs, and the server runs physics
  and rules. [dev] [18]
- **Speed limit.** No source found.
- **Failure.** Bugs around waiting for client input led to invulnerable
  players. [dev, reported in 18] The game closes on 31 January 2027. [dev] [19]
- **Lesson for us.** Seven machines were needed for AI, objects and combat at
  30 Hz. We have none of those, so do not copy the hubs.

## 5. Ashes of Creation

Most detail here comes from extracts of a fan wiki that quotes livestreams. I
could not open the pages.

- **Client streaming.** No reliable source found.
- **Server division.** Server "workers" cover from about 5 x 10 km down to
  500 x 500 m when split. Workers next to each other keep copies ("proxies") of
  each other's characters near the border. [second-hand] [20]
- **Under load.** A busy worker cuts the distance at which it reports other
  characters from 150 m to 60 m. Splitting workers on the fly was meant to
  avoid that. It was tested in July 2025. [second-hand] [20]
- **Rates and bytes.** No source found.
- **Failure.** The studio closed in early 2026, weeks after early access. Press
  reports describe leadership and money problems. [second-hand] [21]
- **Lesson for us.** Shrinking the distance under load is a cheap safety valve
  that works in one process. Shrink the *rate* first, because players notice
  disappearing people more.

## 6. Star Citizen

- **Unit.** An "object container", such as a ship or a station, instead of a
  square of land. The server freezes containers with nobody near and stores
  their state in a database. [second-hand] [22] Sizes and distances: no
  reliable source.
- **Server division.** A separate "replication layer" holds the state of
  everything. Game servers each simulate a part of it. Exactly one server has
  authority over any object, and the others see a copy. [dev] [23]
- **Capacity.** The chairman reported shared copies of the game with up to 700
  players. The servers in each are assigned in advance. Assigning them by load
  was still a plan. [dev] [24]
- **Limits.** The developers say that how many players can see each other is
  "mainly dictated by the game client". They aimed for 100 at a reasonable
  frame rate. [dev] [23]
- **Rates, bytes and streaming speed limits.** No reliable source found.
- **Failure.** Lifts and traffic control, written before servers were split,
  broke when objects crossed between servers. [dev] [24]
- **Lesson for us.** Holding world state apart from connections is worth
  copying in miniature: one plain table of players, read by everything.
  Splitting it across servers is not. Drawing the crowd will limit us first.

## 7. EVE Online

- **Unit.** A solar system runs as one simulation. Inside it are "bubbles",
  which players call grids. Only things in the same bubble can interact. [dev]
  [25] In 2015 the base size went from 250 km to 8,000 km. [dev] [26]
- **Client loading, detail and memory.** No source found. It is mostly empty
  space, so it teaches little about land.
- **Rate.** One tick per second. [dev] [25]
- **Server cost.** In a 2010 test, moving objects took under 10% of the
  physics step. Most of the time went on working out which clients to tell, and
  on packing messages. [dev] [25]
- **The fix.** The old code repeated the same work for every pair of viewer and
  object. The new code gathers each bubble's changes once, packs them once, and
  copies the same bytes to every viewer. [dev] [27]
- **Overload.** The game clock slows. The 2011 design allowed fine steps, such
  as 98% speed. [dev] [28]
- **Failure.** With slow ticks and small grids, fast ships seemed to appear
  from nowhere. That was one reason for larger grids. [dev] [26]
- **Lesson for us.** Pack once, copy many times. Also choose the sight distance
  from closing speed, not from walking speed.

## 8. Albion Online

- **Unit.** About 600 "clusters" of roughly 1 square km each, with travel
  between them. It is one world, but not a seamless one. [dev] [29]
- **Client memory, detail and speed limits.** No reliable source found.
- **Server division.** Clusters are spread over game servers. A move between
  clusters goes through the database, even on the same machine. [dev] [29]
- **Threads.** Each cluster's game logic runs on one thread, to avoid locks.
  Network, database, logging and path-finding use other threads. [dev] [29]
- **Who sees whom.** A grid of 10 x 10 m cells. An object is added when it
  enters a player's inner area, and removed only when it leaves a larger outer
  area. This also stops cheating, since clients never get hidden data. [dev]
  [29]
- **Rate.** Event-driven, with no fixed tick. [dev] [29]
- **Capacity.** Up to 300 players, 500 creatures and 10,000 objects per
  cluster. [dev, 2016] [29]
- **Known failure.** None in the slides I read.
- **Lesson for us.** One simulation thread, with input and output elsewhere, is
  a shipped design. Take the two distances, one to enter and one to leave.

## 9. Genshin Impact (phones)

- **Land unit, distance, detail levels and memory.** No reliable source found.
  The developers' talks cover art, AI and level design. Chinese blog posts
  about its land loading give no source, so I did not use them.
- **Loading.** For the PS5 version, the team wrote its own graphics library and
  file loader. [dev, reported in 30]
- **AI on phones.** The target was 60 FPS with up to 30 NPCs taking 2 to 3 ms a
  frame. AI has three detail levels, and the lowest pauses. [notes] [31]
- **Data too big for a phone.** Path-finding data for about 70 square km came
  to roughly 6 GB, so path-finding moved to the server. [notes] [31]
- **Server.** There is no large shared world. From general knowledge, a hosted
  world holds at most four players. I did not find an official page for this.
- **Speed limit and failures.** No reliable source found.
- **Lesson for us.** Everything that moves on a phone needs a detail level and
  a fixed share of the frame, including animation, not only its mesh.

## 10. Where Winds Meet (phones)

- **Technical facts.** No reliable source found for streaming unit, distance,
  detail levels, memory, speed limits or server design, in English or Chinese.
- **What NetEase has said.** It uses an in-house engine, here used for a fully
  open world for the first time. [dev] [32]
- **Failures.** None documented.
- **Lesson for us.** It proves that a large open world can ship on iPhones, but
  not how. It gives us no number to design with.

## 11. Second Life

- **Unit.** A region of 65,536 square metres, which is 256 x 256 m. [wiki] [33]
- **Memory.** Bounded by rule: 22,500 basic objects in a full region, with
  higher and lower tiers. [wiki] [33]
- **Server division.** One simulator per region. Each also serves "child
  agents", people next door who can see in. [wiki] [34]
- **Rate.** 45 physics frames and normally 20 player updates a second, fewer in
  a crowd. Overload slows the simulation. [wiki] [34]
- **Capacity.** 100 people in a full region, 175 in an event region. [wiki]
  [33]
- **Who sees whom.** The server keeps an "interest list" and sends larger
  objects from further away. Its cost grows as people times changes. [wiki]
  [35] In 2012 it was changed to stop sending movement for things outside the
  camera's view. [second-hand] [36]
- **Speed limits.** No reliable source found.
- **Known failure.** Users report freezes of 3 to 5 seconds when people arrive
  next door. [second-hand, forum] [37]
- **Lesson for us.** Rank what you send by apparent size and view direction,
  not distance alone. Borders between servers cost work even when idle.

## 12. Roblox

The clearest public description of a bounded-memory rule. Page updated 18
December 2026.

- **Unit.** Regions of the world and whole models. The default minimum radius
  is 64 studs, and the default target radius is 1,024. [dev] [38]
- **Two radii.** Inside the minimum radius, things load first and never unload.
  The space between the two is a buffer for when the network stalls. Making the
  two equal removes the buffer and causes more pauses. [dev] [38]
- **Memory.** By default, land is dropped only when memory runs low. Roblox now
  recommends dropping it past the target radius anyway, to prevent running out
  of memory. The furthest goes first. [dev] [38]
- **Hiding hitches.** Distant models and people keep a light stand-in when the
  real one is gone. All parts of a model switch together. [dev] [39]
- **Prediction.** An optional mode loads places the player is likely to need
  soon. It is skipped on weak devices. [dev] [38]
- **If loading falls behind.** The recommended setting pauses a player who
  leaves the loaded area. [dev] [38]
- **Known failure.** Moving objects with many parts arrive as one unit and can
  cause network and CPU spikes. [dev] [38]
- **Rates and speed limits.** Not stated on these pages.
- **Lesson for us.** Unload by a rule, not under pressure. By the time a phone
  browser is short of memory, it is too late.

## 13. Fortnite

- **Unit.** For Chapter 6: a 2 x 2 km map, about 100,000 objects, 128 m cells
  and a 256 m loading range, less on weak devices. Beyond that, merged
  stand-ins in two layers. [dev, but read only as a search extract] [40]
- **Memory.** Epic's guide ranks three cases. No streaming uses the most
  memory, streaming with stand-ins is in the middle, and streaming alone uses
  the least. [dev] [41]
- **Hitches.** Unreal gives level setup a time budget per frame, reported as 5
  ms by default. Developers report overshoot, because the clock is checked only
  between steps. [second-hand] [42]
- **Who sees whom.** A match starts with 100 players and about 50,000 networked
  objects. Asking each object about each client was too slow. Instead, grid
  cells hold ready-made lists, and still objects sit in their own list. [dev]
  [43]
- **Rate.** In 2018 the server went from 20 to 30 ticks a second. A client's
  own movement was sent at 20 a second early in a match, and 33 once 24 players
  were left. Distant, hidden and still players were sent less often. [dev,
  reprinted in 44]
- **Speed limits and bytes.** No reliable source found.
- **Known failure.** Pairwise checks overloaded the server CPU, as above.
- **Lesson for us.** 20 movement messages a second was enough for a hugely
  successful shooter. Vary the rate by distance and motion.

## Others that taught more

### 14. Sunset Overdrive and Marvel's Spider-Man (single player)

The best evidence anywhere on speed against streaming. Both talks are by Elan
Ruskin of Insomniac Games.

| | Sunset Overdrive | Spider-Man |
|---|---|---|
| Top speed | 14 m/s | 32 m/s |
| Unit | 110 m hexagon | 128 m square |
| Count | 120 | 700 |
| Kept loaded | 7, up to 10 moving | about 3 x 3 |
| Loading at once | up to 3 | up to 5 |
| Time per unit | 1.6 s target | 1.33 s (0.8 s worst) |

Sources: [dev] [45], [46].

- **Detail levels.** Sunset kept a low version of every hexagon loaded, always.
  Those and their textures took 500 MB. A middle level was never built, for
  lack of time. [dev] [45]
- **Hitches.** "The limiting factor on how fast we could stream the world was
  runtime initialization." Setup caused a 180 ms hitch on each new hexagon.
  Spreading it out made it 3 ms a frame, in "a painful retrofit". Removal was
  never spread out. [dev] [45]
- **Late detail.** Spider-Man's tiles got 20 MB up front and 20 MB later. The
  big textures wait, since motion blur hides them at speed. Small objects load
  only when the disk is idle. [dev] [46]
- **Order.** Going straight, only the three tiles ahead matter. If the player
  turns, there is still time to load the others. [dev] [46]
- **Failures.** Some spots right at the speed limit had enemies missing. AI
  characters fell through unloaded ground. Spider-Man hoped for no loading
  spinners at all, then gave up. [dev] [45] [46]
- **Server.** None.
- **Lesson for us.** Do the time sum before choosing a cell's contents. Build
  spread-out setup *and removal* on day one.

### 15. BitCraft Online

A seamless-looking MMO whose server is Rust, compiled to WebAssembly. Its full
source is public, which makes it the best code to read next.

- **Unit.** Chunks of 32 x 32 hexagon tiles, 554 x 480 world units. [code] [47]
  That is close to our cell, if a unit is about a metre.
- **How far.** Land for 5 x 5 chunks. Players and objects for only 3 x 3. When
  the player changes chunk, chunks in both squares are kept and only the
  difference is fetched. [code] [48]
- **Movement.** A message says where from, where to, how long and when. The
  server checks distance, speed and time, with some slack for lag. It refuses
  steps of more than 7 small tiles and any speed over 100 units a second. It
  does not repeat the walk itself. [code] [49]
- **Server division.** Each region is its own server module, and in May 2025
  crossing between regions showed a loading screen. [dev] [50] A wiki says
  several hundred players per region. [second-hand] [51]
- **Detail.** The client source has a separate builder for low-detail land.
  [code] [58]
- **Hitches, memory, bytes and streaming speed limits.** No account found.
- **Known failure.** Crossing regions was not seamless, as above.
- **Lesson for us.** Players and land deserve different distances. A Rust
  server that checks movement claims is a workable, shipped model.

### 16. No Man's Sky

- **Unit.** Blocks of 32 voxels a side, 1 m each, stored as 36 to avoid cracks
  at the edges. Each voxel takes 6 bytes. [notes] [52]
- **Detail.** Six levels, each twice as coarse, in a tree, plus an even coarser
  one. [notes] [52]
- **How far.** A rough version of everything comes first. Finer blocks follow
  by priority, near ones and those in front of the camera first. [notes] [52]
- **Hitches.** Generation runs on worker jobs. Only a few steps touch the main
  thread. [notes] [52]
- **Memory.** One tree is reused when moving between planets. [notes] [52]
- **Server, speed limits and failures.** Not covered in these notes.
- **Lesson for us.** Rough first, then refine. Any missing cell should always
  have something drawn in its place.

### 17. Asheron's Call (1999)

- **Design.** A seamless outdoor world on several servers, with land shared out
  by processor load. [dev] [53]
- **Hiding hitches.** It loads constantly in the background and draws objects
  from far enough away to reduce popping, without fog. [dev] [53]
- **Unit, detail, memory, rates and failures.** Fan sources disagree on the
  size of its land blocks, so I give no number.
- **Lesson for us.** This has been a solved kind of problem for 27 years.

---

## Comparison tables

"?" means that no reliable source was found.

### Land on the client

| Title | Unit | Kept near | Far view |
|---|---|---|---|
| World of Warcraft | 488 m tile | ? | coarse file, fog |
| Black Desert | ? | ? | ? |
| Guild Wars 2 | whole map | whole map | ? |
| New World | ? | ? | ? |
| Ashes of Creation | ? | ? | ? |
| Star Citizen | container | ? | ? |
| EVE Online | bubble | one bubble | not land |
| Albion Online | 1 sq km zone | ? | none needed |
| Genshin Impact | ? | ? | ? |
| Where Winds Meet | ? | ? | ? |
| Second Life | 256 m region | user's choice | ? |
| Roblox | region, model | 64-1,024 studs | light stand-ins |
| Fortnite | 128 m cell | 256 m | merged stand-ins |
| Sunset Overdrive | 110 m hexagon | 7 to 10 | low copy, always |
| Spider-Man | 128 m tile | 3 x 3 | low copy, always |
| BitCraft | 554 x 480 units | 5 x 5 | low-detail mesh |
| No Man's Sky | 32 m block | by priority | 6+ levels |
| **Ours (advice)** | **562.5 m cell** | **3 x 3** | **coarse, always** |

### Speed against streaming

"Time to cross" is speed against unit size. [ours]

| Title | Top speed | Unit | Time to cross |
|---|---|---|---|
| Sunset Overdrive | 14 m/s | 110 m | 7.9 s |
| Spider-Man | 32 m/s | 128 m | 4.0 s |
| World of Warcraft | 91 m/s, measured | 488 m | 5.3 s |
| **Ours** | **100 m/s** | **562.5 m** | **5.6 s** |

### Players on the server

| Title | Players per space | Rate | Split |
|---|---|---|---|
| World of Warcraft | ? | ? | copies of the world |
| Guild Wars 2 | set by load | ? | copies of each map |
| New World | 2,500 | 30 Hz | 7 hubs |
| Ashes of Creation | ? | ? | split workers |
| Star Citizen | up to 700 | ? | fixed servers |
| EVE Online | thousands | 1 Hz | one per system |
| Albion Online | 300 per zone | events | about 600 zones |
| Second Life | 100 to 175 | 20 Hz | one per region |
| Fortnite | 100 | 30 Hz | one per match |
| BitCraft | several hundred | per move | one per region |
| **Ours (advice)** | **1,000** | **20 Hz** | **none** |

EVE's largest count in one system in the 2014 battle of B-R5RB was 2,670, with
the clock slowed to 10%. [second-hand] [54]

---

## What most of them share

1. **A square or hexagonal grid** decides what is loaded.
2. **Two or more distances.** Detailed and close, rough and far.
3. **A stand-in for whatever is missing**, so there is never a hole.
4. **Different distances for land and for players.** Land is seen for
   kilometres. Players are reported for about 100 m in WoW and 150 m in Ashes.
5. **Load at one distance, drop at a larger one**, so that standing on a border
   does not cause repeated loading. Albion states it plainly.
6. **Setup spread over frames.**
7. **Rates that vary** by distance, motion or crowding.
8. **A plan for overload.** EVE and Second Life slow time, Ashes shrinks
   distance, Fortnite lowers rates, and Guild Wars 2 queues players.
9. **Crowds are the hard case, not land.** Nearly every known failure above
   involves many people in one place, or work done once per pair.

## What fits our demo

- **The whole-world coarse layer.** At WoW's 1,090 bytes per tile, our 6,561
  cells need 7.15 MB, with a height every 35 m. Load it before play starts and
  never drop it. [ours]
- **Fixed cell slots.** Reserve every slot at startup and reuse them. A square
  of 5 x 5 slots allows a full-detail 3 x 3 with room for late removal.
  WebAssembly memory can grow but cannot shrink, so this matters more for us
  than for native games. [ours]
- **Insomniac's time sum.** With a 3 x 3 square at 100 m/s: [ours]

  | Direction | New cells per crossing | Time for each |
  |---|---|---|
  | Straight | 3 | 1.9 s |
  | Diagonal | 5 | 1.1 s |

  On a 20 Mbit/s phone link, five cells in 5.6 s allows 2.8 MB each at most.
  Aim for 1 MB or less, to leave room for bad signal and other traffic.
- **A smaller setup budget than consoles.** Insomniac's 3 ms a frame would be
  36% of our 8.3 ms. Aim for about 1 ms, and give removal the same treatment.
  [ours]
- **Order by direction of travel.** Cells ahead first, then the sides.
- **Late detail.** Load grass, small rocks and sharp textures last. At 100 m/s
  nobody can see them.
- **Fog or haze** to blend the detailed and coarse land.
- **Pausing as a last resort.** Because the coarse ground is always there, a
  slow network should give blurry land, not a stopped player. Collision must
  work on the coarse heights too, or the board will jump when detail arrives.

## What is wasted effort at our size

| Pattern | Why we can skip it |
|---|---|
| Splitting one world over servers | 1,000 moving players fit one process |
| Handing players between servers | no borders to cross |
| Copies of the world or map | the aim is to be together |
| Slowing the game clock | no combat queue to protect |
| Loading corridors and lifts | open land, nowhere to hide them |
| Duplicating files for seek time | no spinning disk or disc |
| Trees of merged objects | one coarse layer is enough to start |
| Land sent by the game server | land never changes; use static files |
| A state database per tick | nothing but position to save |

Second Life and Roblox stream land from the server because users change it.
Ours is fixed, so it should be ordinary cached files, downloaded beside the
game connection. The server then needs only heights for checking movement.

---

## Server advice: one process, up to 1,000 players

All of this section is my own advice and arithmetic, using the evidence above.
Measure before trusting it.

### First, a design warning

1,000 players spread evenly over 2,076 square km gives **1.5 people within 1
km**. The world will feel empty. Seeing 100 to 200 people happens only if the
design gathers them: shared start points, routes, or races. So plan for two
states: nearly alone, and everyone in one place.

### Shape

- One simulation thread owns a single flat table of players. Network reading
  and writing run on other threads. This is Albion's arrangement.
- Tick at 20 Hz. Second Life updates people at 20 Hz, and Fortnite sent client
  movement at 20 Hz. At 100 m/s that is 5 m a tick, so clients must smooth
  motion between updates.
- Clients simulate their own board and send position, velocity and time. The
  server checks speed, ground height and elapsed time, as BitCraft does. With
  no combat, there is little to gain by cheating.

### Who sees whom

- Keep a simple grid. Our 562.5 m land cell works: check the 3 x 3 cells or
  5 x 5 cells around the viewer, then the true distance.
- **Appear at about 1,000 m and vanish at about 1,150 m.** Two boards can close
  at 200 m/s, so 1,000 m gives 5 seconds of warning. A 1.8 m person at that
  distance is about 2 pixels tall on the phone, so the arrival is invisible.
- Refresh the lists 4 or 5 times a second, not every tick.
- The worst case is everyone within one area. That is 1,000 x 1,000 distance
  checks, or 20 million a second even at the full tick rate. That is small work
  for one modern core over a flat table, so no clever index is needed.
- Cap the detailed list at 200. Past that, keep sending the rest at a very low
  rate, drawn as simple shapes. Do not drop them, which was Guild Wars 2's
  mistake. Use a margin before swapping people at the cap, or they will
  flicker.

### What to send

One moving player fits in about 16 bytes:

| Field | Bits |
|---|---|
| Player number (0 to 1,023) | 10 |
| Cell, as column and row modulo 8 | 6 |
| Position in cell, 3 x 16 bits (about 1 cm) | 48 |
| Velocity, 3 x 11 bits | 33 |
| Facing and lean | 20 |
| Flags, such as jump and brake | 8 |
| **Total** | **125** |

This matches published practice. Glenn Fiedler's networking articles reduce an
object's position, turn and speed from 40 bytes to 10 before any
"what changed" compression. [55]

Nothing in this record depends on who is looking. The cell pattern repeats only
every 4.5 km, far beyond sight, so the client can always tell which cell is
meant. Each player can therefore be packed once per tick, and the same 16 bytes
copied to every viewer. This is EVE's fix: 1,000 packings a tick instead of
150,000.

### Bandwidth

Suggested rates for 150 visible players: the nearest 20 at 20 Hz, the next 50
at 10 Hz, and the last 80 at 4 Hz.

| Plan, 16 bytes each | Per player | 1,000 players |
|---|---|---|
| 150 visible, all at 20 Hz | 384 kbit/s | 384 Mbit/s |
| 150 visible, mixed rates | 156 kbit/s | 156 Mbit/s |
| 200 visible, mixed rates | 189 kbit/s | 189 Mbit/s |
| All 1,000 visible at 20 Hz | 2,560 kbit/s | 2,560 Mbit/s |

- The 200 row uses 20, 60 and 120 people in the three groups. Add roughly 11
  kbit/s per player for packet headers.
- On a 1 Gbit/s server, the mixed plan uses about a sixth of the link. Sending
  everything at 20 Hz uses about 40%.
- Give every packet a fixed size limit. Fill it by a score that rises each tick
  an entry waits, so that nobody is starved. Fiedler calls this a priority
  accumulator. [56]
- Smooth nearby players with about 100 ms of delay. Far ones at 4 Hz need
  prediction from velocity. A change of 10 m/s per second unseen for 250 ms is
  0.3 m of error, invisible at that range.

### Transport

- Safari 26.4 added WebTransport. [57] It offers unordered messages, which suit
  positions, since a newer position makes a lost one useless.
- Keep WebSocket as the fallback. One lost packet then holds up everything
  behind it, so watch for a growing queue and drop old positions on the server.

### When overloaded

In this order: lower the far group's rate, then the middle group's rate, then
the cap of 200 detailed players, then the sight distance. Never slow time, and never hide the
nearest people.

### Memory

Fixed arrays for 1,024 players, a fixed 1,024-entry visible set for each, and a
fixed-size send buffer for each connection. A slow client loses old positions.
It must never make the server's memory grow.

---

## Suggested first tests

1. Fly diagonally at 100 m/s for 30 minutes. Memory must be flat, and no frame
   may exceed 8.3 ms.
2. Repeat on a slowed network. Land should blur and never stop the player.
3. Turn around at full speed on a cell border, again and again.
4. Put 1,000 simulated players in one square km. Measure the server tick and
   the bytes sent to each.
5. Bring two players together head-on at 200 m/s and film the arrival.

---

## Sources

All were read on 22 December 2026 unless marked as an extract.

1. [ADT land format, warcraft-rs](https://warcraft-rs.readthedocs.io/en/latest/formats/world-data/adt.html), undated.
2. [WDL far-land format, warcraft-rs](https://warcraft-rs.readthedocs.io/en/latest/formats/world-data/wdl.html), undated.
3. [Engineer's Workshop: Extended Draw Distance, Blizzard](https://worldofwarcraft.com/en-us/news/20139979), 3 June 2016.
4. [Undermine engineering interview, VideoGamer](https://www.videogamer.com/?p=1142729), 26 February 2025.
5. [Skyriding speed measurements, TwintopInsanityBar](https://github.com/Twintop/TwintopInsanityBar/pull/854), October 2026.
6. [Movement, Warcraft Wiki](https://warcraft.wiki.gg/wiki/Movement), undated.
7. TrinityCore, current code: [grid sizes](https://raw.githubusercontent.com/TrinityCore/TrinityCore/master/src/server/game/Grids/GridDefines.h), [sight distances](https://raw.githubusercontent.com/TrinityCore/TrinityCore/master/src/server/game/Entities/Object/ObjectDefines.h), [server settings](https://raw.githubusercontent.com/TrinityCore/TrinityCore/master/src/server/worldserver/worldserver.conf.dist).
8. [Message relay, TrinityCore 3.3.5](https://raw.githubusercontent.com/TrinityCore/TrinityCore/3.3.5/src/server/game/Entities/Object/Object.cpp), current code.
9. [An Engineering Update on the Dragonflight Launch, Blizzard](https://us.forums.blizzard.com/en/wow/t/an-engineering-update-on-the-dragonflight-launch/1437657), 8 December 2022.
10. [Black Desert file formats, bdo-data-extractor](https://github.com/iDevelopThings/bdo-data-extractor/blob/main/FORMATS.md), 2026.
11. [Pearl Abyss interview, DualShockers](https://www.dualshockers.com/black-desert-online-interview-pearl-abyss-talks-dark-elves-future-updates-fixes-and-much-more/), 11 September 2016.
12. [Crimson Desert at gamescom dev, One More Game](https://onemoregame.ph/2026/08/crimson-desert-open-world-gamescom-2026/), 27 August 2026.
13. [The Megaserver System, ArenaNet](https://guildwars2.com/en/news/the-megaserver-system-guilds-and-the-future), April 2014. Extract only.
14. [The End of Culling, quoting Habib Loew of ArenaNet](https://taugrim.com/2013/03/15/the-end-of-culling-in-guild-wars-2-a-k-a-choose-your-own-lag/), 15 March 2013. The original post is gone.
15. [Culling, Guild Wars 2 Wiki](https://wiki.guildwars2.com/wiki/Culling), undated.
16. [World vs World, Guild Wars 2 Wiki](https://wiki.guildwars2.com/wiki/World_vs_World), undated.
17. [The Unique Architecture behind New World, AWS](https://aws.amazon.com/blogs/gametech/the-unique-architecture-behind-amazon-games-seamless-mmo-new-world), 6 April 2022.
18. [New World is not client authoritative, NME](https://www.nme.com/news/gaming-news/new-world-is-not-client-authoritative-but-server-based-says-amazon-3083389), 31 October 2021.
19. [The Future of New World, Amazon](https://newworld.com/en-us/news/articles/the-future-of-new-world-aeternum-what-to-expect), January 2026. Extract only.
20. Ashes of Creation Wiki: [IntrepidNET](https://ashesofcreation.wiki/IntrepidNET) and [Dynamic gridding](https://ashesofcreation.wiki/Dynamic_gridding), undated. Extracts only.
21. [Ashes of Creation collapses, Dexerto](https://www.dexerto.com/gaming/ashes-of-creation-collapses-just-weeks-after-early-access-launch-as-studio-shuts-down-3312539/), early 2026. Extract only.
22. [Object Container Streaming, Star Citizen Wiki](https://starcitizen.tools/Object_Container_Streaming), undated.
23. [Server Meshing and Persistent Streaming Q&A, Cloud Imperium](https://api.star-citizen.wiki/comm-links/18397), after CitizenCon 2951 (2021).
24. [Letter from the Chairman, Cloud Imperium](https://api.star-citizen.wiki/comm-links/20960), reviewing 2025. The mirror shows a 2026 date.
25. [Drakes of Destiny part 1, CCP](https://www.eveonline.com/news/view/fixing-lag-drakes-of-destiny-part-1-1), 10 December 2010.
26. [Grid Sizes & You, CCP, reprinted](https://evenews24.com/2015/12/08/dev-blog-grid-sizes-you/), 8 December 2015.
27. [Drakes of Destiny part 2, CCP](https://www.eveonline.com/news/view/fixing-lag-drakes-of-destiny-part-2-1), 11 December 2010.
28. [Introducing Time Dilation, CCP](https://eveonline.com/article/introducing-time-dilation-tidi), 22 April 2011.
29. [Albion Online: Software Architecture of an MMO, David Salz](https://www.slideshare.net/slideshow/albion-online-software-architecture-of-an-mmo-talk-at-quo-vadis-2016-berlin/62724504), Quo Vadis 2016. Read through an automatic summary of the slides.
30. [Genshin Impact on PS5, GamesRadar](https://www.gamesradar.com/genshin-impact-devs-were-impressed-by-exciting-features-and-technologies-on-ps5/), 2021.
31. [Genshin Impact AI talk at GDC 2021, Famitsu](https://www.famitsu.com/news/202107/22228078.html), July 2021, in Japanese.
32. [Where Winds Meet interview, 80 Level](https://80.lv/articles/how-netease-built-an-authentic-wuxia-open-world-in-where-winds-meet), 30 March 2026.
33. [Limits, Second Life Wiki](https://wiki.secondlife.com/wiki/Limits), undated.
34. [Statistics, Second Life Wiki](https://wiki.secondlife.com/wiki/Viewerhelp:Statistics), undated.
35. [Interest List test, Second Life Wiki](https://wiki.secondlife.com/wiki/Interest_List_test), undated.
36. [Interest List update, Inara Pey](https://modemworld.me/2012/12/02/sl-project-news-week-483-interest-list-update/), 2 December 2012.
37. [Child-agent issues, Second Life forum](https://community.secondlife.com/forums/topic/433249-child-agent-issues/), undated. Extract only.
38. [Instance streaming, Roblox](https://create.roblox.com/docs/en-us/workspace/streaming), updated 18 December 2026.
39. [SLIM, Roblox](https://create.roblox.com/docs/en-us/workspace/streaming/slim), updated 18 December 2026.
40. [World Building Guide, Epic](https://dev.epicgames.com/community/learning/knowledge-base/r6wl/unreal-engine-world-building-guide), about 2025. Extract only.
41. [Streaming and HLODs in UEFN, Epic](https://dev.epicgames.com/documentation/en-us/uefn/streaming-and-hlods-in-unreal-editor-for-fortnite), undated.
42. [Level Streaming Hitching Guide, Epic](https://dev.epicgames.com/community/learning/tutorials/qpll/unreal-engine-level-streaming-hitching-guide) and [a developer forum thread](https://forums.unrealengine.com/t/world-partition-streaming-performance/2577446), undated. Extracts only.
43. [Replication Graph, Epic](https://dev.epicgames.com/documentation/unreal-engine/replication-graph-in-unreal-engine), undated.
44. [Fortnite State of Development V5, reprinted by Dexerto](https://www.dexerto.com/fortnite/fortnite-battle-royale-state-of-development-v5-new-respawn-playground-mode-controller-settings-and-more-89059/), 2018.
45. [Streaming in Sunset Overdrive's Open World, Elan Ruskin](https://archive.org/stream/GDC2015Ruskin/GDC2015-Ruskin_djvu.txt), GDC 2015. Slides with speaker notes.
46. [Marvel's Spider-Man: A Technical Postmortem, Elan Ruskin](https://www.dropbox.com/s/cngcqlvb8zoqxq5/ElanRuskin_gdc2019_marvels_spider-man_preliminaryexport.pdf?dl=0), GDC 2019, slides. Also [Tyler Young's notes](https://tylerayoung.wordpress.com/2019/04/01/marvels-spider-man-a-technical-postmortem/), 1 April 2019.
47. BitCraft: [chunk size](https://raw.githubusercontent.com/clockworklabs/BitCraftPublic/HEAD/Assets/_Project/Scripts/Lib/Game/Hex/HexMetrics.cs) and [tiles per chunk](https://raw.githubusercontent.com/clockworklabs/BitCraftPublic/HEAD/Assets/_Project/Scripts/Lib/ProtobufExtensions/TerrainChunk.cs), code of December 2026.
48. BitCraft: [what a client subscribes to](https://raw.githubusercontent.com/clockworklabs/BitCraftPublic/HEAD/Assets/_Project/Scripts/GameSystems/Initialization/SubscriptionQueries.cs), code of December 2026.
49. BitCraft: [movement](https://raw.githubusercontent.com/clockworklabs/BitCraftPublic/HEAD/BitCraftServer/packages/game/src/game/handlers/player/player_move.rs) and [movement checks](https://raw.githubusercontent.com/clockworklabs/BitCraftPublic/HEAD/BitCraftServer/packages/game/src/game/reducer_helpers/move_validation_helpers.rs), code of December 2026.
50. [Early Access features, Clockwork Labs](https://bitcraftonline.com/news/early-access-key-new-features-pt-1), 16 May 2025.
51. [Region, BitCraft Wiki](https://bitcraft.wiki.gg/wiki/Region), undated.
52. [Notes on Innes McKendrick's No Man's Sky talk, GDC 2017](https://www.jianshu.com/p/ea0fbd7abd6d), undated, in Chinese.
53. [Classic Postmortem: Asheron's Call](https://www.gamedeveloper.com/design/classic-postmortem-i-asheron-s-call-i-), reprinted 2 November 2015.
54. [Battle of B-R5RB, Wikipedia](https://en.wikipedia.org/wiki/Battle_of_B-R5RB), undated. Extract only.
55. [Snapshot Compression, Glenn Fiedler](https://gafferongames.com/post/snapshot_compression/), undated.
56. [State Synchronization, Glenn Fiedler](https://gafferongames.com/post/state_synchronization/), undated.
57. [Safari 26.4 release notes, Apple](https://developer.apple.com/documentation/safari-release-notes/safari-26_4-release-notes), 2026.
58. BitCraft: [low-detail land builder](https://raw.githubusercontent.com/clockworklabs/BitCraftPublic/HEAD/Assets/_Project/Scripts/GameSystems/HexTerrain/LowDetailHexTerrainMeshBuilder.cs), code of December 2026.

---

## What I could not verify

**Sources that would not open**

- **wowdev.wiki**, the main WoW format wiki, refuses automated readers. I used
  another reverse-engineering project and the TrinityCore code. Neither covers
  the modern detail-level file, nor says how many tiles the client keeps loaded.
- **YouTube** refused transcripts. I did not see the No Man's Sky, Genshin or
  Spider-Man recordings, and relied on slides and written notes.
- **Epic's World Building Guide**, the Ashes of Creation wiki and a few others
  opened only as search extracts. The Fortnite 128 m and 256 m figures and the
  Ashes 150 m and 60 m figures need a check by eye.

**Things with no reliable public source**

- Black Desert, New World, Ashes, Genshin Impact and Where Winds Meet: how the
  client streams land, in any useful detail.
- **Phones:** I found no trustworthy memory or streaming budget from any phone
  open world. This is the largest gap for our project. We must measure our own
  limits on the iPhone 17 Pro.
- **Bytes per player:** no title here publishes them. Every bandwidth figure
  for our game is my arithmetic.
- WoW's movement rate, its players per world copy, and its current sight range.
  The 100-yard figure comes from emulator authors.
- Star Citizen's server count, tick rate and streaming distances. Fan reports
  from late 2026 describe servers starting on demand. I could not confirm them.
- Whether one BitCraft world unit equals one metre.

**Things I did not test**

- The one-thread server claim, the 1 ms setup budget, the 1 MB cell target and
  the 1,000 m sight distance. They follow from the evidence and simple sums,
  but nothing was built or run.
- How much memory Safari allows a page on this phone, and how well its new
  WebTransport support works in practice.
