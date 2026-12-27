# How people see each other

One server, and any number of pages up to 1,024. No accounts: a number for each visit, and a name that anybody
may choose. By default the server is on this computer, 127.0.0.1 and nowhere else, and the page that is online asks
for no connection. What it takes to have it on a machine of its own stands near the end.

- `crates/net` has the messages and the smoothing. The server, the page and the program that plays a
  crowd run the same code.
- `crates/server` hands out the page, and holds the room at `/live` (`--alone yes` leaves it out).
  `/live/stats` says how it does.

## What goes over the line

Each page moves its own body and says 20 times a second where it is, in 28 bytes. The server keeps the
last word of everybody and passes it on. One person at one moment takes 16 bytes, packed once a tick
and copied for all who see them.

- In sight: whoever is nearer than 1,000 m, the nearest 200 at most. They go out of sight at 1,150 m.
- The nearest 40 within 150 m are told of in every tick of 50 ms, all others in every fourth, or every
  second if they are fast. Whoever stands still is told of in every tenth.
- Memory is taken once, for 1,024 people. News for a page that hasn't heard the last half second of it
  isn't sent, and nobody waits for that page. After 10 s without a word from it, it is gone.

A page draws others in the past, between two moments that it knows: 100 ms at the least, and up to 350 ms
for those who are far, or over a line that loses much. It follows from how long one had to wait for news
of them lately.

- Without news they go on along the same curve for 250 ms, and slow down to a stand in the next 500.
- When better news shows that they were drawn wrong, they are drawn to their place over about 200 ms, and
  never faster than 20 m/s on top of how they move.
- Only more than 20 m at once is another place. There they fade out and in, as when they come and go.

## Names and waving

What somebody is called stands over their head. The menu makes up two words, one can write something else there,
and it is kept in that browser only.

- `Name::of` in `crates/net/src/name.rs` has the rules, for the page and the server alike: at most 16 letters,
  digits, spaces and `- ' . _`. It drops line breaks, unseen characters and whatever draws over others.
- The server passes a name on once to each page that sees that person, and again when it is new, at most once a
  second. No name is ever written into a log or a report; `Debug` prints "a name".
- Only bots are called "Bot …". A bot is who knows the 16 bytes that `server --bot-key <file>` writes into that file
  at its start.

The nearest 30 within 45 m are drawn, fading from 40 m on and hidden by whatever stands in front of them. Each name
is painted once, on a canvas, into its row of one texture (`crates/client/src/names.rs`); after that all of them are
one draw of 30 small pictures (`crates/gpu/src/names.rs`), 20 to 34 points high with their dark edge. Nothing of it
is made before somebody with a name is there.

**V** waves. It goes with the place (`Stance::Waves`), and is shown by the newest word and not as late as the rest,
so that it is seen within 0.2 s.

A page that slept, or whose line was new, says so in `Mine::begun`. It then hears all of it again: names, and the
crates that aren't at home.

## Crates and barrels

Loose things are the same for everybody. The server moves them by the page's own code
(`crates/physics/src/tumble.rs`, with Rapier) on the solid shapes of the same zone files, in each cell alone:
`crates/server/src/yards.rs`.

- Only what somebody is within 2.5 m of, or what still moves, is worked on and told of, in 16 bytes. What lies
  still costs nothing.
- Who pushes moves the thing on their own page at once, and says which way they mean to go. The server's answer says
  which of their words it counts, so the page compares the server's place with its own at that same moment and
  goes over at 2.5 m/s at most. All others see it 150 to 400 ms late.
- Who comes later hears first of everything in the cell that isn't at home. Something goes home when it fell off
  the world, or when nobody was within 120 m for 5 minutes.
- Of each kind of zone the nearest cell counts, among the nine round a page.
- Whoever stands on a lift or a ship pushes like everybody else: their place in the world counts.
- What is pushed onto a lift, a ferry or a train goes along with it (`crates/physics/src/tumble/decks.rs`). There its
  place counts in the deck's own metres. Everybody knows from the clock where the deck is, so a crate that rests on it
  costs nothing and isn't told of again, however far the deck goes. It carries people as its deck does.
- The ship that a player steers takes no crates: they aren't held up by it.

Without a server, or after 5 s without a word from it, each page has its own crates again. If the server can't
read the zone files it says so once, and goes on without shared crates.

## What the server believes

It checks how far somebody can have come since their last word: 42 m/s level, 17 up, 62 down, with
something saved up for lines that hang. Another place at once is allowed every 3 s, for whoever flew
there or was put back after a fall. What isn't possible isn't passed on.

**Open: the height over the ground.** The server doesn't know the ground yet, so somebody who hangs in
the air is believed. That ends when it has the solid shapes and walks everybody by itself.

## Who comes in

- **The same release.** The first word of a page has a number for the code that it shares with the server: all of
  `crates/net` and `crates/physics`, worked out by `crates/net/build.rs`. A page with another one hears
  "another release: load the page again" (4001) and stays out. If all 1,024 places are
  taken it hears so (4002). What the player reads then, and when the page asks again: [network.md](network.md).
- **Not too much.** A page says about 22 messages a second. Whoever says more than 40 a second for long, or more
  than 200 at once, is cut off (1008), and whoever says more than 512 bytes at once (1009). 10 s of silence end a
  line too.

## On another machine

Nothing here is online, and no name or address of a server is in this repository. Four things make it one, and
the machine may do other work beside it:

- **The server** still listens on 127.0.0.1 alone. Caddy stands in front of it on the same machine, speaks https
  and wss, and says in `X-Real-IP` who asks. `tools/people/Caddyfile` and `people.service` are examples. Whoever
  looks after the machine takes them over by hand, beside what is there.
  - `--page no`: it hands out no page and no files, only the room. `/live/stats` is for the machine itself.
  - `--pages https://example.org`: only that page may come in. A list has commas. Browsers say truly whose page is
    open.
  - `--behind yes`: `X-Real-IP` is believed, and one address gets 32 lines at once (`--per-address`), and 40 new
    ones and then one every 2 s. A long address (IPv6) counts by its network.
- **The page** is built with `PEOPLE_SERVER=wss://people.example.org/live web/build.sh`. Without that it looks
  for nobody but on localhost. `tools/pages/publish.sh` only takes such a page with `--people`.
- **With every release** the server is built anew, from the very commit that the page is built from, and laid beside the
  page with its sum: `tools/people/put-up.sh --build <folder>`. If the code of `crates/net` or `crates/physics` has
  changed, as from release 40 to 41, the server of the last release turns the new page away. If they haven't, it may stay:
  `node tools/people/release.ts <the release before>` says which, and [network.md](network.md) what follows.
- **Its files** come from `tools/people/put-up.sh`: `--build` makes the server for Linux, and `--send` puts it into
  one new folder there, named by the commit, with the zone files that it reads.
  - It doesn't come as root, starts and stops nothing, and changes nothing outside that folder. It takes no old
    release away: each has about 120 MB.
  - It stops if a Caddy file is in the target folder or above it, or anything in the target folder that it didn't
    make, and if the disk would have less than 2 GB left.
  - Pointing the service at the new folder and starting it again is the machine's own affair. It comes right before
    the page of the same release.

`tools/people/try.ts` tries the whole way in real browsers on one computer: a page on https, a program in front
that speaks wss, and the server as above. `tools/people/put-up.test.ts` tries `--send` with a stand-in for ssh.

`tools/people/two-tabs.ts` looks at people in the real page: two tabs and a third that comes later, on foot, on a mount,
in the water, on a lift, waving and pushing crates, zone by zone, with a film of each.

## Measured

23 December 2026, MacBook, with much other work on it. Everybody on 400 x 400 m, a quarter of them riding
at 20 to 40 m/s, for 10 s. `walkers` plays them over real connections:

```sh
cargo run --release -p server --bin server -- --port 8300   # and beside it
cargo run --release -p server --bin walkers -- --people 1000 --port 8300
```

| People | Bytes/s up | Bytes/s down | ms a tick | One processor |
| ---: | ---: | ---: | ---: | ---: |
| 100 | 560 | 17,600 | 1.0 | 1.9 % |
| 1,000 | 560 | 28,900 | 20.9 | 33 % |

A tick has 50 ms. Bytes are for each page and without the line's own headers, which add about 1,200 a
second each way.

How true the picture is, with 100 people. A step is from one picture to the next, 120 times a second.
Who rides at 40 m/s goes 33 cm in it:

| Lost, doubled | Late, up to | Behind, half | Step off, 99 % | Worst |
| ---: | ---: | ---: | ---: | ---: |
| none | 0 ms | 195 ms | 1 cm | 4 cm |
| 5 % each | 60 ms | 261 ms | 3 cm | 15 cm |
| 20 % each | 200 ms | 344 ms | 4 cm | 28 cm |

Of 2 million places drawn over the worst line, one body was more than a metre beside its way, for 0.06 s.
A WebSocket loses nothing, it only comes late. What is lost here is made up, for the lines to come.
