# NPCs: the plan

> Written by: Claude, 27 December 2026, for Jake's request of that day. Piece 4 of [Engine 2.6](engine-2.6.md). It rests on the
> code of the nine clean rooms, the staging MMO, what other games have told, and a first try in Brasscap. Counted numbers say so.
> Limits are budgets, not measurements: nobody has seen or priced these people yet.

**In one line:** the zone puts a person together from five general things, and the engine knows only the five.

## The five things

| Thing          | What the engine knows                                    |
|----------------|----------------------------------------------------------|
| Body           | skinned shape, levels, pieces, colours, zone's shading   |
| Movement       | clips, and layers: look at, feet, hand on a thing, mouth |
| Place and way  | spots with room for one or more, ways, read by the clock |
| Offer          | a word, a distance, what happens on E (`reach.rs`)       |
| Talk and sound | pages, answers, conditions, recordings                   |

"Person" is a template in `packages/sdk`. A dog, a flock of birds and a lift door are made of the same five.

## The rules

1. Nothing in `crates/` names a zone or a kind of person. Shading, distances, speeds and the look of the talk box are in the file.
2. **Where somebody is follows from the server's time and their plan.** Nothing is sent, all see the same. Being held up shifts
   nobody's day: they catch up at 1.35 times the speed. Nine Dragon's room does shift the day, so two pages would drift apart.
3. Reactions (turn, wait, step aside, greet) are local and end back in the plan.
4. Who decides, in this order: talk, reaction, plan.
5. A change is only made unseen or far away, or through a door.
6. Every place has a parent, the ground or something that moves, and a height.
7. A line has an id. Text, recording and gesture hang on it. If the words were changed after the recording, the line is silent.
8. The build counts triangles, bytes, seats and ways, and refuses what is over its limit or can't work.

## The files

Two files beside the zone's, in the container of `.wshard` (header, tagged chunks, hashes, the same reader), so that a changed word
never loads a zone again. `world.folk` lists them. The game loads neither before one can fly.

| Tag    | In    | Holds                                                     |
|--------|-------|-----------------------------------------------------------|
| `BODY` | life  | shapes in pages, pieces, four levels, palettes            |
| `BONE` | life  | skeletons of up to 64 bones, the face's among them        |
| `MOVE` | life  | clips: turn and shift by keys, a small track for the face |
| `SPOT` | life  | places: parent, spot, facing, seats, light there; ways    |
| `PLAN` | life  | per actor: legs of place, seconds, movement; scenes       |
| `TALK` | life  | pages, answers, conditions, theme of the box              |
| `TEXT` | life  | the picture, as in a zone                                 |
| `SHDR` | life  | the zone's own shading of its bodies, as in a zone        |
| `VOIC` | voice | bare Opus packets, first lines in front, then by actor     |

- Where a room has more than 64 bones (Cratefall 98, Nalati 67), the SDK folds small ones into their parents, the face last.
- A **scene** is several actors and things on one timeline, recorded in Node: a dance, a hug, one cloth through four hands.
  It goes on when somebody speaks to one of them; they answer with a line over the head.
- Conditions are fact, operator and value, joined by "and". Facts: hour, place, times seen, and what the zone sets. No script.
- What reacts to a player beyond that (somebody who leads you, a merchant who lands where you are) waits for zone scripts.

## From a clean room

The room's own code runs in Node, as for the zone. Movement formulas are sampled at 30 a second and fitted to keys, rounds become
spots and plans, talks keep their numbers. Hours of a day plan are those that fit the zone's fixed light. Quest lines stay out first;
a second pass picks those that stand as a story. Special cases are sorted before the port: clip, layer, scene, or left out.

## Zones by independent authors

Jake, 27 December: each zone is logically its own git repo, by its own author on their own computer, then uploaded.

- **A zone needs no other zone.** Its files hold everything it uses. Nobody has to agree with anybody.
- **The engine holds abilities, never content:** bones, ways, offers, talk, sound. Files of an older format keep working.
- **A kit holds content that authors may share:** bodies, clothes, walks, a talk box. It is a package of its own with versions, optional,
  installed beside the SDK. The build copies what is used into the zone's file, so a new kit changes no zone that is already online.
- Not in the engine, since every player would load all of it, a new hat would need a release, and a change would reach zones whose
  authors never asked.
- Later: `BODY` names each body by its hash, so two zones with the same kit body need one download and one place in memory.
- The nine rooms bring their own bodies and need no kit. It comes after them.
- Today the SDK is private to this repo and a zone must lie in `zones/`. Both have to go: a zone in a repo of its own is the test.

## Budgets

| What                     |  Computer |   Phone |
|--------------------------|----------:|--------:|
| Card, ten zones          |    0.3 ms |    1 ms |
| Card, the city's streets |    0.8 ms |    2 ms |
| Processor                |    0.3 ms |    1 ms |
| Finest body: in a talk   |         1 |       1 |
| Close, middle, far       |  8/40/200 |  2/8/40 |
| Specks, only in the city |     1,500 |     300 |
| Triangles in all         |   170,000 |  25,000 |
| Memory, one fixed pool   |     25 MB |    3 MB |

Triangles: up to 15,000 in a talk (6,000 on phones), 6,000 close with the face kept, 1,500 in the middle, 100 to 300 far.

Download: 5 MB a zone at most, about 25 to 40 for the ten. The limit counts per zone, as an author only controls their own.
A body of one's own is about 0.11 MB (reckoned). Bodies are shared within a zone, never between zones.
Brasscap's 103 people are 3.25 MB packed, proved equal: places to 0.21 mm, normals to 0.93 degrees, 1,626 triangles without area gone. A spoken line is about 12 KB at 24 kbit/s.

Poses at 60, 30, 15 or 8 a second by distance, blended; the place moves every frame. Nobody near and in sight changes level hard.
What stands hidden behind houses isn't drawn: the world's own test. People push a player softly and are never solid.
Bones in a compute step, weighing in the vertex shader; whether a pool of finished corners is better on an iPhone gets measured.

## Voices

Brasscap has 566 recorded lines, Driftwood 505, Pine Hollow 374, Nine Dragon 2,890. Usable without quests: 92 in Driftwood, 108 in
Pine Hollow. Brasscap has 112 such lines, but only 35 of them are recorded (matched by number and words), so its quest lines come first. The other five rooms have none: text there, and the mouth follows the letters as in Sky Reach's room. `AudioDecoder` takes bare
Opus in Chrome and in Safari from 26; where it is missing, the line stays text. Decode at play, keep a few lines, never a whole set (a
minute is 11.5 MB). No sound file goes into git, and nothing goes online before the licences of the voice tools are read.

### Never silent on E

Jake, 27 December: "im worried that streaming audio basically means i press E to talk and the audio is not there".

- Everybody's first line (about 0.5 MB a zone) comes with the people, before anyone can be spoken to.
- All other lines of the zone follow in the background, whoever is near first, and stay in the store: 1.9 MB in Driftwood, 1.4 in
  Pine Hollow, 0.4 in Brasscap. Only the city's 28 MB come by district, ahead of the player.
- The offer "Talk" appears when the first line is there, or after 2 s at the latest. The next lines are decoded ahead while one plays.
- **The gate:** land beside somebody and press E at once, 100 times, on a line of 10 Mbit/s and on the iPhone. All speak within 0.2 s.
- A line that fails goes on as text and is counted in the error report.

## The order

1. Brasscap's street beside its room, and the price. Under way.
2. The five things, the two files, `person()` in the SDK. Brasscap moves over; its formulas leave the engine.
3. E to talk, and Brasscap goes online with its people.
4. Voices in Brasscap, on the real iPhone.
5. Driftwood and Pine Hollow.
6. Cratefall, Mossgate, Signal Dunes, Sky Reach, then Nalati, whose bodies are the heaviest (76.6 MB in the room).
7. Nine Dragon with its far crowd, when the city is ready.

Each zone needs: pictures beside its room, the price in turns, its MB, and a run through every talk.

## Proofs that the engine stayed general

- No zone's name and no word of a kind of person in the crates that draw and move them: a test looks for it.
- A dog and a flock from the same five things, without new Rust.
- A made-up zone in a repo of its own, never seen by the engine, gets somebody who walks and talks.
