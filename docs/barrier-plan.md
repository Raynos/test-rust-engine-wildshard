# The barrier: a zone is beamed into the world

A plan for Engine 2.6, and before it a full audit of everything that loads. Written 30 December 2026.
Checked against `main` at `b90e7cad1`; release 61.2 is online. Line numbers are of that commit.

How sure each number is:

- **[M]** measured, and written down in the repo by whoever measured it. I measured nothing myself.
- **[R]** read in the code or in a data file.
- **[K]** reckoned from such numbers.
- **[G]** a guess. Nobody should build on it before trying.

---

> **The look in this plan is refused.** Jake saw pictures of all three looks on 30 December 2026: "all three are bad". The light model, the panes and the curtain (One page, B4,
> B5, steps 0, 4, 5 and 8, decision 1) don't get built as they stand here. What Jake wants instead stands in [engine-2.6.md](engine-2.6.md): the zone is built from its four corners
> to its centre. The audit (part A), when a zone counts as loaded (B1), the solid part (B6), the failures (B7) and loading ahead (B8) still hold.
>
> **State on 30 December 2026: a plan. Nothing of it is built.** Jake has answered all five decisions in B10: none of the three looks, phones load nothing ahead, no "Go in as it is" button,
> only the Village is fractured for now, and a jump lands on the road in front of the zone.
> Where a chapter below still has that button or loads the city ahead on phones, B10 counts. In [engine-2.6.md](engine-2.6.md) stand Jake's own words.

# One page

**What the owner wants.** Splintered worlds. Whoever comes to a zone that isn't all here stands before a barrier. Behind it the
zone is beamed into the world, from 0 to 100 %. Nobody gets in before that. It must be magical.

**What is true today.**

- Hardly anything stops anybody. One walks, rides and flies into a zone of which almost nothing is here. Only on foot one is held where
  the solid ground right underfoot is missing. [R]
- A journey by the map lets go after 10 seconds, as soon as the nearest 30 m stand, sharp or not. How much of the zone is missing beyond
  them doesn't matter (`web/menu.js:16`, `:480`; `crates/client/src/world.rs:1881-1908`). [R]
- Nine Dragon City is never loaded ahead. It begins when one is about 1.1 km from it, or has just jumped there. [R]
- The number on the way ("N MB to come") is not the city's. It is that of all zones around it. [R]
- So the bad arrival on the phone has a likely cause: about 48 MB begin at the jump, the picture is let go after 10 s, and
  shaders are made one after another. [K] The good case was measured on 30 December: with the city already stored, an iPhone 13 had it
  sharp 5.4 s after the jump (`NEXT.md` 2.3). [M] That speaks for the download as the cause. The bad case, nothing stored, isn't measured.

**The look I propose: the light model.** The locked zone stands there as a survey hologram: dark glass with fine lines of light, in the
zone's own colours. A bright front climbs through it. Below the front the zone has its real colours, above it is still light. The height
of the front is the true percent. Around it stands a thin wall of light, faint from afar and strong where one stands. At 100 % the wall
flares, breaks, and the real zone is there.

- Fractured zones of the original world: the wall is broken glass, and the splinters fly together.
- Mad gods' zones: the wall is drawn in rings and signs, turning, as if somebody was writing the zone.

**When a zone counts as loaded.** All of its file that this device keeps is on the disk. The solid ground at the way in is ready. Its
shaders are made. What stands within 100 m is sharp. People, voices, music and far detail may come a moment later.

**What it costs.** Download: 0 bytes, it uses what already ships. Memory: under 0.1 MB [K]. Time on the card while a wall is in the
picture: about 0.1 to 0.2 ms on a Mac, 0.2 to 0.4 ms on an iPhone 13 [G]. With nothing locked nearby: nothing.

**How it is seldom seen.** Once the start is done and the line is quiet, the city and then the other zones are fetched to the disk. After
that a barrier is met only by whoever is faster than their line, or jumps.

**The first three steps.**

1. The wall stands, with the true percent on it. Nothing is stopped yet.
2. Nobody gets in: on foot, by board, flying, by a jump, by a link. With a way out for each thing that can fail.
3. The city and the other zones come ahead of time.

Then the beaming-in itself, the opening, the sound, and the phones' shaders.

**Before any of it is built** the owner sees three pictures, and somebody measures the bad case: a jump to
the city on a real iPhone with nothing stored.

---

# Part A. The audit: everything that loads

## A1. The visit, from the first byte

### 1. The page

| What | Size | Seen or heard meanwhile |
|---|---|---|
| Page scripts in `web/` | 0.4 MB before packing [R] | picture, bar |
| Engine (WASM), loaders | not looked up for 61.2 | picture, bar |
| World file, far records | about 3.2 KB packed a record | bar at up to 5 % |
| Menu pictures | about 0.05-0.15 MB each | the still picture |

- `tools/pages/isolate.js` is the service worker. A first visit loads the page twice, by way of `first.html`, because shared memory
  needs headers that the host doesn't send. It uses that time: a list of files (`BEGIN`, line 19) starts at once, at most 16 MB may
  wait (`:25`), for 20 s at most (`:27`). [R] **Good, keep it.**
- It keeps the page's files, the world file, floors, heroes and music by the hash of their content. The zones' pieces are not in it. They
  have a store of their own (section 10). [R]
- The site is a plain file host. The page asks for parts of files, without the browser's own cache (`no-store`). A check with `If-Range` can't
  be used there, because the host's ETags differ from one server to the next. Each file is known by its size, each piece by a checksum. [R]

### 2. Shaders

- A shader goes through five states: waiting, being made, warming up with a hidden draw, ready, dropped (`crates/gpu/src/scheduler.rs`). [R]
- `docs/architecture.md` says 16 are made at once. The code says 4, and 1 where there is a helper. Phones in Safari have one maker
  (`crates/client/src/params.rs:844`). **Docs and code differ.** [R]
- Until a zone's own shader is ready, the engine draws its plain painted look (`renderer.rs:1940`). Nothing is ever a hole. **Good.** [R]
- On an iPhone 17 Pro a first visit to release 50 stood for over three minutes while shaders were made, 1.5 to 4.6 s each
  (`docs/engine-2.6.md`, part 6). [M] On an iPhone that has them stored nobody sees this. So a test on a used phone proves nothing.
- Phones make a zone's own shaders only once the camera is in it (`has_near_shaders`, `crates/client/src/world.rs:1928`). [R]

### 3. The loading screen, and whether it tells the truth

- PLAY waits until all of the 5 x 5 cells around is here, the picture is sharp and the ground stands (`web/loading.js`, `enough()`,
  about line 288). If nothing gets further for 30 s it lets go anyway (`:279`, `:297`). [R] **Good.**
- The bar never goes back (`:1252`). 80 % of it is bytes, 20 % is time that is estimated (`:1146-1147`). That last part is a guess dressed as a
  count, but a fair one. [R]
- The total on it is wrong today. It counts 425 MB where 527 are loaded (`NEXT.md` 2.1). A cure is built and in its last tests. [M]
- A first visit to 61.2 at a simulated line: in after 27.9 s in Chrome, 25.3 s in Safari's engine as an iPhone, 24.8 s on a Mac
  (`docs/release-61.2.md`). A second visit to 61.1: PLAY after 0.3 s. Held to a slow line: 185 s. [M]

### 4. Zone files

One file for each kind of zone. Cells of the same kind share it. 27 kinds, 81 x 81 cells, 562.5 m from one to the next.

| Loaded in all | Release 61.1 [M] | 61.2, reckoned [K] |
|---|---:|---:|
| Computer, at the plain host | 796.8 MB | 810.6 MB |
| Computer, at our own address | 796.8 MB | 821.2 MB |
| Phone | 627.6 MB | 641.5 MB |

| Zone | Computer | Phone |
|---|---:|---:|
| Nine Dragon City, with people | about 231 MB | about 48 MB |
| Cratefall | 67 MB | not looked up |
| Mossgate / Brasscap | 51 / 47 MB | not looked up |
| Signal Dunes | 40 MB | not looked up |
| Village | 26 MB | not looked up |
| 17 small zones together | 68.5 MB | 65.3 MB |

The order in which it comes (`crates/client/src/order.rs:574`, `aim`):

1. What the camera needs now. The ground under one's feet comes before everything (`GROUND`, `:116`).
2. The coarse look of all zones in the 5 x 5.
3. The rest of those zones, by nearness and by how much it would show.
4. The coarse look of other kinds.

Outside the 5 x 5 only the opening of a file and its coarse look are fetched. Never more. [R] That one rule is why the city is late.

### 5. What one sees of a zone at each stage

| Stage | What it is | Bytes |
|---|---|---|
| Not open | far record: up to 224 triangles, painted | in the world file |
| Open | coarse look, steps 6 to 11 | about 4 MB with tables |
| Coming | finer groups, slid in by weight | the file |
| Here | all of it, own shaders, sharp | none |

- The far record is always there before a player can reach a zone, for all 27 kinds. It has the zone's outline, painted colours, and also
  its light, haze, sky colours and bounds (`shut_row`, `world.rs:2928`). It can be wrong by tens of metres. From 2 km it is good. From 50 m
  it is a lump. [R]
- Detail slides in. It never pops and never leaves a hole. **Good, and the barrier must not break it.** [R]

### 6. Solid ground

- Loaded within 150 m, needed within 50 m, dropped beyond 300 m (`crates/client/src/feet.rs:218-223`). [R]
- If it isn't here on foot, one is held: "The ground here is still loading" (`:97`). Since 61.2 only after a second of it. [R]
- Phones' floor pictures (`.floor`, 2.1 MB for the city) are asked for only after one can fly, within 300 m (`world.rs:2307`). [R]
- On phones 41 drawn pieces of floor in the city hold nobody (`release-61.2.md`). [M] A faulty file, not a late one. No barrier cures it.

### 7. Textures

- They come as tiles, coarse first, and each gets sharper. The code itself says "a city's pictures take half a minute"
  (`crates/stream/src/here.rs:44`). After 2 s a blurred surface counts as good enough for an arrival (`LUMPS_S`, `:22`). [R]
- One jump into the city in 60.5, from 150 m up: 23 % of full detail after 2 s, 60 % after 19 s, the last 3 % after 53 s. [M]
- `web/loading.js` does wait for sharp at the start. A journey doesn't. [R]

### 8. Movers, people, heroes

- The city's people have 4.6 MB and come after the houses. The market fills late. [M]
- Heroes have 1.2 to 2 MB each. They are fetched when somebody comes within 400 m or 3 s (`crates/client/src/change.rs:17-19`). The hero one
  leaves stays until the new one is here. **Good.** [R]

### 9. Music and sound

`web/music.js`:

- One looped piece of 1.1 to 1.5 MB for each zone that has one, and one for the roads. **Nine kinds of this world have a piece of their own, the
  Village among them. Nine Dragon City and all 17 small zones have none**: there the roads' piece plays. [R]
- A piece begins when one is inside 244 m of the zone's middle and ends beyond 257 (`:13`). Two pieces fade over 2 s. Faster than 110 m/s
  only the roads' piece plays (`:17`). **Good fades, keep them.** [R]
- It is fetched whole, and only when one is already in that cell. Until it is here the old piece plays on. So on a slow line one stands in the
  new zone for some seconds with the last zone's music: 1.3 MB take 1 s at 10 Mbit/s with a free line, and far longer in a full one. [K]
- Before the world is ready and sharp nothing plays, for up to 30 s (`:19`, `:407`). [R]
- It is unpacked in pieces of 2 s, so it takes about 5 MB and not 24 to 31. **Good.** [R]
- If a file fails there is silence, and a new try after 60 s. [R]

**There are no ambient sounds and no effects at all.** No wind, water, steps or doors. Sound is made only in `web/music.js` and `web/voices.js`. [R]

Voices: 3 lines at once. A line that is more than 2 s late stays as text. **Good.** [R]

### 10. The disk

- One store of at most 1,000 MB, in blocks of 4 MB (`crates/client/src/kept.rs:28`). Everything of a computer's 821 MB fits. Once here, nothing is
  downloaded twice, unless the browser throws the store out. [R]
- The page asks the browser to keep it for good, but not in Firefox, which would put the question to the player (`web/loading.js:421-425`). [R]
- A release that changes one zone makes only that zone new. A page that is closed midway loses at most what the open block got in the last
  half second (`SAVE_MS`). **Very good.** [R]
- No disk, as in some private windows: 64 MB in memory (`:41`). Then most of it is fetched again and again. [R]
- When a visit has loaded 130 % of what the world needs, nothing comes twice by itself. At 200 % it stops and asks
  (`crates/client/src/tally.rs`). **Good.** [R]

### 11. The line

- Up to 32 requests at once for what the picture wants, and 4 to 16 for what comes ahead (`order.rs:29-33`). Safari phones have one loader and
  go gently: at most 8 requests for what nobody sees, of at most 4 MB (`:41`). [R]
- A visit makes about 3,300 requests. [M]
- An error is tried again after 1 to 15 s, then after 30 s to 5 min. A request without a byte for 15 s is made anew. A piece that comes damaged
  five times is given up. [R] **Good.**
- The page says "You're offline", "Connection lost", "Slow connection" (`web/states.js:80-92`). These are about the line to the other players. [R]
- Nobody asks whether it is mobile data. `saveData` and `navigator.connection` are not used anywhere. [R]

### 12. Memory

| What | Number |
|---|---|
| Computer, highest graphics memory | 3,262 MB Village, 3,502 MB market [M] |
| Goal | 1,450 MB |
| iPhone 13, graphics, at rest / highest | 149-152 / 157-171 MB [M] |
| iPhone 13, the page | 800-887 MB [M] |

- Buffers on the card have a fixed size. A new zone pushes an old one out. [R]
- WASM memory never shrinks. Each open zone file takes 0.2 to 8 MB, and the loaders close old ones (`crates/client/src/closing.rs`). [R]
- The way into the city adds 600 to 1,300 MB on a computer at its highest (`release-61.2.md`). [M]

## A2. By case

| Case | What happens today |
|---|---|
| First visit, good line | about 25-28 s, then all around is sharp [M] |
| Second visit | PLAY after 0.3 s [M] |
| New release between | only changed zones come again [R] |
| Slow line | 185 s in one test [M]; true, but long |
| Line breaks off | keeps what came, goes on by itself [R] |
| Offline, second visit | starts; what isn't here stays coarse [R] |
| Mobile data | treated like Wi-Fi [R] |
| No disk | 64 MB in memory, loads again and again [R] |
| Tab in the background | no pictures; downloads go on [R] |
| First visit, phone, new shaders | up to minutes [M, release 50] |

## A3. Travel, reckoned

Seconds that a download takes, on a line that does nothing else [K]:

| What | 10 Mbit/s | 50 Mbit/s | 200 Mbit/s |
|---|---:|---:|---:|
| Small zone, 4 MB | 3.2 | 0.6 | 0.2 |
| Usual zone, 40 MB | 32 | 6.4 | 1.6 |
| City on a phone, 48 MB | 38 | 7.7 | 1.9 |
| City on a computer, 231 MB | 185 | 37 | 9.2 |

A zone enters the 5 x 5 at 1,125 m from its border. From there [K]:

| Way | Speed | Seconds to the border |
|---|---:|---:|
| Walk / run | 5 / 10 m/s | 225 / 112 |
| Hoverboard | 40 m/s at most | 28 |
| Flying, low | 100 m/s | 11 |
| Flying | 300 m/s | 3.8 |
| Flying, high | 1,000-2,000 m/s | 1.1-0.6 |

**So on foot nearly everything is here in time already.** The exception is the city on a computer with a slow line. The board loses against usual
zones at 10 Mbit/s, and at 50 against the computers' city. Flying loses on slow lines and at high speed. A jump always loses.

## A4. Findings, what hurts most first

**1. A jump lets one into a zone that isn't here.** After 10 s the nearest 30 m are enough (`web/menu.js:16`, `:480`; `world.rs:123`). Blurred counts as arrived.
- Evidence: read. The effect on a phone is reckoned.
- Cure: wait for the zone one goes to, and show it being beamed in. Steps 2 and 4.
- Gain: the owner's complaint. Cost: a longer wait on slow lines, but a true one. Risk: a zone that never gets ready. It needs a way out.

**2. The city comes last of all.** No piece of its fine detail is fetched until one is 1.1 km away (`order.rs`, `aim`).
- Evidence: read. 98 % of all 5 x 5 windows in this world hold a city, counted from the layout. [K]
- Cure: fetch it to the disk right after the start. Step 3. Gain: 2 to 185 s less at the gate. Cost: 48 MB on a phone, 231 on a computer.
- Risk: mobile data. Decision 3.

**3. Shaders on a phone that has none stored.** One maker, and only once one is inside.
- Evidence: 1.5 to 4.6 s each, on release 50. [M] 8 were made during the measured jump into the city, on another phone. [M] That makes
  12 to 37 s if none is stored. [K]
- Cure: make them while one stands at the gate or while the zone loads, and count them in the percent. Step 7.
- Risk: making them while somebody plays can make the picture stutter. Only one at a time, as now.

**4. Nothing stops who walks, rides or flies in.** One sees lumps where houses should be.
- Evidence: read. Cure: the barrier. Steps 1 and 2.

**5. The numbers on the way are wrong.** "N MB to come" counts all zones around the place (`menu.js:486`, `loading.js:1840`). The bar can jump
back, because its whole grows while it runs (`menu.js:483-485`).
- Evidence: read. Cure: the zone's own two numbers. They reach the page every half second already (`loading.js:553`). Step 2. Cost: tiny.

**6. The city is blurred for up to half a minute.** Evidence: a comment in the code, and one measured jump (53 s to the last 3 %).
- Cure: from the disk instead of the line (step 3), and sharp within 100 m as part of "loaded" (step 2).

**7. The city is silent about itself.** No music of its own, nor in the 17 small zones. No wind, water or steps anywhere.
- Evidence: read. Cure: sound of the barrier made by code, 0 bytes (step 6). A piece for the city, 1.3 MB. Ambient sound is a job of its own.

**8. Music comes only after one is inside.** Evidence: read (`music.js:348`). Cure: fetch it when the zone starts to load. Step 6. Cost: 1.3 MB.

**9. The first number on the loading screen is 100 MB too low.** Evidence: measured in the repo. Cure: built already, waits for release 61.3.

**10. The bad case on a phone isn't measured.** Only the good one is: city stored, Wi-Fi, first picture after 3.5 s, sharp after 5.4 s, 18 FPS in the
first second, 2.3 of 388 MB over the line. [M] With nothing stored all is reckoned. Step 0.

**11. Mobile data is treated like Wi-Fi.** Evidence: read. Safari doesn't tell a page which it is. So it has to be a choice in the menu. Step 3.

**12. The phone's line runs half empty.** While anything small is wanted it loads nothing ahead (`NEXT.md` 3.2 of the older form).
- Evidence: written down by others for an older release; I haven't checked it for 61.2. Cure: try it again after step 3.

**13. Without a disk all comes again and again.** Evidence: read. Cure: none that is cheap. The barrier has to work with a smaller promise there (B1).

**14. A jump sets one down in the wrong place.** The still picture shows the lively market. Who flies is set down in the air, that time 39 m up over
bare blocks.
- Evidence: seen on the measured iPhone (`NEXT.md` 2.3). [M] Cure: a jump ends before the zone's gate, and then where its picture was taken. Step 2.

**15. The highest graphics memory comes on the way into the city.** Evidence: measured. The barrier helps a little: a locked zone is only drawn
coarse. The real cure is the 1 GB plan.

**16. People come late to the market.** Evidence: measured. Cure: ask for them when the city's bytes are here, before the wall opens. Not waited for.

## A5. What is good and must stay

- The first loading screen, which really waits for all of the start.
- One order for all bytes, by need. The ground first.
- Checksums for each piece, a store that survives a crash, only new things after a release.
- Never a hole. Detail slides.
- The painted look until a shader is ready.
- Music that fades and never cuts.
- Retries by themselves, and the stop at twice the download.

---

# Part B. The barrier

## B1. When is a zone loaded

Today there are several counts. Not all of them can carry a percent.

| Count | Where | True? |
|---|---|---|
| Missing and total of each kind | `order.rs:680` | yes, in the 5 x 5 |
| `further` | `order.rs:696` | grows and shrinks |
| Trip bar | `menu.js:485` | no, can jump back |
| Shaders made of asked | `loading.js`, `asksFor` | total grows |
| Zones open | `loading.js:1126` | yes, but coarse |
| Solid ground near | `feet.rs`, `load` | yes, for one place |
| Sharp near | `here.rs:33` | says yes to blurred after 2 s |

Two things to know about the first one. It says 0 of 0 for a zone outside the 5 x 5, which must read as "not known" and never as "ready". And a
piece that was given up counts as not missing. That is good, since no zone stays locked for ever.

**The definition.** A zone is open when all of these hold:

1. **Bytes:** each piece that this device keeps of the kind is here. On a phone that is the phones' plainer file.
2. **Ground:** the solid shapes within 150 m of the way in are ready.
3. **Shaders:** all that this device makes for the kind are ready.
4. **Sharp:** within 100 m of the way in nothing is coarser than it should be, without the 2 s excuse.
5. **Phones:** the floor picture is here.

| Later, unseen | Why that's fine |
|---|---|
| Fine detail further inside | on the disk, 47-86 ms to open [M] |
| People, voices | they walk in; asked for at 100 % |
| Music | the old piece fades over when it comes |
| Pieces that failed for good | the coarse one stands there |

Without a disk point 1 can't be kept. There it is "everything within 300 m of the way in", and the zone's inside behaves as today.

**The percent.** Bytes are 90 %, points 2 to 5 are 10 %. If the zone was on the disk already, the getting ready is all of it, as the loading screen
does it (`loading.js:1145`). It never goes back. It never shows more than is true. And it is written in words what is waited for: "31 of 48 MB",
then "Getting ready, 5 of 8".

**A second cell of a kind that is open** has its bytes. Only points 2 and 4 are missing, mostly for less than a second. It gets the thin wall
without the light model, and only if somebody is there before it is ready.

## B2. Phones and Nine Dragon City

**Measured, the good case** (61.2, a real iPhone 13, Wi-Fi, the city stored already; `NEXT.md` 2.3) [M]: first picture after 3.5 s, sharp after 5.4 s,
8 shaders made meanwhile, 2.3 of 388 MB over the line. The page says nothing of the shaders. So with the bytes here the way in is short.

**Reckoned, the bad case.** What happens between the tap on "Go here" and a sharp city, on a phone that was never there. All of it is read in code, and the seconds are reckoned.

| Step | MB | 10 Mbit/s | 50 Mbit/s |
|---|---:|---:|---:|
| Opening: front, tables | 4-8 | 3-6 s | 0.6-1.3 s |
| Coarse look | in it | | |
| The rest of the city | about 40 | 32 s | 6.4 s |
| Zones around, in the same line | up to 100s | more | more |
| Shaders, none stored | 0 | 12-37 s | 12-37 s |
| Shaders, stored | 0 | in the 5.4 s [M] | in the 5.4 s [M] |
| Floor picture | 2.1 | 1.7 s | 0.3 s |

- The picture is let go after 10 s if the nearest 30 m stand. At 10 Mbit/s about 12 MB are here by then, a quarter of the city, if nothing else was in the line. [K]
- Other zones around the city are in the line too. The coarse looks of all of them go before the city's fine detail (`order.rs:620-629`). [R] With
  about six new kinds of about 4 MB each that is some 24 MB, 19 s at 10 Mbit/s, unless the picture asks for the city's pieces itself. [K]
  **At a jump the city's own bytes have to go first.** Step 2.
- **Most likely cause of the bad arrival, in this order [K]:** the download that only begins at the jump, the shaders, then the let-go after 10 s that
  shows both half done.

**The measurement that must come first** (step 0): a real iPhone, city and shaders not stored, once on Wi-Fi and once on mobile data. Written down each second: MB of
the city, MB of others, shaders made and asked, picture, text on the screen.

## B3. How others do it

| Who | What they do | For us |
|---|---|---|
| Guild Wars 2 [1] | portals and loading screens | safe, not magical |
| Ratchet & Clank [2] | world swapped in a portal | the cover is the show |
| Quest boundary [3] | grid appears as one comes near | our wall, near only |
| Fortnite storm [4] | hollow wall of light, solid colour | see it from afar |
| Roblox [5] | stops the player where land is missing | same rule |
| Unreal [6] | can halt when streaming is late | same rule |
| Splat viewers [7] | world grows out of points | our beaming-in |
| Minecraft mod [8] | new land fades in | soft beats sudden |
| WoW [9] | unseen walls | players hate these |
| Lifts [10] | something to do while it loads | a wait needs a story |

What I take from it:

- **A wall that one sees is accepted. One that isn't seen is hated** [9]. So it is visible before it stops anybody.
- **It must be easy to see on weak devices too.** On one console the storm was so see-through that players died in it [4].
- **Bars that speed up toward the end feel shorter** [11], though studies differ. We don't bend the number. But the last tenth, the getting ready, can be
  shown livelier.
- **On phone chips thrown-away and see-through pixels are dear** [12]. So: no `discard`, one layer of wall, drawn last.

Links:

- [1] https://wiki.guildwars2.com/wiki/Portal_(zone)
- [2] https://www.axios.com/2021/07/20/sony-ps5-insomniac-ratchet-clank
- [3] https://developers.meta.com/horizon/documentation/unity/unity-ovrboundary/
- [4] https://piunikaweb.com/blog/fortnite-storm-too-transparent-on-nintendo-switch-workaround-inside
- [5] https://create.roblox.com/docs/en-us/workspace/streaming
- [6] https://dev.epicgames.com/documentation/unreal-engine/world-partition-in-unreal-engine
- [7] https://docs.maptiler.com/geosplats-sdk/examples/reveal-effect/ and https://github.com/lumalabs/luma-web-library
- [8] https://modrinth.com/mod/chunks-fade-in
- [9] https://eu.forums.blizzard.com/en/wow/t/invisible-force-fields/321778
- [10] https://gamedeveloper.com/design/fixing-your-game-s-perceived-slowness-with-elevators
- [11] https://www.chrisharrison.net/index.php/Research/ProgressBars and https://arxiv.org/pdf/2211.13909
- [12] https://developer.apple.com/videos/play/wwdc2020/10632

Not confirmed: that God of War or No Man's Sky hide loading behind their travel scenes. It is often said. I found no source by the makers.

## B4. The experience

### Three looks

**Look 1, the light model.** The zone is a hologram on a table, only as large as the world. Dark glass, fine lines of height, a bright front that climbs and
leaves real colour below. A thin wall of light around it.
- For it: it is the VR/AR barrier in the owner's words. The percent isn't written on it, it *is* the picture. It uses forms that are there. Nothing is
  see-through but one thin wall.
- Against it: at 0 % the form is coarse. As a hologram that is right, as a landscape it would be ugly.

**Look 2, the splinter glass.** A wall of large broken panes that bend what lies behind. The zone's picture hangs in them, each pane another moment of it. They join as it
loads.
- For it: closest to "splintered worlds". Beautiful from near.
- Against it: bending needs a copy of the picture, which phones pay dearly. From 1 km one sees only glitter. The percent is hard to read.

**Look 3, the god's curtain.** A high curtain like northern lights in the zone's colours. Behind it only a shadow of the zone. It opens like cloth.
- For it: cheapest, soft, good from afar.
- Against it: it hides the zone. One sees no zone being beamed in, and that was the wish.

**I pick look 1, and take the splinters of look 2 into it** as the wall's pattern and its bursting, without the bending. That gives the two characters:

| | Fractured original | Mad gods' |
|---|---|---|
| Wall | cracks, panes that find each other | turning rings and signs |
| Lines in the model | straight, like a survey | flowing, like handwriting |
| Front | jagged, pane by pane | a smooth wave |
| Opening | shatters and falls outward | rings run apart |
| Sound | glass, a deep hum | voices in a chord |

Colours come from each zone's own sun, haze and sky, which are in the world file. So 27 zones look different at 0 bytes.

### The story

**From 2 km.** Today's far shape, but as dark glass with a thin rim of light. A low glow at its foot in the zone's colour. One knows: that one isn't here yet.

**From 500 m.** Lines of height run over hills and houses. The front stands at its height, bright, and climbs. The wall is still faint. Name and percent
stand on the side that one looks at.

**From 50 m.** The wall comes out of the air where one is heading: brightest around the nearest point, gone 60 m to the side. One hears the hum.

**At the wall.** One is held softly, as at the world's edge today, not as by a stone. Rings spread from where one touches it. Through it one sees the zone
being drawn.

- **0 %.** Lines only. The far shape.
- **25 %.** The ground has its colour. The real, finer forms have pushed the lump away. Houses are glass.
- **50 %.** The front goes through the houses. Below it walls, doors, colour. Above it light.
- **75 %.** Only roofs, towers and treetops are still light.
- **90 %.** All has its colour. "Getting ready." The lines run together to the gate. The hum rises.
- **100 %.** The opening.

**The opening, 1.2 s in all.**

- 0.00 to 0.25 s: the wall gets bright and dense, brightest at the player. In this quarter second the zone behind it changes to its real self.
- 0.25 to 1.00 s: it breaks from the player outward. One can go from the first moment of it.
- To 1.20 s: the last sparks go out. The zone's music is there.

**Nobody ever waits for the show.** If a zone was locked for less than a second, the wall only fades. If the player looks elsewhere, it opens without a show.

### Each way of coming

| Way | What one meets |
|---|---|
| On foot | the wall, soft stop, rings where one touches |
| Hoverboard, 40 m/s | slowed over up to 120 m, slides along it |
| Flying, fast | slowed over up to 296 m, as at the world's edge |
| Flying, from above | a lid of light over the zone; one flies over it |
| Gliding onto the lid | one stands on it; at the opening one glides on |
| Swimming, boat | the wall goes down into the water |
| Jump by the map | one arrives before the gate, looking in |
| By a link, or reload | the loading screen, until that zone is open |

**A jump.** The still picture of today stays for as long as it takes until the road before the gate stands, mostly 1 to 3 s [G]. Then one stands on
the road, sees the city being beamed in, and may walk around meanwhile. At 100 % one may go in. Whoever hasn't moved is carried on to the place they had picked.
That turns the wait into the best moment, instead of hiding it. Decision 4.

**Where four zones meet.** The roads between the zones are 62.5 m wide and always free. So is each roundabout. Each zone has its own four walls, 250 m from
its middle. At a corner one can stand between four of them, each with its own colour and percent, and one is never shut in.

One catch: half of each road belongs to the file of the zone beside it. So of a locked zone its strip of road has to come first of all. Until then today's rule
holds there: one waits until the ground is here.

**From above** it is a closed box, not a dome. The zones are squares, and a dome would stick out over the roads. The lid lies 10 m above the zone's highest
point. For Sky Reach that is high up, and it also goes deep down.

### Sound

All of it is made by code in the browser, so 0 bytes.

- **Hum:** two or three tones for each zone, louder within 50 m. It rises with the percent.
- **Touch:** a soft tone.
- **Through the wall:** once the zone's music is here, one hears it dull through the wall. It gets clearer with the percent. At the opening the filter opens. The voices have
  such a filter already (`web/voices.js`, `call`).
- **Opening:** glass or a chord.
- It obeys the volume in the menu. No new sound outside the game.

## B5. How it is drawn

### The light model

- It goes into the engine's own **painted look** only (`baked`, 8 shaders, `renderer.rs:266`). A locked zone is always drawn with that, even if its own shaders are
  ready. So the zones' own shaders stay as they are, and nobody's browser has to make those anew.
- `world.wgsl`, which all shaders share, must not change by a word: `passes.wgsl:14` warns that every browser would make all shaders again. So the new lines come
  in by a marker, like `//@MIST` (`crates/gpu/src/wgsl.rs:371`), that is empty for all others.
- **The data has a place already.** The frame has one byte for each of 16 x 16 cells around the camera, used only for the mist at the start (`shade.wgsl:235`). After that they are
  zero. One byte: 0 is open, 1 to 127 is the percent, the highest bit is the skin. The time goes into `mist_eye.x`, which is unused while `mist_from.z` is 0. [R]
  To check when building: that no other shader reads these while there is no mist. I found none.
- The start's mist has priority. During it no zone is shown as locked.
- It is opaque. No `discard`, no holes, no second layer.

```wgsl
// Only in the painted look, at the marker //@GATE. `light` is the finished colour.
fn ws_gate(light: vec3f, cell: vec2i, at: vec3f, z: ZoneRow, low: f32, high: f32) -> vec3f {
  let i = cell - ws_frame.mist_from.xy;
  if (any(i < vec2i(0)) || any(i > vec2i(15))) { return light; }
  let n = u32(i.y * 16 + i.x);
  let byte = (ws_frame.mist[n >> 4u][(n >> 2u) & 3u] >> ((n & 3u) * 8u)) & 255u;
  if (byte == 0u) { return light; }                       // open: as today, to the bit
  let part = f32(byte & 127u) / 127.0;
  let clock = ws_frame.mist_eye.x;
  // The front: as high as the true percent, a little uneven.
  let uneven = select(sin(at.x * 0.05 + clock) * 1.5,      // a wave
                      ws_pane(at.xz) * 6.0,                // pane by pane
                      (byte & 128u) != 0u);
  let front = mix(low - 8.0, high + 8.0, part) + uneven;
  let over = at.y - front;                                 // above 0: still light
  // Lines of height, never thinner than a pixel, so that they don't flicker.
  let line = at.y / 4.0;
  let wide = max(fwidth(line), 0.001);
  let lines = (1.0 - smoothstep(0.0, 1.5 * wide, abs(fract(line - 0.5) - 0.5)))
            * clamp(0.5 / wide, 0.0, 1.0);
  let tint = z.sun_fog.rgb + z.fog.rgb;
  let glass = light * 0.08 + tint * (0.03 + 0.5 * lines);
  let edge = exp(-abs(over) * 0.6);                        // the bright front
  return mix(light, glass, smoothstep(0.0, 1.0, over)) + tint * edge * 2.0;
}
```

This is a sketch and was never compiled. `ws_pane` is a small noise of cells. `low` and `high` are the zone's bounds; they need a place too, or the front goes by the cell's
own height in 256 steps. Exact brightness is a matter of looking.

**What fills it.** At 0 % the far record. As soon as the opening is here, a few per cent in, the coarse look. Then finer groups as they come. All of it by today's rules.
On a computer 4 m of error or better looks right from 100 m as a hologram [G]. Nothing new is held in memory. The whole file goes to the disk, but a locked zone may be drawn some
steps coarser than an open one, so on the card it takes less than today [K]. Only in the last tenth are the 100 m behind the gate made sharp.
If at 0 % the lump is too poor, piece 11 of the 1 GB plan (the coarse form of all kinds, about 20 MB, already in that budget) makes it better.

### The wall

A small painter after the pattern of `crates/gpu/src/names.rs`: own rows, own shader, drawn last in the world's pass (`renderer.rs:1955`), depth is tested and not
written, colours are added over. It must leave alpha alone, because the look number lies there. Its blend does that (`names.rs:136-138`).

```wgsl
struct Gate { low: vec4f, high: vec4f, tint: vec4f, near: vec4f };
// low, high: the box from the camera; low.w percent; high.w opening 0..1
// tint.w skin; near.xyz the wall's nearest point to the player; near.w time

@fragment fn gate(v: GateIn) -> @location(0) vec4f {
  let g = gates[v.id];
  let away = length(v.rel);
  let by = length(v.rel - g.near.xyz);
  let here = exp(-by * by / 900.0) * (1.0 - smoothstep(20.0, 120.0, length(g.near.xyz)));
  let foot = exp(-abs(v.up) * 0.35);            // v.up: metres over the road, which lies at 0
  let far = 0.05 * (1.0 - smoothstep(300.0, 1500.0, away));
  let sign = select(ws_rings(v.uv, g.near.w), ws_cracks(v.uv, g.low.w), g.tint.w > 0.5);
  let flare = smoothstep(0.0, 0.2, g.high.w) * (1.0 - smoothstep(0.2, 1.0, g.high.w));
  let gone = 1.0 - smoothstep(0.2, 1.0, g.high.w + 0.3 * ws_pane(v.uv));
  let much = (far + 0.35 * foot + here * (0.15 + 0.6 * sign)) * gone + flare;
  let cover = min(max(here * 0.25, flare), 1.0) * max(gone, flare);
  return vec4f(g.tint.rgb * much, cover);       // alpha: only for the blend
}
```

- The line at its foot is reckoned from height 0, not read from depth. Phones can't read depth there, and the middle of each road lies at 0.
- Only faces that look at the camera are drawn, and the camera is never in a locked box. So there is one layer, two where one zone stands before another.
- At most 8 boxes, the nearest.

### The switch without a pop

1. All five points of B1 are true.
2. Wall and lid flare for 0.2 s until they are dense.
3. Behind them the byte goes to 0 and the zone's own shaders take over.
4. The wall breaks open.

From far away (more than 600 m) there is no flare. There the byte runs to full and the lines fade over 0.5 s, and then the own shaders come in. That change of look exists today. It gets no
worse. To look at: whether one sees it.

### Cost

| | M-class Mac | iPhone 13 |
|---|---:|---:|
| Wall fills the picture | 0.1-0.2 ms [G] | 0.2-0.4 ms [G] |
| Light model | under 0.1 ms [G] | under 0.2 ms [G] |
| A locked zone instead of an open one | less [K] | less [K] |
| Nothing locked near | 0 | 0 |
| Memory on the card | under 0.1 MB [K] | the same |
| RAM | under 0.1 MB [K] | the same |
| Download | 0 besides code | the same |

Code: some 10 to 20 KB packed [G]. Bloom makes the lines glow where it is on. Phones do without.

## B6. The solid part

Client only, in a new file `crates/client/src/gate.rs`. The server takes only pages with its own physics, so nothing changes there and it needs no new version for this.

**The camera, flying and noclip.** Two calls beside the world's edge (`camera.rs:155`, `:170`): one slows, one holds. The step is tested as a line against each box, so 2,000 m/s can't
jump through.

```rust
/// As far as somebody gets who would go `way`. From inside nothing holds: nobody is locked in.
pub fn holds(boxes: &[Shut], at: Vec3, mut way: Vec3) -> Vec3 {
    for _ in 0..2 { // twice, for a corner between two walls
        for b in boxes.iter().filter(|b| !b.has(at)) {
            let Some((axis, t)) = b.first_hit(at, way) else { continue };
            way[axis] *= (t - 1e-3).max(0.0); // the others go on: one slides along
        }
    }
    way
}
```

**Walker, board, mounts, boat.** They have `keep_in(low, high)` already (`walker.rs:713`, `rider.rs:454`, called at `feet.rs:1165-1204`). It holds the feet inside a box and takes the speed out
of the wall. One takes the axis on which the player was outside before the step, and sets the limit there. No change to the physics itself.

- **No launch:** `keep_in` only takes speed away.
- **No jam:** one always stands on the road's side, which is free. If the wall would close over somebody, it doesn't close.
- **Winds, carries, falls** go through the same call. Rides that are part of a zone don't leave it, and they only run in open ones.
- **Landing:** switching from flying to walking over a locked zone is refused with one sentence.
- **Lid:** one can stand on it. When it opens, one glides down.

**When it closes again.** Only for a player who is outside and more than 300 m away, and only if pieces are gone from the disk. Dropped from the card's memory is no reason: from the disk it is back
in a moment. A zone that somebody was let into stays open for them until they have left it. Never while one is inside.

**The server and others.** The server knows nothing of it. Players who have the zone are drawn in it as light figures while it is locked for me, with their names. If I talk to them, that works.

**Reload or link into a locked zone.** The loading screen waits for that zone, not for a wall. One begins inside, since all is here then.

## B7. When something goes wrong

| Case | What it does | What it says |
|---|---|---|
| Slow line | front climbs slowly | "31 of 48 MB, about 40 s" |
| Line gone | front stands, lines breathe | "No connection, still trying" |
| Piece fails 5 times | counts as done, coarse one stays | nothing |
| Many pieces fail | tried again in 30 s to 5 min | "Some won't come", way in |
| Disk refused | rule for 300 m (B1) | nothing |
| Store thrown out | locked zones load anew | as at first |
| 2x download reached | stops, as today | "Paused. Go on?" |
| Tab hidden | goes on loading; opens on return | nothing |
| Card lost | same state, drawn anew | today's sentence |
| Shader fails | painted look counts as ready | nothing |
| Nothing moves for 60 s | way in offered | "Go in as it is" |

**Nobody is locked out for good.** After 60 s without any progress a button says "Go in as it is". The owner said "don't let me in yet", so it isn't offered while anything still
moves. Decision 5.

**Nobody is locked in.** The rule in B6: from inside nothing holds. A test must prove it for each way of moving.

## B8. How to see it seldom

**Fetch to the disk, in this order, once the start is all here and the line is quiet:**

1. The city, if one of its cells is among the nearest, which it nearly always is.
2. The other kinds, by how soon this player can be there.
3. While flying fast: what lies ahead comes before what lies near.

It costs nothing on the card: only the disk. It takes some RAM, as each open file has its tables in memory (0.2 to 8 MB). The loaders close old ones already, at 40 MB on phones and 60 on
computers (`closing.rs:10`). Two at a time.

It must never slow down what one sees. Anything that the picture wants goes first, as today.

How long that takes after PLAY [K]:

| | 10 Mbit/s | 50 Mbit/s | 200 Mbit/s |
|---|---:|---:|---:|
| City, phone, 48 MB | 38 s | 7.7 s | 1.9 s |
| City, computer, 231 MB | 185 s | 37 s | 9.2 s |
| All else on a computer, about 294 MB | 235 s | 47 s | 12 s |

The 294 MB are 821 less the 527 that the start loads; if those 527 hold part of the city already, it is a little different.

From the start to the nearest city it is about 2.8 km. Seconds at the wall when the city is fetched first, right after PLAY [K]:

| Way, and its time | Phone, 10 Mbit/s | Computer, 10 | 50 | 200 |
|---|---:|---:|---:|---:|
| Run, 278 s | 0 | 0 | 0 | 0 |
| Board, 70 s | 0 | 115 | 0 | 0 |
| Flying 100 m/s, 28 s | 10 | 157 | 9 | 0 |
| Flying 300 m/s, 9 s | 29 | 176 | 28 | 0 |

Shaders on a new phone come on top: 12 to 37 s [K], unless they are made ahead.

For a usual zone of 40 MB, begun as today at 1,125 m: seconds at the wall [K]:

| Way | 10 Mbit/s | 50 Mbit/s | 200 Mbit/s |
|---|---:|---:|---:|
| Walk, run | 0 | 0 | 0 |
| Board | 4 | 0 | 0 |
| Flying 100 m/s | 21 | 0 | 0 |
| Flying 300 m/s | 28 | 2.6 | 0 |
| Flying 1,000 m/s | 31 | 5.3 | 0.5 |

**A thought for later.** With the barrier the first visit could be much shorter: PLAY after the Village alone, 26 MB and not 527, and the neighbours are beamed in before one's eyes. That goes
against the wish of 28 December that PLAY waits for all. So it isn't in this plan. It is worth a question once the barrier has proven itself.

## B9. The build plan

Effort is given as new lines of code, all guessed [G]. I give no hours. What takes long here is builds, runs on a real phone and the owner's looking, and I have no measured times for those.

All of it lies behind a switch `gate`, off, until step 2 is proven. Each step can go online by itself.

### Step 0. Three pictures and one measurement

- Pictures of looks 1, 2 and 3: the wall from 50 m; the city half beamed in; the opening. For the owner, before building.
- The bad case on a real iPhone: a jump to the city with nothing stored, on Wi-Fi and on mobile data (B2). The good case is measured.
- Done when: the owner has picked, and the seconds of the journey are written down.
- Can go wrong: pictures promise more than the engine can do. So make them in the engine's trial page, with real far shapes.

### Step 1. The wall stands, with the true percent

- Files: new `crates/gpu/src/gates.rs` and `wgsl/gates.wgsl`; `renderer.rs` (draw); `crates/client/src/world.rs` (which zones are locked); `fetcher.rs:1451` (numbers also for zones that are
  loaded ahead); `web/loading.js` and `web/menu.css` (name and percent).
- Test: the MB it shows beside the bytes on the line, for all 27 kinds: within 1 %. The percent never goes back.
- Bar: at most 0.3 ms on a Mac, 0.5 on an iPhone 13. With nothing locked the picture is the same to the bit.
- Effort: about 600 lines. Can go wrong: the wall changes the look number in alpha. A test on the pixel shows it.

### Step 2. Nobody gets in

- Files: new `crates/client/src/gate.rs`; `camera.rs`, `draw.rs:769` and `:1089`, `feet.rs:1165-1204`; `menu.js:469-495` (jump waits, true numbers, lands at the gate); `order.rs` (that zone first); `world.rs:1864-1967` (ready means ready);
  the ways out of B7.
- Test: 27 kinds x foot, board, flying at 100 and 2,000 m/s, noclip, jump, link, on a line made slow. Then the same with the line cut, a damaged piece, and no disk.
- Bar: 0 times inside with a piece missing. 0 times stuck. 0 times faster after the wall than before.
- Effort: about 700 lines, half of them tests. Can go wrong: a zone that never gets ready. Hence the 60 s rule in the same step.

### Step 3. The city and the rest come ahead

- Files: `order.rs` (`aim`, a fourth turn: whole files outside the 5 x 5), `openings.rs`, `fetcher.rs:852` (`open_far`), `web/menu.js` (the choice for mobile data).
- Test: a flight during the loading, against the same without: nothing in the picture comes later.
- Bar: the city on the disk within 10 s after PLAY on a phone at 50 Mbit/s. Highest memory not more than 5 MB above before.
- Effort: about 250 lines. Can go wrong: it takes the line from what is seen, or Safari's store is smaller than thought.

### Step 4. The zone is beamed in

- Files: `wgsl.rs` (marker), new `wgsl/gate_look.wgsl`, `entry.wgsl` (one line), `rows.rs:1363-1366` (bytes), `renderer.rs:1940` (locked means painted).
- Test: `crates/gpu/tests/mist.rs` is the pattern. Plus: the text of all other shaders is the same as before, letter by letter.
- Bar: pictures at 0, 25, 50, 75, 100 % of all 27 kinds, looked at. No holes, no flicker while flying past.
- Effort: about 400 lines. Can go wrong: the lump at 0 % looks poor from near. Then piece 11, or thicker glass.

### Step 5. The opening

- Files: `gates.wgsl`, `gate.rs`. Test: pictures every 50 ms through the opening. No frame shows both looks without the flare over them.
- Bar: 1.2 s, one can walk after 0.25. No frame over budget because of it.
- Effort: about 200 lines. Can go wrong: the real zone needs longer to stand than 0.2 s. Then the flare waits for it. It is asked, not timed.

### Step 6. Sound

- Files: new `web/gate-sound.js`, `web/music.js` (fetch when the zone loads; filter), a check that the music test's limit holds (13 s unpacked on a phone).
- Bar: the zone's music is there at the opening in 9 of 10 tries at 10 Mbit/s. No click. Quiet when the menu says so.
- Effort: about 300 lines. A piece for the city is a separate matter: 1.3 MB.

### Step 7. Shaders on phones

- Files: `world.rs:1928` (also for the zone that one waits at), the maker's order, the percent.
- Test: a real iPhone with emptied shaders, before and after.
- Bar: waiting at the gate and not a stutter inside: no frame over 100 ms in the first 30 s in the city.
- Effort: about 150 lines. Can go wrong: Safari's graphics process grows with more shaders. Watch the number the release check already takes.

### Step 8. The two characters, and the corners

- Skins, light figures of other players, four gates at a roundabout, the lid. About 300 lines. The owner looks.

Steps 1 to 3 cure findings 1, 2, 4, 5, 6, 11 and 14. Steps 4 and 5 are the magic. Step 6 cures 7 in part and 8. Step 7 cures 3.

**Text for `docs/engine-2.6.md`.** The row in the table of open rows:

```markdown
| The barrier                 | plan written, pictures are next          |
```

And in place of the first proposal there, below the owner's own words:

```markdown
**The plan.** A locked zone stands there as a light model in its own colours. A bright front climbs through it, as high as the true percent: below it
the zone is real, above it still light. A thin wall of light stands around it. At 100 % it flares, breaks, and one goes in.

- **Done when:** in all 27 kinds, on foot, by board, flying, by a jump and by a link, on a line made slow, nobody ever stands in a zone with a piece
  missing, and everybody gets in by themselves once it is here. The MB it shows are within 1 % of what came over the line, and the percent never goes back.
  Nobody is ever locked in, or out for good. A wall in the picture costs at most 0.3 ms on a Mac and 0.5 on an iPhone 13, and nothing when no zone is locked.
- **Loaded means:** all of the file that this device keeps is on the disk, the ground at the way in is solid, the shaders are made, and what stands within
  100 m is sharp. People, voices and music may come a moment later.
- **Now:** nothing but missing ground underfoot stops anybody. A journey by the map lets go after 10 s once the nearest 30 m stand. Nine Dragon City
  begins to load only 1.1 km before it. With the city stored, a jump there is sharp after 5.4 s on an iPhone 13. With nothing stored it isn't measured.
- **Next:** three pictures of the look, and a jump to the city measured on a real iPhone with nothing stored. Then, each online by itself: the wall with the true
  percent; nobody gets in; the city and the others are loaded ahead; the zone is beamed in; the opening; sound; shaders on phones; the two characters,
  broken glass for the fractured zones and turning signs for the mad gods'.
- **Costs:** no download and under 0.1 MB of memory. It uses each zone's far shape, light and colours, which are in the world file already.
```

## B10. Decisions for the owner

Jake answered all five on 30 December 2026. The answers count, also where other chapters here still say something else.

1. **Which look?** Answered: none of the three. "all the barriers look bad, we need more ideas". See [engine-2.6.md](engine-2.6.md).
2. **Which zones are fractured pieces of the original world?** Answered: **only the Village for now**, until Jake names more. All others are the mad gods'. It is one word in
   each zone's file.
3. **May a phone fetch the rest by itself, also on mobile data?** Answered: **nothing by itself.** On a phone no other zone loads ahead, the city neither. A zone loads when one goes there, and one waits at the
   barrier for all of it. Computers weren't in the question; there loading ahead stays as planned (B8).
4. **Where does a jump land?** Answered: **on the road in front of it.** One stands at the edge, watches the zone being built, and goes in once it is ready.
5. **"Go in as it is" when nothing has moved for 60 s?** Answered: **no button.** The page keeps trying by itself and says so. On a dead line one stays outside.

## What the brief had otherwise

- The hoverboard goes 40 m/s at most (`crates/physics/src/rider.rs:17`), not hundreds. Only the flying camera does 100 to 2,000 (`camera.rs:187`).
- `openings.rs`, `rest.rs` and `hands.rs` are in `crates/client/src`, not in `crates/stream`.
- `crates/app` is the Mac app, which doesn't start at the moment. Menu, map and loading are in `web/`.
- There are no ambient sounds or effects to audit.

## What I did not do

- No build, no browser, no phone, no run. Every measured number is from the repo's own notes, some of older releases.
- The two pieces of WGSL and the piece of Rust were never compiled.
- I didn't look up the size of the engine's WASM in 61.2, nor each zone's size on phones.
- All costs in ms are guesses until step 1 is measured.
