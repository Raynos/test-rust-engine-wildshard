# The line, and everything that can go wrong

What a page and the server say to each other, how the line lives and heals, and what the player is told
of every fault in the game. How people look to each other is in [people.md](people.md).

**The rule.** Nothing goes wrong in silence, and nothing is said that heals by itself in a moment. The
world goes on without a server, so no fault of the line ever stops the player: one small line at the top
says what is, and when it is tried again. Only what stops the engine for good takes the whole screen.

## 1. Who has what

| Part | Where |
| --- | --- |
| Messages, version, reasons for an end | `crates/net/src/say.rs` |
| The room, its limits, who may come in | `crates/server` |
| The line: dials, waits, measures | `web/live.js`, a worker |
| What came, others, their smoothing | `crates/client/src/live.rs` |
| Whether pictures come | `crates/client/src/asleep.rs`, `page.rs` |
| What is said in flight | `web/states.js` |
| What is said on the whole screen | `web/loading.js` |

The line's worker writes how it stands into shared memory. So the page can say it even when the drawing
worker stands still.

## 2. The messages

One WebSocket at `/live`, binary, little-endian. The first byte says what it is.

| Byte | From | What | Bytes |
| ---: | --- | --- | ---: |
| 0 | page | `Hello`: version, release, list of heroes | 10 |
| 1 | page | `Mine`: where I am, and the last tick I heard | to 28 |
| 2 | page | the same, from one who only looks on | |
| 3 | page | `Ask`: what time is it; my clock shows this | 9 |
| 4, 5 | page | what I am called, as a person or a bot | |
| 128 | server | `Welcome`: version, my number | |
| 129 | server | `News`: a tick, and who is where | |
| 130 | server | `Answer`: the server's time, and my clock back | 13 |
| 131 | server | crates: where they are, and which are mine to push | |
| 132 | server | names of those in sight | |

Names are in `name.rs`, crates in `things.rs`, the rest in `say.rs`. A message that isn't as it should be
ends the line; none is ever guessed at.

**Who does what.**

| | Page | Server |
| --- | --- | --- |
| Opens | dials, says `Hello` first | answers `Welcome`, or ends with a code |
| Each 50 ms | `Mine`, when it has moved | `News` to each, of those near by |
| Nothing happens | still says so now and then | still speaks every 0.5 s |
| Time | asks once a second | answers at once |
| Silence | 5 s: ends it and dials again | 10 s: ends it |
| After a loss | says it knows nothing any more | tells crates and names again |
| Holds | its own body, place, mount | who is here, crates, the clock |

Nothing of a session is kept on the server. Whoever dials again is a new number at the place that the page
says, so a break costs no more than the seconds it lasts.

**Version.** `Hello` has the number of the messages' form, `VERSION` = 7 in `crates/net/src/lib.rs`, and `RELEASE`: a print of all code in
`crates/net` and `crates/physics`. Both must be the server's own, or the page isn't let in. So page and
server of one release belong together, and a release brings both.

**Time.** The page asks 10 times quickly and then once a second, never in step with the server. From the
answers it knows the server's clock, and how long the way there and back takes. The server reads every
50 ms, so the shortest of the last five answers counts.

**Prediction.** Each page moves its own body, at once and by itself. The server believes what is possible
and passes it on. Only crates are the server's to move; the page that pushes one moves it ahead of the
answer. Others are drawn 100 to 350 ms in the past.

**Limits.** The server hears 8 messages of a page in a tick of 50 ms, and lets in 32 lines of one address,
40 new ones at once and then one every 2 s. News that a page hasn't taken for half a second isn't sent.

**Ends.** The server's last word is a code:

| Code | Means | The page asks again after |
| ---: | --- | --- |
| 4001 | another release | 1 min |
| 4002 | full | 30 s |
| 4003 | it starts again | 1 s |
| 1002, 1008, 1009 | not ours, too many, too large | 30 s |
| none | cut, or silent | see below |

A server that is told to end (SIGTERM, Ctrl-C) says 4003 to everybody, waits 0.4 s, and goes.

### Releases: does the server have to change?

Two releases fit together if `RELEASE` and the list of heroes are the same. `RELEASE` is a print of the text
of `crates/net` and `crates/physics`, so a comment there is another release too. This says it:

```sh
node tools/people/release.ts <commit of the release before>   # exit 0: they fit, 3: another release
# ... --heroes <its world.traits> <the new one>                and the list of heroes too
```

`tools/pages/publish.sh` asks it for every page with a server, and stops if they don't fit and nobody said
`--server`.

**They fit: only the page goes out.** The server stays as it is. Pages of both releases are in one world and
see each other, and nobody is told anything. The new server can come at any later time.

**They don't fit: first the server, right after it the page.** Both are ready before the first step.

| Who | Between the two | After it |
| --- | --- | --- |
| Has the old page open | flies on alone, "Server is updating" | "New version" |
| Opens the page | gets the old one, the same | gets the new one, is in |

The other way round, page first, a new page flies alone with "Server is updating", and is in by itself within
75 s of the new server's start.

No page ever loads itself again for this. A refused page looks once a minute whether a newer one is there: if
so it says "New version" with the button, else "Server is updating". A page of release 51 can't look: it says
"load again to see others" under the small map all the time, and asks again after about 5 minutes.

So what only the server says or does, such as the code 4003, stands in `crates/server` and not in `crates/net`.
What changes in `crates/net` or `crates/physics` waits for a release that changes the server anyway.

## 3. The states of a line

```text
             no server for this page
   [begins] ------------------------------> [alone]   for good, not a word
       |
       v           first news
   [calls] ------------------------------> [is there] <--+
     ^   |                                  |            |
     |   | cut, or 10 s without an answer   | cut, 5 s   | first news
     |   v                                  v silent     |
     |  [waits 0.25, 0.5, 1, 2 ... 30 s] <--+            |
     |   |      |                                        |
     +---+      | back on the page, network is back,     |
     |  time    | "Try now"                              |
     |  is up   v                                        |
     +------ [calls at once] ----------------------------+

   4001, 4002 at any time: [refused], waits 1 min or 30 s, then [calls]
```

Each wait is a quarter shorter or longer by chance, so that not all pages come at once.

**Back on the page.** The page tells the worker (`CALL`). If it waits, it dials at once. If the line looks
open it has 1.5 s to say something, since a phone cuts what a page had open while it was away. Then it is
dialled anew.

| What | Time |
| --- | ---: |
| The server says something at least every | 0.5 s |
| The page counts a silent line as lost after | 5 s |
| The page gives a line that doesn't open | 10 s |
| The server drops a silent page after | 10 s |
| Others stand still after | 0.75 s |
| Others are gone, and the page's own crates back | 5 s |
| The page's own inhabitants come after | 10 s |
| The worker of the line is made anew when dead for | 10 s |

## 4. How it is said

One line, one at a time, the worst first: a picture that stands still, the graphics card, the line, a slow
line. `judge` in `web/states.js` decides it alone, and `tools/pages/states.test.ts` has every rule.

- **Quiet.** After a return to the page nothing is said for 5 s, and nothing while the first new try is
  still under way, up to 30 s. A break of under 1 s is never mentioned. "Reconnected" comes only if
  somebody was told of the loss.
- **Calm.** It says what is and what happens next. After 2 min it gets small and says for how long, such
  as "Connection lost, 2 min, Try now". What nobody can change, such as a full world, gets small after 10 s.
- **Colours.** Blue for what is planned, amber for what is worse than usual, red for a standstill, green
  for well again. Never the colour alone.
- **Place.** Top middle, and in windows up to 1400 points wide below the numbers and the version. On a
  phone where `web/touch.js` says (`--say`). Its height is in `--states`, and
  other lines make room.
- **Keys and thumbs.** What can be done has a button of 44 points and a key: **R** loads again, **T** tries
  now, **X** later. For "Try now" the whole line may be pressed. A key counts only while its button is there,
  and the game uses none of the three otherwise.
- **Read aloud.** Once when it begins, and never the seconds that count down. Red is read at once.
- **Still.** Nothing turns for those who asked their system for less motion.

## 5. Every fault

*Said* is in flight unless it names the whole screen. Desktop and phone have the same words; on a phone
the keys' letters are left out.

### The line

| State | Noticed by | Said | Heals |
| --- | --- | --- | --- |
| Lost | cut, or 5 s silent | Connection lost | dials on |
| Lost, long wait | wait over 3 s | Next try in 9 s | or "Try now" |
| Never there | 10 s | Can't reach other players | dials on |
| Offline | the browser says so | You're offline | at once when back |
| Server restarts | code 4003 | Server restarting | dials after 1 s |
| Another release | code 4001 | New version | "Reload" |
| Page is newer | the same, after that | Server is updating | asks each minute |
| Full | code 4002 | World is full | asks every 30 s |
| Sent away | 1002, 1008, 1009 | Server refused connection | asks every 30 s |
| Well again | first news | Reconnected, 2.5 s | |
| Slow | over 250 ms for 5 s | Slow connection, 480 ms | |
| Unstable | five ways 250 ms apart | Unstable connection | |
| Its worker died | no count for 10 s | as "lost" | a new worker |

Slow and unstable are said for 5 s, once a minute at most.

### Pictures and the card

| State | Noticed by | Said | Heals |
| --- | --- | --- | --- |
| No pictures | 3 s in flight | nothing yet | asked to draw |
| Still none | 5 s | Game froze | "Reload" |
| Still none | 20 s | loads again | same place |
| Error in the worker | its error event | loads again after 1 s | same place |
| Asleep after a return | 5 s in view | One moment | loads again |
| After that | | You're back | |
| A third time in 5 min | counted | Reloading didn't help | "Reload" |
| Card lost | the browser says so | Graphics restarting | opened anew |
| Card doesn't open | 30 s | loads again | same place |
| Three times in a minute | counted | whole screen, why | "Try again" |
| Browser too old, no WebGPU | at the start | whole screen, advice | |
| Memory full | at the start | smaller, or whole screen | |

*No pictures* counts pictures that were really sent to the card. A worker may answer and get frames and
still draw nothing. While the card goes on finishing shaders it has 60 s and not 20.

*Asleep after a return.* A phone may stop the drawing worker behind another program and never wake it: no
timer, no message, no frame, no error, while the page itself goes on. So the page asks at once on a return,
and each second. If within 5 s in view nothing is heard and no picture has come, it says "One moment. Your
phone put the game to sleep" and loads again, once for each return, with the place, the view and the way of
moving kept. The word stays until one flies. Two loads in five minutes are the limit for both kinds; then
the player decides.

It is 20 s and not 5 while nobody could fly yet on this page, or if the worker's last word was that a shader
is under way. A sign of life begins the wait anew: a frame, finished work of the card, bytes sent to it. The
worker may live for a moment and hang only then, so that holds for the first 10 s after a return.

A card that is opened anew is a cure already under way. After a return the worker tries that first, if the card says
nothing for 3 s. If it gets no new one (two refusals at once are enough, or five in 7.5 s), or the new one doesn't answer within 5 s either, it says so
(`no_card`), and the page loads again: the worker decides that by itself. The page steps in only where the
worker doesn't. One without a sign has 20 s then, and a card that is open and has drawn nothing has 30 s.
Until it has drawn again nobody is told of a standstill. All these loads go by one count, and those after a
return by `fresh.html`, for a new process of the browser's.

The new load waits for no word of the worker, which may hang in a call to the graphics card. The page keeps
the place itself, four times a second while pictures come. It ends the worker, gives the browser 0.2 s for
the memory, and loads.

`states.healed()` gives the reason and the seconds it took.

*The kept place.* Every load that the player didn't ask for keeps it, and so do "Reload" in a message, another
choice of graphics, and a page out of the browser's store. It travels in the tab's own storage and never in
the address. The next page takes it out at once, so it counts for one load, and only for five minutes. The
engine begins there: nothing of home is loaded or drawn first, and nobody is sent anywhere. An ordinary reload
begins at home, and so does "Try again" after an error: the place itself may be what the engine can't bear.

### Loading and files

| State | Noticed by | Said | Heals |
| --- | --- | --- | --- |
| Nothing new | 30 s | loading screen | details to copy |
| Nothing at all | 60 s | loads again, once | |
| Download breaks | the request fails | loading screen, corner | asks again |
| Server is busy | 429, 503 | the same | waits as told |
| File of another release | its name is gone | a panel | "Reload" |
| File damaged | its hash | a panel | loaded anew |
| Loader died | its count stands | nothing | a new loader |
| A zone doesn't come | the ground is missing | "still arriving" | comes later |
| Store full, emptied | the browser says so | in the menu's details | goes on |
| Page died last time | a mark that stayed | next loading screen | |

### Without a fault

A second tab is a second person. A page kept by the browser (back button) loads again.

## 6. The numbers

| | Computer | Phone |
| --- | --- | --- |
| Where | upper left, in the picture | under the small map |
| What | fps, longest wait, line | fps, line |
| How often | 4 times a second | twice a second |
| More | Settings: All | a tap |

Amber under 50 pictures a second and over 250 ms of line, red under 30 or when one picture took over
100 ms. `--` when nothing was heard for 2.5 s. The longest wait counts from the last return to the page.

`window.states.numbers()` gives `{ latency, line }` to whoever shows them.

## 7. Tests

| What | Test |
| --- | --- |
| Waits, silence, return, reasons | `tools/pages/live.test.ts` |
| What is said and when | `tools/pages/states.test.ts` |
| How it looks, in eight sizes | `tools/pages/states.ts` |
| The kept place: once, not for long | `tools/pages/place.test.ts` |
| Nothing of home drawn before it | `tools/people/back.ts` |
| No answer, frames, pictures, or waking | `asleep.rs` |
| The server's goodbye | `crates/server/tests/door.rs` |
| All of it with a real server and card | `tools/people/faults.ts` |
| Whether two releases fit | `tools/people/release.ts` |
| An open page while the server changes | `tools/people/takeover.ts` |
