# Team engine: what is left, for whoever goes on (29 December, 10:32)

The owner's order of 09:42: finish and stop by 11:42. S = <temp>, E = S/teams/engine. All branches are in E/feet/repo, nothing is pushed. "Never compiled" means just that.

## 1. For a release

| Branch, full hash | State | For | Page |
|---|---|---|---|
| e4-ladders-60 f15c5afa2d1cdfde8ef220acb85d1c42a2f33806 | READY, on train.md; 278 physics tests, clippy, kit's tests green | ladders, page release after 60 | 4 |
| e6-own-sun b6b93c5a570a3a44b19eecf27d2fb1455439da15 | NOT ready: tests green, never seen in a picture; proof pair and border pair first | wrong shade at Signal Dunes; with team zones now | 8 |
| e5-music 4044024dfa0b76003d0690af9493826b2102c2c8 | READY, on train.md; not run inside the whole game | music in parts on computers | 5 |
| e2-mem-ready591 46435bca90f5d38df1cb82d62753ce61b84a1974; NEVER 4bcd4dc18 or aaf2457b8 (34 card errors when the store grows) | not finished: grows with 0 errors, no jump, but saves nothing once one flies; a walk not measured; twice as many late pictures, cause open | shapes store | 2 |
| e5-cook-59 6ceb41d46988e7b94c9ecbbfb86d7349bc6b639e | own test green, one zone cooked; NOT for main, NEVER merge whole (33 commits, the word needs 8) | thin parts; Cratefall's mast stands, but +7.1 MB and +24 % pages | 3 |
| train-57-soft-rim 323e9c517ecd19a0c3d06d71c7d0d40d4f0e434f | green on 57, not on today's main | shadows go over softly at a border | engine.md |

## 2. Not finished

| Branch, full hash | State | What |
|---|---|---|
| e6-mem-list 3f94021fd0aaeae03ebbe63748c47a54ae4a0aaf | never compiled | small stores, hiders' depth, sun's strips (page 6) |
| e5-mem-page 97b90080218802d231d05145436145e4dc452703 | never compiled to the end | lists by use (page 5) |
| e2-flying-main 44d25c398b39f9fb27c8782bbaa64f49eed323ae | unfinished | what holds up a fast flight; "pop in is pretty bad when flying" |
| e2-flying-nearest 9d8b561a092cdcd965c0137d6b2b3cea546575c1 | unfinished | nearest first in flight |
| e6-eye-59 96ad3140bc6f0ad4582f30d8ef043acbba627a0c, e6-trial-58 5d4b1c2bf9ce3a4b4a188f0e5b375d4af6b7ff4b | pairs missing | the eye in halls |
| e6-depth-59 3da24b6c0167766a04541f84865650ae967a505d | never compiled | sunbeams by the small depth, no more memory |
| e6-small-59 4c4c538b02c5b0df7a2391ab7d285e3674d17a8c | never compiled | small repeating pictures whole on the card |
| e7-walks-59 cb4b8330ec5369cbf66796412a467469331d10d1 | never compiled | nothing stands in for a zone's things |
| e5-smoke-59 6914d6a5ce0417b72f72e0774798d4ada937d359 | not through | smoke keeps its look far away |
| e1-shade-59 3bca6ba40c2508593bd7821057a2527bf4185033 | never compiled | a shadow that falls near is held |

## 3. Known, nobody has it now

- Holes in the other zones (Cratefall, Mossgate, six more): page 1, section 3.
- `Few` in cook.rs joins small things into blocks and breaks the pairs of fine form and stand-in. A thing with a stand-in should stay out.
- 124 door lamps missing in the city, nine west towers 40 m sooner: in the city's next source.
- Two passes: a zone that writes `beams` or `contact` into its traits switches them on by itself. Pair and price first.
- Memory: memory15.md, "What the known ideas really give".

## 4. Folders and jobs

- **E is 13 GB, it was 35.** All Rust build output is deleted (list: S/disk/cleaned-28-dec.md). What is left is sources, pictures, films, test tools and numbers.
- **Largest:** w/1-whale 2.5 (tests/: the zone check's tools, team zones uses them NOW, please leave), w/2-neighbours 1.8 (popin: films of flying; `air-57` and `air-58-60` are its "before"), w/5-memory 1.5, feet 1.1 (feet/repo holds ALL branches, never delete).
- **May go, but nobody of us did it:** w/2-neighbours/target-own/popin/films/air-55 and air-55-disk400, 0.6 GB. The command guard refused it once, so that's for the owner or the chief to say.
- **Uncommitted, small, all copied by the keep:** feet/repo (free.rs, walker.rs), feet/price/trial (four counting programs), w/4-base58 (the old count's starts), w/4-bodies (city bin files, made again by the zone's build), w/3-blocks (lastforms.rs), w/2-neighbours/target-own/mem (tight.rs, a count that never ran).
- **Built page to keep until zones has its pairs:** the shade's dist-cure, path on page 8.
- **Kept for good:** <kept>, by save.sh. It has every branch and the uncommitted files.

## 5. For the next one, learned the hard way

- 768 green tests didn't see a store that lost its shapes while growing; one visit on the card did. What touches the card's memory needs a visit that counts card errors before anybody says READY.
- A saving measured with a camera at rest says nothing about a player who walks. Measure arrival, walking and turning first.
- Look at what the zones really ask for before warning about a switch in the code (my false alarm on 59.1).
- An old count that finds a fault is no proof of the fault: Foundry Homes, Sky Reach's rings and Nalati's 259 were partly or wholly the count's.
- The card was the narrow place on 29 December: turns waited 40 to 70 minutes. Plan pictures first, builds second.

## 6. State at the end (29 December, 11:18)

- All helpers have ended. No job of team engine runs or waits. The three picture turns with "shade/" in their call belong to team zones (border.sh, after.sh, proof.sh); they read <temp>/shade: keep that folder until zones is through.
- Open points stand in docs/engine-2.7.md on branch engine-plan-27 (one commit on 59.1's main); the chief takes it in after release 60.
- The same branches lie in the main copy under refs/kept/: ladders-60, music-parts, own-sun, shapes-in-steps, slim-parts, small-stores, lists-by-use, flying, flying-nearest, eye-halls, beams-small-depth, small-pictures, no-stand-in, smoke-look, near-shade, soft-rim, pages-tight-count, plan-27.
