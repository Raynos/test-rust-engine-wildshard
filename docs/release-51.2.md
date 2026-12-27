# Release 51.2

Built and checked on 27 December 2026, not yet online.

A second small release for phones, on top of [51.1](release-51.1.md). The page and its engine are new, and the server says a word before it
starts again. World, zones, heroes and music are
those of [release 51](release-51.md), byte for byte, so nobody loads any of them again. Players of 51, 51.1 and 51.2 meet on the same server.

## In

- **A phone has a stick and at most three buttons,** those of what one does. On foot JUMP, FLY and RIDE, in the air UP, DOWN and LAND, on a
  mount what it can do and GET OFF. The rest is in the menu
- **One small line under the map** says how many pictures a second there are, and how long the server's answer takes. A tap on it shows all
  numbers. The small map now moves on an iPhone too: before, the ground in it stood still while one walked
- **Nothing zooms by accident.** A zoom made in the menu used to stay in the game for good. Whoever has one all the same can pinch it back, and
  a line says so
- **The game says what is wrong,** in one short line that is never in the way: the server restarts, no network, a new version, the graphics
  start again. After a break it goes on by itself where it can
- **After a sleep one goes on at the same place,** with the same view and on the same mount, also when the page had to load anew. 51.1 starts
  in the Village then
- **A browser that has no graphics card left for the page is believed at once.** After two refusals within half a second the page loads anew,
  and no longer waits 8 s first
- **A first visit no longer depends on the helper** that makes the zones' own shaders beside the picture. If it fails, the card that draws makes
  them one at a time, with pictures in between
- **The screen stays on while a phone loads,** and the loading goes on after a sleep

## Going online

- **The page first, then the server,** and back again both together. The two fit in either order: the messages between them are those of 51
- **Who has 51.1 open meanwhile stays in the world** with everybody else, sees players of 51.2 and is seen by them, and is told nothing. When
  the server starts again, the others are gone for a moment and come back by themselves. Nobody has to load anything. The new page comes with
  the next visit
- From then on the server tells every page before it stops, so 51.2 can say that it restarts. This first time it can't yet

## Checked

- **Tests:** 1,220 of Rust, 57 of the engine's drawing code, the runs with the real server, both lints, 100 files of TypeScript tests and the
  Mac app's 41 are green
- **Two people meet at the server** with every pair of page and server, 51.1's and 51.2's. Whoever is in comes back by itself when the server
  starts again
- **The picture is 51.1's:** ten zones from near and from afar, and the wood. At most 0.0063 % of a picture differs. Sky Reach from afar was off
  by 0.45 % in the first of two runs: a far cliff there has two tones in one and the same build, by what the page showed before. But for 210
  dots, 51.2's picture was one that release 50's page had shown. In the second run 0.0003 % differed
- **Shaders:** the new page makes none that 51 and 51.1 can't make, on a phone, in Safari's engine and on a Mac
- **In use:** hidden and back, low graphics, and 300 s of play over four zones. The first run of the play went wrong only in the test, which
  took the empty line for screen readers for a message
- **Left out, by the word of who leads this project's work:** a second run of the Mac's shader check. Its first missed two
  pipelines of Nalati's shadows that 51 made, `0836ce0a5e` and `4e3e8f90cc`. 51.1's page didn't make them in that run either, and the lines that
  changed there act only in Safari on phones
- **All ten zones** open alone and in the whole world, on the real page in Chrome, and stay without an error in five places each
- **Tests of the page:** 173 are green, and 2 were left out, since they need files that aren't in the repository
- After a sleep, in Safari's engine and in Chrome on a Mac: ten silent returns in a row fly on in the same page after 5 to 6 s. Without a card
  the page loads anew, and one flies after 3.9 s in Safari's engine and 3.1 s in Chrome, the middle one of three each. The ground is there in
  the first picture, and nobody on foot falls
- Fingers, buttons and messages in seven sizes and two engines: 1,113 looks, 2 of them red. Both were at 1180 x 745 in Chromium, where the
  test's finger came down below the menu's sheet, so nothing scrolled. With the finger inside the sheet all 87 looks at that size are right.
  The mended test comes with 52
- Its weight on the graphics card is that of 51.1

## On an iPhone 13

- **4 of 4 returns from another app fly on,** with the first picture 21 to 29 ms after the return
- **When Safari's graphics process dies,** the page gets out by itself, 4 of 4, staged on the real phone. Pictures are back after 3.7 s, and one
  flies after 13.6 to 16.3 s
- **A first visit on a rested iPhone 13 takes 7 to 8 s until one can fly, as with 51.** That is reckoned. Measured were 6.8 s in each of three
  visits with 51.2 and one with 51, on Low, with an emptied store, but with four shaders that the phone already knew from earlier runs
- **A first visit whose helper fails,** on a phone still warm from other runs, has its first picture after 11 to 12 s, and one can fly after
  13.4 to 13.6 s. Shaders alone take such a phone about twice as long as a rested one. If the helper comes back,
  the picture stops three times for 1 to 3 s, and no more after about 30 s. If it never does, it stops 11 times in 100 s. Both were staged

## Known

- **After a lost card an iPhone takes up to 16 s until one flies,** though pictures are back after 4: the page first loads the Village, unseen,
  and then the place where one was. The next release begins at that place
- **No Android phone has tried it.** What stands here about phones was measured on an iPhone 13 or in a browser on a Mac
