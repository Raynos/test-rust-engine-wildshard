# The memory plan: from 5 GB to 1.5

> Written by: Claude, 27 December 2026. Jake: "Lets turn that stuff into a mega plan to get the memory usage RAM & VRAM under
> control". Part of [Engine 2.6](engine-2.6.md), objective 5. The measurements behind it are in [memory.md](memory.md).

On a Mac, main memory and graphics memory are the same chips, so there is one sum: everything Chrome holds for our page, at
3456 x 2234. The heaviest place found is Pine Hollow's wood, and that is where the sum is taken.

## The marks

| MB, in the wood                 |   Now | Mark 1 | Mark 2 | Mark 3 |
|---------------------------------|------:|-------:|-------:|-------:|
| Corners of triangles            | 2,000 |    650 |    300 |    100 |
| Our fixed buffers               | 1,325 |  1,230 |    950 |    450 |
| The page: programs and loaders  |   640 |    480 |    350 |    180 |
| The driver's blocks for shaders |   495 |    420 |    330 |    330 |
| Chrome's own                    |   260 |    260 |    260 |    260 |
| Pictures we draw into           |   214 |    210 |    200 |    100 |
| Finished pictures for the screen |  150 |    150 |    110 |     80 |
| **All**                         | 5,084 |  3,400 |  2,500 |  1,500 |

- **"Now" is reckoned** from weighings of releases 45 to 48 and what 48 and 50 took away. The first job is one fresh weighing of
  release 50. The marks are budgets, not measurements.
- **The corners are what is left** when everything known is taken off. They follow the triangles in view, so at the start they
  are far fewer, and the whole is about 4 GB there.
- **Mark 1 and mark 2 change no picture,** except that mark 2 needs a third fewer pages of shapes. If tighter shapes don't bring
  that, Sky Reach and Cratefall lose detail far away, and Jake sees pairs first.
- **Mark 3 can't be had for nothing.** About 0.7 GB is Chrome's, the driver's least and the screen's, so 0.8 GB are left for all of
  ours. That means coarser far land and a smaller picture inside. Pairs first, then Jake decides.
- Engine 2.6 is done at **mark 2 on computers** and **under 700 MB on the iPhone 13**. Mark 3 follows after it.

## Seven pieces of work

Each cut is its own commit, weighed old against new in turns. It may cost the card 0.3 million clocks at most.

### 1. The corners: 2,000 to 300

The chip keeps every corner of every triangle that is in view until the picture is done. A corner hands on 80 bytes today.

1. **Hand on two numbers instead of a whole corner.** Which triangle it is, and which copy. The pixel then reads its three corners
   itself. On an empty page, 3 million triangles took 761 MB with 80 bytes and 140 with two whole numbers. Nothing one sees
   changes. The risk is speed, as each pixel reads more. So: a trial on Pine Hollow's bark and leaves first, with a price.
2. **Fewer triangles.** What stands hidden behind trees isn't drawn at all: that work is under way for 120 FPS, and it counts here too.
3. **If the trial is too slow,** 48 bytes in place of 80, for shaders that need little: 425 MB in the same test.

### 2. Our fixed buffers: 1,325 to 950

| Buffer                   | Now |  To | How                                 |
|--------------------------|----:|----:|-------------------------------------|
| Pages of shapes, 49,152  | 805 | 525 | tighter shapes, then a third fewer  |
| Pictures, 13,312 tiles   | 218 | 218 | stays: the city needs about 12,700  |
| Triangle list            | 164 | 100 | the smaller one was never full      |
| Maps of grass and plants |  50 |  19 | only round the camera, as on phones |
| Parts, lists, tables     |  88 |  80 | the fullest place, plus a quarter   |

The triangle list and the plants' maps come first: together about 95 MB, and no picture should change. Before that, one weighing
says whether room nobody has written into counts on a Mac at all. On the iPhone it doesn't.

### 3. The page itself: 640 to 350

- **The four loaders hold about 300 MB** and never give any back, as such memory only grows. Once a visit is loaded, three of them
  can end, and their memory goes with them. They start again when somebody flies far.
- **The streamer's lists** fit the size of the device instead of the largest one. That is also the iPhone's first cut.
- **Then the 160 MB of JavaScript and Chrome's share,** which nobody has split yet.

### 4. The driver's blocks: 495 to 330

The driver sets blocks of 8.4 MB aside by the hungriest shader. An empty page has 39, we have 59. A tool names the shaders that
cost blocks, the worst are rewritten, and the release check refuses a shader that adds one.

### 5. The iPhone 13: under 700 MB

Release 50, on the phone: 731 to 753 MB at rest, 857 at most in three minutes of flight. iOS ends the page at 1,536.

| Cut                              | At rest | At most    | State             |
|----------------------------------|--------:|-----------:|-------------------|
| Streamer's lists by device       |     -30 |        -30 | begins now        |
| One thing after the other at Play |      0 | -30 to -50 | reckoned          |
| Less room for open groups        |      -8 |         -8 | count first       |

Reckoned, that is about 705 at rest and 775 to 820 in flight, so it isn't enough yet. The phone weighs the first cut alone, to
show whether what is saved there really leaves its number. The largest unknown after that is 170 to 200 MB of files,
messages and JavaScript: it gets split by name. Coarser land comes only after that, and only with pairs.
Safari's graphics process also creeps from 112 to 183 MB over eleven loads, and the cause is still to be found.

### 6. Nothing grows

- **Over time:** 30 minutes of flight on a computer and 10 on the phone, a reading each second. The second half may be at most
  30 MB above the first. Today it still rises in the first 18 minutes, and an iPhone's page once grew without end (1 of 166 visits).
- **With more zones:** ten kinds or a hundred, the same memory. A small part still grows with each new kind today.
- **With what is new:** people, the city and the water live inside these budgets. People get 25 MB on a computer and a tenth on a phone.
  The city gets no buffers of its own without something else going.

### 7. The lock

- One table in the code names every buffer with its budget, and a test is red when the sum is above the mark that was reached.
- Every release is weighed beside the one online, at the start and in the wood, and is refused if it is heavier. That runs since 47.
- The error report says what a page weighed, so that real visits are counted and not only this Mac.
- A small line in the engine's own overlay shows the sum by kind, live.

## The order

| Step | What                                                | With       |
|------|-----------------------------------------------------|------------|
| 1    | Weigh release 50 in full, start and wood            | now        |
| 2    | iPhone: the streamer's lists by device              | 51         |
| 3    | Trial of the two numbers: a price and pairs         | now        |
| 4    | Triangle list and plants' maps smaller              | 51 or 52   |
| 5    | Loaders that end when their work is done            | 52         |
| 6    | The two numbers in all shaders if it holds: mark 1  | after 52   |
| 7    | The driver's blocks, and the table with its test    | after 52   |
| 8    | Tighter shapes, a third fewer pages: mark 2         | smaller zones |
| 9    | Pairs for mark 3, and Jake's word                   | after 2.6  |

A step rides with a release only when its proof is there. No release waits for it.

## What isn't known

- Whether reading three corners in each pixel is fast enough. If not, mark 1 needs piece 1.3 and the hidden trees, and it is tight.
- Whether 39 blocks are the least the driver takes for a page as large as ours.
- What the city weighs from inside. It hasn't been weighed.
- What the Mac app weighs. It has no Chrome around it, so it should be lighter, but nobody has compared them.
