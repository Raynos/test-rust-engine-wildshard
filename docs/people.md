# How people see each other

One server on this computer, 127.0.0.1 and nowhere else, and any number of pages up to 1,024. No
accounts and no names: a number for each visit. The page that is online asks for no connection.

- `crates/net` has the messages and the smoothing. The server, the page and the program that plays a
  crowd run the same code.
- `crates/server` hands out the page, and holds the room at `/live` (`--alone yes` leaves it out).
  `/live/stats` says how it does.

## What goes over the line

Each page moves its own body and says 20 times a second where it is, in 28 bytes. The server keeps the
last word of everybody and passes it on. One person at one moment takes 16 bytes, packed once a tick
and copied for all who see them.

- In sight: whoever is nearer than 1,000 m, the nearest 200 at most. They go out of sight at 1,150 m.
- The nearest 40 within 150 m are told of in every tick of 50 ms, all others in every fourth, and
  whoever stands still in every tenth.
- Memory is taken once, for 1,024 people. News for a page that hasn't heard the last half second of it
  isn't sent, and nobody waits for that page. After 10 s without a word from it, it is gone.

A page draws others 100 ms in the past, between two moments that it knows. Without news they go on for
250 ms and then stand.

## What the server believes

It checks how far somebody can have come since their last word: 42 m/s level, 17 up, 62 down, with
something saved up for lines that hang. Another place at once is allowed every 3 s, for whoever flew
there or was put back after a fall. What isn't possible isn't passed on.

**It doesn't know the ground yet.** Somebody who hangs in the air is believed. That ends when the
server has the solid shapes and walks everybody by itself.

## Measured

23 December 2026, MacBook, with other work on it. Everybody on 400 x 400 m, a quarter of them riding
at 20 to 40 m/s, for 10 s. `walkers` plays them over real connections:

```sh
cargo run --release -p server --bin server -- --port 8300   # and beside it
cargo run --release -p server --bin walkers -- --people 1000 --port 8300
```

| People | Bytes/s up | Bytes/s down | ms a tick | One processor |
| ---: | ---: | ---: | ---: | ---: |
| 2 | 560 | 480 | 0.05 | 0.1 % |
| 100 | 560 | 16,254 | 0.8 | 1.5 % |
| 1,000 | 560 | 25,923 | 12.2 | 23 % |

Bytes are for each page and without the line's own headers, which add about 1,200 a second each way.

How true the picture is. "Off" is how much longer or shorter one step from picture to picture was
than the real one, 120 times a second:

| People | Lost, doubled | Late, up to | Behind, half | Off, 99 % |
| ---: | ---: | ---: | ---: | ---: |
| 100 | none | 0 ms | 115 ms | 0.6 cm |
| 100 | 5 % each | 60 ms | 121 ms | 15 cm |
| 100 | 20 % each | 200 ms | 148 ms | 41 cm |
| 1,000 | 5 % each | 60 ms | 116 ms | 18 cm |

Over the bad lines with 100 and more people, the worst step was off by 1.5 to 5.3 m.
