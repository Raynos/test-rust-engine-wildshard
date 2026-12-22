# Start the ten zones before the engine

At 200b55d. JS and HTML below live in web/, Rust in crates/client/src/.
M means measured, R reckoned, G a proposed budget or guess. Times in seconds.
R assumes 50 Mbit/s, 0.10 s RTT, decimal MB, no packet loss. The waits
overlap. Do not add them. A delayed start is not necessarily time saved.

## What actually waits, largest first

1. **R 116.32 s for 727 MB** at line rate, 581.6 at 10 and 29.08 at 200.
   loader.rs:210-257,277-312 holds facts, code and page service until the
   last whole shard in a share. world.rs:363-397,498 joins all shares before
   uploads. draw.rs:1324,1520 starts frames only afterwards. For Fly early
   the avoidable wire tail is (727 − simple MB) / 6.25 s. Simple size unknown.
   Play still needs all bytes. The four promises already run together.
2. **R 88.04 s until the last GET starts** under equal bandwidth sharing.
   loader.rs:210-237 pins kind modulo four. M local out/play has 687.49 MB
   across lanes of 230.29, 282.67, 47.97 and 126.55 MB. R later GETs start
   at 3.26, 27.33, 34.94, 69.45, 69.46 and 88.04 s from first shard, even
   with free disk and CPU. Sum min(lane total, preceding bytes in that
   lane) across lanes and divide by 6.25. No line loss if one GET fills it.
3. **M phone 0–5.60 s**, once 22, to engine code on f817ecd with busy Wi-Fi.
   index.html:9-10,173,197-206 puts parser scripts, CSS and deferred UI
   before client.js, then Wasm, page.rs:936, start.rs:33-44 and worker.js:43-46
   before draw can spawn loaders. R two RTTs for glue then Wasm, up to two
   more for cold nested worker scripts if uncached. All within or adjacent
   to that span. Preload code, start data independently of all of it.
4. **M 5.60–5.87 card, 5.87–5.90 pools, 5.90–10.95 engine shaders.**
   draw.rs:1301-1324 and crates/gpu/src/renderer.rs:230-258 gate
   CPU world assembly on the whole renderer. Up to 5.35 s of overlap if
   data is ready. **Zero enforced shader wait before network** even on
   f817ecd (draw.rs:1298,1307). world.rs:193-211 relays through busy draw.
   loading.js:248-256,386-392 can start the world clock on card completion.
   The log cannot establish the first GET. Timestamp inside the loader.
5. **R 0.48–1.64 s** before shard lookup. loader.rs:186-217 downloads and
   parses the 11 MB world four times. One to four 2.4 MB wire bodies plus
   RTT depending on cache sharing. world.rs:369-370 decodes all layouts
   eagerly. menu.js:116-155,756,808 separately reads a prefix per document
   (M 421,568 bytes needed locally), copying on main. Zero required delay.
6. **R 0.3 s of table RTTs per three-file lane**, plus unmeasured rebuild.
   loader.rs:225-237 requests tables after each file, even warm.
   tools/pages/prepare.ts:31-42 omits them, unlike tools/pages/like.ts:37.
   zone.rs:350-359 then allocates and rereads each whole shard.
   G at 500 MB/s aggregate, local rereads cost 1.37 s plus CPU.
   Ship validated links with fronts.
7. **R 0.2–0.3 s cold** for late registration, worker script and reload
   in tools/pages/prepare.ts:27-29 and tools/pages/isolate.js:48-58, plus
   scheduling. The 3 s controller timeout is conditional. Only shared
   memory needs isolation. The first document can start useful work.
8. **0–0.20 s** polling menu.js:25,757-775 and **0–0.10 s** painting
   loading.js:521,661-665,814. The latter waits for shaders after frames.
   draw.rs:640-676 and world.rs:1192-1210 also check nearby shaders, four
   frames (~0.067 s at 60 Hz), 1 s idle fallback or 0.30 s calm for full.
   Use explicit coverage and completion events. Gate only required shaders.
9. **0–0.15 s** per three-file lane for cache telemetry alone, loader.rs:225,
   steps.rs:110-123. store.rs:31-50,138,185,238-249 repeats directory lookup,
   opens twice on miss, checks resumed files end to end, flushes and reopens.
   loader.rs:258-264 waits for store.rs:148-165 serial cleanup. G 0.01 s
   per open at 10 ms, plus bytes / disk rate for checks. Defer cleanup.
10. **Unmeasured** world.rs:537-650 drains the GPU per kind before requesting
    zone shaders (G 0.011 s at 1 ms × 11 drains, plus larger batches).
    draw.rs:1320,779-785 limits updates to one frame in flight. Keep memory
    bounds, overlap uploads and compilation. loading.js:235-255 adds ten
    parallel HEADs, 0 s enforced, ~0.10 s to learn sizes. No need for them.
   loading.js:255-256,282-286 starts rows in sequence and resets speed
   on every open. loading.js:450,469 hides rate for 0.3 s and ETA for
   ≥4 s and 2 MB. These affect display only. Track each request directly.

Off the default path, menu.js:315-342,419-431 serializes image decode, fades
(0 or 0.45 s each), steering (up to 30 s) and pose (2.5/5/12 s caps). Prepare
pose behind the cover. loader.rs:79-86 retries after 1/2/4 s then waits for
a signal (loading.js:315-320 every 10 s). Free that slot for other work.
Recovery timers and the 14 s ETA at loading.js:470 are not startup sleeps.

## Proposed iPhone path (G)

- First head bytes inline a small build manifest with hashes, sizes, offsets,
  card facts and order. Register isolation immediately. Retain the one-reload
  guard, choice and first time origin. Skip menu fetches on both documents.
  With native COOP/COEP skip the bridge. On Pages, after claim message the
  service worker and reload on acknowledgement, without waiting for bodies.
  Keep its existing document and worker headers. Bundle worker imports
  (worker.js:3-5). Start disk and draw workers in the isolated head.
- Prime four immutable 256 KiB coarse objects with ordinary 200 GETs. Keep
  one promise per hash under message.waitUntil, put in Cache Storage, serve
  matching requests from that promise via respondWith. Check cache on restart.
  Never cache a 206 there. Keep navigation free. After isolation the disk
  worker adopts these bytes, verifies and commits, then drops temporary copies.
  Bound the initial bridge to 1 MiB. At 200 Mbit/s this lasts only 0.042 s.
  If reload takes longer, pipeline more small objects to cache with a
  bounded number in memory. Hand off the issued list before new scheduling.
  If storage is refused before starting, fetch in document two instead.
- One dedicated I/O worker owns OPFS. Launch independently of draw. Issue
  ten 256 KiB starts total (four above included), one world GET and then
  2 MiB contiguous ranges per kind, smaller at boundaries. Fold links into
  each coarse section. R at local sizes before adding links, 10 + 1 + 332
  = 343 data GETs, using ceil((size − 256 KiB) / 2 MiB) per remaining file.
  Retain compressed, independently decodable blocks. No overlapping ranges.
- Start four data requests, refill on completions, grow to eight if starved.
  At 200 Mbit/s × 0.1 s the pipe holds 2.5 MB. Keep more than that pending,
  stagger refills and split the tail. Use cache: "no-store" on ranges.
  HTTP/2 priorities are hints. Admit world, first views and engine first,
  then all ten coarse sets before detail. Delay gallery art. Never wait for
  motion or a button. Check exact 206 offsets, lengths and version. If 200
  replaces a range, cancel siblings and consume one verified whole stream.
- Write response chunks directly at offsets, handle short writes and flush
  before journaling verified pieces. File length cannot prove coverage.
  One owner also serves reads. Transfer bounded buffers by MessagePort to
  two decode workers, then draw. Cap outstanding decoded bytes, e.g. 8 MiB.
  Avoid whole-file buffers, clones and growing Blobs. Probe quota and handles.
  On denial use bounded IndexedDB pieces. If storage runs out, report it.
- Compile Wasm once and share the module. Start the adapter in draw while
  code arrives. Parse world once, send compact facts, upload and compile
  as each front arrives. Define simple as far records, coarse geometry,
  base mips and required tables for every kind in the 5 × 5. Visibility
  changes order only. Fly early needs all ten simple sets and a usable
  frame. Play needs full completion. Keep downloading throughout flight.
  Aim for max(simple transfer, preparation) plus final upload and frame.
  Main handles input and 10 Hz counters directly from workers, either aspect.
- On hide checkpoint, stop stall clocks. On pageshow/visible reacquire locks,
  reconcile journal and active jobs, resume holes. A second tab follows the
  owner. Eviction or process death can lose in-flight bytes. Warm intact
  builds read manifest and verified data locally, zero data GETs. Cache
  versioned shell and code too. Navigation can still revalidate.

## Two local headless probes, M

Busy Mac, one-minute load 55–66. Playwright WebKit 27.2 and Chromium 158,
HTTP/1.1 loopback, no engine or GPU workload. One sample per condition.

1. Modified isolate.js in memory as above. Delay scripts and HTML 100 ms,
   split a 64 KiB seed by 550 ms. WebKit server saw seed and reload at
   0.353 s, last byte 0.903, isolated worker verified at 0.928. Chromium
   0.392/0.394/0.943/0.963. Both had two documents and exactly one seed GET.
2. Four 256 KiB ranges, same URL, delays 220/165/110/55 ms. Both refused a
   concurrent read-only handle. Flush, close, reopen and compare all 1 MiB
   passed. Direct worker A/B, first-to-last request spread default vs
   no-store was 0.002/0.002 s WebKit and 0.501/0.000 s Chromium. With
   no-store both wrote in reverse order. No payload crossed page JS.

[Handle rules](https://developer.mozilla.org/en-US/docs/Web/API/FileSystemFileHandle/createSyncAccessHandle)
and [iOS suspension](https://webkit.org/blog/8970/how-web-content-can-affect-power-usage/).
These probes do not establish iPhone, HTTP/2, 90% utilization, 50 ms tasks
or sub-3 s warm flight. Compare worker issue/first/last/commit and GPU
timestamps against first navigation at 10/50/200 Mbit/s, 100 ms, 1×/4×.
