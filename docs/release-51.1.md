# Release 51.1

Built and checked on 27 December 2026, not yet online.

A small release for phones: only the page and its engine are new. World, zones, heroes and music are those of [release 51](release-51.md),
byte for byte, so nobody loads any of them again.

## In

- **After a return from another app the picture goes on.** On an iPhone the engine stood for good in one call: it waited for a piece of the
  card's memory from before the sleep. Now a hidden page sends nothing to the card. Back again it asks the card first whether it has done
  all it was sent, touches nothing from before, and only then draws on. 50 and 51 froze there
- **No answer from the card costs nothing any more.** Each silent return counted as a loss: at the second the engine took smaller pools, and at
  the fourth it stopped. Now it only opens the card anew at the same place
- **An iPhone that gets no card after a sleep** loads the page anew by itself, in a new process, at most twice in five minutes, and starts in
  the Village. After that it says what is wrong and has a button
- **One wrong time of the browser no longer holds the picture up.** In low graphics one frame with a time 12 s ahead stopped all pictures
  for 12 s

## Checked

- **Returns, in Chrome and in Safari's engine on a Mac:** a hidden page sends nothing to the card. With a card that never answers it flies again
  each time after 5 to 6.3 s, ten returns in one visit, at the same place and with the same pools. If the card is gone and the page gets no other,
  it loads anew after about 8 s and one can fly after 10 to 11 s. The third time in five minutes it says so, with a button
- **Tests:** 1,213 of Rust, 57 of the engine's drawing code, the runs with the real server, both lints, 96 files of TypeScript tests and the Mac
  app's 41 are green
- **The world is 51's, byte for byte:** 66 files, not one of them new. Whoever still has 51's service worker gets the new page at once
- **The picture is 51's:** all ten zones from near and the wood, and in every one of them at most 0.0006 % of the picture differs, less than 51
  sometimes differs from itself
- **Shaders:** the same as in 51, on a phone, in Safari's engine and on a Mac. On the Mac it made one more in this run, and 51 makes that one
  too
- **In use:** three times hidden for 30 s with the numbers on, a visitor who still has the files of 51, low graphics, two players who see each
  other at the new server, and 300 s of play
- **Going online:** all checks of the upload passed. One row in Firefox needed its second run, see "Known"

## On an iPhone 13

- **28 of 28 returns from another app fly on,** 14 with the cure's first form and 14 with the one that is online. Six of them were with the
  numbers off, and the longest sleep was two minutes. 50 and 51 froze at 6 of 12
- **When Safari's graphics process dies,** the page gets out by itself, 2 of 2. That was staged on the real phone: it loads anew,
  has pictures again after about 10 s, and one starts in the Village. The third time within 91 s it stops with words and a button, as meant

## Known

- **No iPhone has lost its graphics card by itself while we watched.** The way out was tried on the phone, in Chrome and in Safari's
  engine on a Mac, always staged. Whoever it happens to starts in the Village again, not where they were
- **Firefox, in one of two runs of the browsers' check:** on a small upright phone, "Fly early, no errors" found the same error twice in the
  console: `Failed to load ‘’. A ServiceWorker intercepted the request and encountered an unexpected error.` (`isolate.js`, line 284). One could
  fly all the same. Our guess, not proven: the test opens the page anew while files are still on their way. That code is the same as in 51
