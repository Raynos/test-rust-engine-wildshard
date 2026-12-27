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

GATES-OPEN

## On an iPhone 13

- **28 of 28 returns from another app fly on,** 14 with the cure's first form and 14 with the one that is online. Six of them were with the
  numbers off, and the longest sleep was two minutes. 50 and 51 froze at 6 of 12
- **When Safari's graphics process dies,** the page gets out by itself, 2 of 2. That was staged on the real phone: it loads anew,
  has pictures again after about 10 s, and one starts in the Village. The third time within 91 s it stops with words and a button, as meant

## Known

- **No iPhone has lost its graphics card by itself while we watched.** The way out was tried on the phone and in Chrome, both times staged.
  Whoever it happens to starts in the Village again, not where they were
