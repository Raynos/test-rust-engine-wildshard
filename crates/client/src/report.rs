//! What the drawing worker writes down, and how the page turns it into results.
//!
//! The worker writes numbers into shared memory and never stops to build a report. The
//! page reads them whenever it likes. `web/README.md` documents the JSON: keep it stable.

use std::fmt::Write;

/// One row a frame.
pub mod frame {
    /// The time the browser gave to `requestAnimationFrame`.
    pub const RAF: usize = 0;
    /// When our code started.
    pub const START: usize = 1;
    pub const CPU: usize = 2;
    /// Milliseconds on the graphics card; -1 until it is known.
    pub const GPU: usize = 3;
    pub const GPU_WARM: usize = 4;
    pub const TRIANGLES: usize = 5;
    pub const FLAGS: usize = 6;
    /// Rust memory allocations made during the frame.
    pub const ALLOCS: usize = 7;
    /// Milliseconds in each part. They overlap, so they don't add up to `GPU`.
    pub const CULL: usize = 8;
    pub const MAIN: usize = 9;
    pub const BLOOM: usize = 10;
    pub const TONE: usize = 11;
    /// Which picture this was, counting the ones sent; 0 if none was. Test mode paints it.
    pub const NUMBER: usize = 12;
    /// When the picture was handed to the graphics card; 0 if none was.
    pub const SUBMIT: usize = 13;
    /// When we heard that the card had finished it; 0 until then.
    pub const DONE: usize = 14;
    /// Pictures the card hadn't finished when this frame began.
    pub const IN_FLIGHT: usize = 15;
    /// Milliseconds of `CPU` in each of [`PARTS`]. Together they are nearly all of it.
    pub const PART: usize = 16;
    pub const COLUMNS: usize = PART + PARTS.len();
    /// What a frame does on the drawing worker, in order. Only `others`, whom one hears of, comes before `stream`.
    pub const PARTS: [&str; 9] = [
        "move", "stream", "pages", "tables", "list", "things", "draw", "rest", "others",
    ];
    /// The last two minutes at 120 frames a second, 3.3 MB. No report looks back further, and the benchmark takes one.
    pub const ROWS: usize = 1 << 14;
    /// For test tools, which ask with `bench`: the last 18 minutes at 120 frames a second, 26 MB.
    pub const ROWS_OF_TESTS: usize = 1 << 17;
}

/// Times the parts of a frame on the drawing worker, always. Looking at the clock costs well under a microsecond.
#[derive(Default)]
pub struct Parts {
    last: f64,
    pub ms: [f64; frame::PARTS.len()],
}

/// Places in [`frame::PARTS`].
pub mod part {
    pub const MOVE: usize = 0;
    pub const STREAM: usize = 1;
    pub const PAGES: usize = 2;
    pub const TABLES: usize = 3;
    pub const LIST: usize = 4;
    pub const THINGS: usize = 5;
    pub const DRAW: usize = 6;
    pub const REST: usize = 7;
    pub const OTHERS: usize = 8;
}

/// The steps of one pass, for `Now::Pass`. 0 is between two. `web/loading.js` has their names, in this order.
pub mod pass {
    pub const SHADERS: f64 = 1.0;
    pub const MOVE: f64 = 2.0;
    pub const OTHERS: f64 = 3.0;
    pub const WORLD: f64 = 4.0;
    pub const DRAW: f64 = 5.0;
    pub const REST: f64 = 6.0;
}

/// What is done for everybody else in a picture, in order.
pub mod heard {
    /// `shapes`: handing one on to the page's own inhabitants.
    pub const STEPS: [&str; 6] = ["opens", "tells", "news", "says", "places", "shapes"];
    pub const OPENS: usize = 0;
    pub const TELLS: usize = 1;
    pub const NEWS: usize = 2;
    pub const SAYS: usize = 3;
    pub const PLACES: usize = 4;
    pub const SHAPES: usize = 5;
}

impl Parts {
    pub fn begin(&mut self, now: f64) {
        *self = Parts {
            last: now,
            ..Default::default()
        };
    }
    /// All since the last call was this part.
    pub fn was(&mut self, part: usize, now: f64) {
        self.ms[part] += now - self.last;
        self.last = now;
    }
}

pub mod flag {
    pub const STARTED: u32 = 1;
    pub const FINISHED: u32 = 2;
    pub const WARMED: u32 = 4;
    pub const READY: u32 = 8;
    /// Nothing was drawn because the graphics card was too far behind.
    pub const SKIPPED: u32 = 16;
    /// The world's last picture was moved, with everybody drawn anew: `Params::between`.
    pub const MOVED: u32 = 64;
}

/// One row for each finished compile.
pub mod job {
    pub const ASKED: usize = 0;
    pub const STARTED: usize = 1;
    pub const FINISHED: usize = 2;
    pub const READY: usize = 3;
    pub const START_COST: usize = 4;
    pub const FINISH_COST: usize = 5;
    pub const START_FRAME: usize = 6;
    pub const WARM_FRAME: usize = 7;
    pub const OK: usize = 8;
    /// Which of the world's groups it was, counted through all kinds of zone, or -1.
    pub const WHICH: usize = 9;
    pub const COLUMNS: usize = 10;
    pub const ROWS: usize = 1 << 14;
}

/// Numbers in a seat: cell x and z; x, y, z in metres; yaw, pitch; and how much the streamer
/// still had to load or change.
pub const SEAT: usize = 8;

/// Single numbers, rewritten as they change.
#[derive(Clone, Copy, PartialEq, Eq)]
#[repr(usize)]
pub enum Now {
    /// Rows written so far, ever.
    Frames,
    Jobs,
    /// 0 loading, 1 running, 2 done, 3 failed, 4 restarting after a lost device.
    State,
    /// The measured part: first frame, and one past the last (0 while it runs).
    From,
    To,
    FromJob,
    ToJob,
    Width,
    Height,
    WasmBytes,
    PoolBytes,
    TargetBytes,
    Queued,
    Compiling,
    Warming,
    Ready,
    Started,
    Failed,
    Stale,
    Evicted,
    Late,
    Refused,
    BakedLists,
    DeviceLosses,
    GpuErrors,
    SceneTriangles,
    Lists,
    CellX,
    CellZ,
    X,
    Y,
    Z,
    Speed,
    HeightAbove,
    HasTimestamps,
    Autopilot,
    /// `Seat`s: where the camera was in the first and just after the last measured frame.
    FromSeat,
    ToSeat = Now::FromSeat as usize + SEAT,
    AfterSeats = Now::ToSeat as usize + SEAT - 1,
    /// Clusters and copies left out because a list on the graphics card was full.
    ListsFull,
    /// The body seen on foot: `hero::HAVE`.
    Hero,
    /// In the last frame the graphics card answered for: clusters looked at, clusters and
    /// copies in view, and how much was left out.
    LookedAt,
    /// Copies looked at, in the same frame.
    CopiesLookedAt,
    /// Clusters of ground and buildings, and copies and plants, that something hides.
    Hidden,
    HiddenCopies,
    /// Clusters that `cull` found hidden after that, and their triangles.
    HiddenInCull,
    HiddenTriangles,
    /// Clusters large enough on the screen to hide others.
    Hiders,
    /// In how many passes the last world was drawn: `Renderer::drew_in`.
    Passes,
    /// How far everything keeps its detail, of the distance it should.
    Quality,
    /// `World::shrunk`, by which the land's distances are shorter still than `Quality` says.
    Shrunk,
    /// `World::live_reach`.
    LiveReach,
    /// How full each of the streamer's own limits is, in the order of `STREAM_LIMITS`.
    LimitPages,
    LimitTiles,
    LimitNodes,
    LimitEntries,
    LimitFiner,
    LimitTextures,
    LimitView,
    Seen,
    Copies,
    LeftOut,
    /// `GpuSample::lost_leaves`.
    LeftOutLeaves,
    /// Frames in which far zones went short because a list was full, and from how far off.
    Crowded,
    CrowdedFrom,
    LateAfter,
    /// Pages in view that a zone's own shader draws and whose near page isn't there; how many changed
    /// their look in view because one came or went; and pieces that waited for theirs alone.
    NearLacks,
    NearFlips,
    NearLate,
    LatePx,
    /// Groups in view that would be drawn and aren't there, and the most pixels one is off by.
    #[cfg(feature = "count")]
    Missing,
    #[cfg(feature = "count")]
    MissingPx,
    /// How far copies of models keep their detail, of the distance they should: now, and at
    /// its lowest.
    CopyDetail,
    CopiesTo,
    CopyPortions,
    /// `GpuSample::made_of`.
    TrianglesPlants,
    TrianglesCopies,
    TrianglesBeside,
    /// `GpuSample::large`, when the list is full.
    LargeTrees,
    LargeThings,
    /// So many triangles the card's list is meant to hold: `PoolSizes::aims`.
    ListTriangles,
    /// All that the last counted picture drew.
    TrianglesDrawn,
    /// `GpuSample::painted`.
    TrianglesPainted,
    /// `Brain::wants_tris`.
    TrianglesWanted,
    CopyDetailLowest,
    /// The picture's width and height as a part of the screen's, and its lowest.
    Picture,
    PictureLowest,
    TrianglesMost,
    /// The most that one picture has drawn so far.
    TrianglesDrawnMost,
    /// The streamer's own account of itself, `stream::Stats` by name.
    Margin,
    ViewTris,
    ViewTrisMost,
    PagesNeeded,
    PagesSpare,
    StreamQueued,
    InFlight,
    UnderWayMost,
    StreamNodes,
    StreamEntries,
    Easing,
    CutLeft,
    WantLeft,
    /// Bytes sent to the graphics card so far, and in how many calls.
    Written,
    Writes,
    /// The longest the card kept us waiting, in milliseconds.
    LongestWait,
    /// When one could fly, on the drawing worker's clock in milliseconds. 0 before that.
    FliesAt,
    /// Whether the picture is good enough to fly where the camera was last put.
    CanFly,
    /// Frames the browser gave the drawing worker, and how often it was asked for one in vain,
    /// see `page::watch_frames`. Then what the card has finished while no frame came.
    Beat,
    Asleep,
    Signs,
    /// Where the drawing worker is in its pass, see `pass`. Written before each step, so it also says where one hangs.
    Pass,
    /// Questions the drawing worker has heard, frames or not: `web/worker.js` counts them.
    Heard,
    /// Pixels that missing things are off by, near by and anywhere in view.
    NearPx,
    SeenPx,
    /// The page is being left, and the card has given everything back.
    Gone,
    StreamRows,
    StreamAspect,
    /// Blocks of 64 plants looked at, and how many found no room.
    PlantBlocks,
    PlantBlocksLost,
    /// Blocks of the maps of plants round the camera that had no room so far, once for each picture without them.
    PlantMapsShort,
    /// Tiles of numbers that found no room so far.
    NumbersLost,
    /// Things in view that nothing stands for and that aren't drawn, on lean computers, and of these: those nobody asked for, those under
    /// way, those that are here and wait, and those the card's list had no room for. `stream::Left`. -1: nobody counts them.
    Absent,
    MissingUnasked,
    MissingComing,
    MissingHeld,
    MissingNoRoom,
    /// The three kinds of thing that most are missing of: the kind of zone x 2^40, its model x 2^24 and how many. 0: none.
    MissingMost,
    MissingSecond,
    MissingThird,
    /// Zones that show models, and those that should but found no room for them.
    ModelRooms,
    ModelRoomsShort,
    /// Since the start: zones that lost theirs to a nearer one, and zones that got one late.
    ModelRoomsSentAway,
    ModelRoomsSentAwaySeen,
    ModelRoomsGiven,
    ModelRoomsGrown,
    ModelRoomsBytes,
    ModelRoomsLate,
    ModelPartsAsked,
    ModelPartsAskedMost,
    ModelParts,
    ModelMovers,
    /// Kinds of zone with a seat, on each rung of `stream::seats`.
    SeatsFile,
    SeatsTables,
    SeatsPlants,
    SeatsModels,
    SeatsShaders,
    /// Seats filled so far, on all rungs.
    SeatsFilled,
    /// Rows of lists of zones and kinds that a frame goes through.
    RowsVisited,
    /// Milliseconds that each loader has worked on answers: see `world::LOADERS`.
    LoaderMs,
    LoaderMs2,
    LoaderMs3,
    LoaderMs4,
    /// Pages in graphics memory.
    Pages,
    PagesCopied,
    PagesLate,
    PagesWaiting,
    /// Texture tiles there, of 16 KiB each.
    Tiles,
    /// The world's shader group that compiles now, or -1: see `job::WHICH`.
    Making,
    /// Frames drawn with less detail than asked for.
    Loosened,
    /// Frames sent to the screen since the page opened.
    Sent,
    /// When the drawing worker's clock read 0, in milliseconds since 1970.
    ClockStart,
    Playing,
    PlayTime,
    Lap,
    /// How the camera moves: 0 noclip, 1 along solid things, 2 on foot.
    Way,
    /// The solid shapes where it is: 0 loading, 1 the zone has none, 2 here.
    SolidHere,
    /// Pages of them, those that weren't there when something passed, and wanted without room.
    SolidPages,
    SolidMissed,
    SolidShort,
    /// On foot: steps held for want of ground, falls out of the world, and whether it stands.
    WalkHeld,
    WalkRescued,
    /// How high the card found the water around the hero, in metres of the cell, or less than -1e5.
    WaterHere,
    /// Metres from the player's eyes to where the picture is drawn from, behind them.
    EyeX,
    EyeY,
    EyeZ,
    /// 1: on top of the water, 2: under it.
    Swims,
    /// 1: the board; else `Mount::number`.
    Mount,
    /// What H would bring here: `Mount::number`. 0: this place has none. -1: nobody knows yet.
    Steed,
    /// Metres that the waves lift the hero as drawn, or what the hero rides.
    Lifted,
    Stands,
    /// On the hoverboard.
    Rides,
    /// B was pressed, and the hero isn't here yet: the board comes with them.
    BoardWaits,
    /// H was pressed, and the horse isn't here yet: 1. It can't be had: 2. There was no room to get off, just now: 3.
    /// The zone has none for where they are, just now: 4.
    HorseWaits,
    /// Whatever lives in the zone and is in the picture, and its triangles.
    Bodies,
    BodyTriangles,
    /// On the horse. Then `Rides` is 1, too.
    Horse,
    /// The player waits for solid shapes: 1 while noclip doesn't go off yet, or they are held. 2 if the server has
    /// asked for a pause meanwhile.
    SolidWaits,
    /// Somebody wanted to walk where nothing is solid, a moment ago.
    WalkRefused,
    /// Somebody has come to the end of the world in this visit and wanted to go on.
    AtEnd,
    /// The air carries somebody through rock.
    Dark,
    /// Milliseconds that solid shapes took in the last frame, and the most ever.
    SolidMs,
    SolidMsMost,
    /// The kinds of zone the camera is in and looks at, counted from 1, or 0 where there is
    /// none, and the cell it looks at.
    ZoneHere,
    ZoneAhead,
    AheadX,
    AheadZ,
    /// Where the eye is, written with every frame: metres from the middle of the world, height, and which way it
    /// looks, as in a pose. East and south each stand in one number, so that nobody reads half of a step
    /// from one zone into the next.
    WorldX,
    WorldY,
    WorldZ,
    Heading,
    /// The kind of zone there, counted from 1, or 0.
    KindHere,
    /// Seconds on the clock that moves everything in the world.
    Clock,
    /// Others in sight, who have the page open too.
    Others,
    /// How many who are played by the computer are known, metres to the nearest of them in the picture's middle
    /// half or -1, and the most milliseconds that hearing of everybody else ever took. Then the most that each of
    /// `heard::STEPS` ever took.
    Bots,
    BotAhead,
    /// As which figures those of them within 60 m are drawn: a bit for each `Who::number`, and the last for all from 31 on.
    BotFigures,
    OthersMsMost,
    OthersStep,
    OthersStep2,
    OthersStep3,
    OthersStep4,
    OthersStep5,
    OthersStep6,
    /// Metres that crates and barrels are from home, all together.
    Pushed,
    /// How far down the eye looks, as in a pose. New ones stand at the end: error reports name the others by number.
    Pitch,
    Count,
}

pub const STREAM_LIMITS: [&str; 7] = [
    "pages", "tiles", "nodes", "entries", "finer", "textures", "view",
];
/// White is well, amber is slow, red is what one feels: the same limits as the line under the small map on a phone.
const WELL: &str = "#fff";
const SLOW: &str = "#ffd27a";
const BAD: &str = "#ff7a6b";

/// `pace`: pictures a second, and the longest wait for one in milliseconds.
pub fn pace_colour(pace: Option<(f64, f64)>) -> &'static str {
    match pace {
        Some((fps, longest)) if fps < 30.0 || longest > 100.0 => BAD,
        Some((fps, _)) if fps < 50.0 => SLOW,
        _ => WELL,
    }
}

/// `ms`: to the server and back.
pub fn line_colour(ms: Option<i32>) -> &'static str {
    match ms {
        Some(251..) => SLOW,
        _ => WELL,
    }
}

pub const STATES: [&str; 5] = ["loading", "running", "done", "error", "restarting"];

/// `p` from 0 to 1. Sorts `values`.
fn percentile(values: &[f64], p: f64) -> f64 {
    match values.len() {
        0 => f64::NAN,
        n => values[((p * n as f64) as usize).min(n - 1)],
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Spread {
    pub n: usize,
    pub mean: f64,
    pub p50: f64,
    pub p95: f64,
    pub p99: f64,
    pub max: f64,
}

pub fn spread(values: impl Iterator<Item = f64>) -> Spread {
    let mut v: Vec<f64> = values.filter(|x| x.is_finite()).collect();
    v.sort_by(f64::total_cmp);
    Spread {
        n: v.len(),
        mean: v.iter().sum::<f64>() / v.len() as f64,
        p50: percentile(&v, 0.5),
        p95: percentile(&v, 0.95),
        p99: percentile(&v, 0.99),
        max: percentile(&v, 1.0),
    }
}

/// Writes JSON text. Numbers that aren't finite become `null`.
#[derive(Default)]
pub struct Json {
    pub text: String,
}

impl Json {
    fn comma(&mut self) {
        if !matches!(self.text.as_bytes().last(), None | Some(b'{' | b'[' | b':')) {
            self.text.push(',');
        }
    }
    pub fn key(&mut self, name: &str) -> &mut Self {
        self.string(name);
        self.text.push(':');
        self
    }
    pub fn open(&mut self, c: char) -> &mut Self {
        self.comma();
        self.text.push(c);
        self
    }
    pub fn close(&mut self, c: char) -> &mut Self {
        self.text.push(c);
        self
    }
    pub fn number(&mut self, v: f64) -> &mut Self {
        self.comma();
        if !v.is_finite() {
            self.text.push_str("null");
        } else if v.fract() == 0.0 && v.abs() < 1e15 {
            write!(self.text, "{}", v as i64).unwrap();
        } else {
            write!(self.text, "{v:.4}").unwrap();
        }
        self
    }
    pub fn bool(&mut self, v: bool) -> &mut Self {
        self.comma();
        self.text.push_str(if v { "true" } else { "false" });
        self
    }
    pub fn string(&mut self, v: &str) -> &mut Self {
        self.comma();
        self.text.push('"');
        for c in v.chars() {
            match c {
                '"' => self.text.push_str("\\\""),
                '\\' => self.text.push_str("\\\\"),
                '\n' => self.text.push_str("\\n"),
                c if (c as u32) < 32 => write!(self.text, "\\u{:04x}", c as u32).unwrap(),
                c => self.text.push(c),
            }
        }
        self.text.push('"');
        self
    }
    fn numbers(&mut self, name: &str, values: impl Iterator<Item = f64>) -> &mut Self {
        self.key(name).open('[');
        for v in values {
            self.number(v);
        }
        self.close(']')
    }
    fn spread(&mut self, name: &str, s: Spread) -> &mut Self {
        self.key(name).open('{');
        self.key("n").number(s.n as f64);
        for (k, v) in [
            ("mean", s.mean),
            ("p50", s.p50),
            ("p95", s.p95),
            ("p99", s.p99),
            ("max", s.max),
        ] {
            self.key(k).number(v);
        }
        self.close('}')
    }
}

pub type FrameRow = [f64; frame::COLUMNS];
pub type JobRow = [f64; job::COLUMNS];

/// Moves times from the worker's clock to one that started `ms` earlier. A 0 means that the
/// thing never happened, and stays.
pub fn shift<const N: usize>(rows: &mut [[f64; N]], columns: &[usize], ms: f64) {
    for row in rows {
        for &c in columns {
            row[c] += if row[c] == 0.0 { 0.0 } else { ms };
        }
    }
}

/// Frames that came more than one and a half refreshes after the last.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Gap {
    pub index: usize,
    pub ms: f64,
    pub missed: u32,
}

/// The screen's refresh time, from the usual gap between frames.
pub fn period(frames: &[FrameRow]) -> f64 {
    spread(
        frames
            .windows(2)
            .map(|w| w[1][frame::RAF] - w[0][frame::RAF]),
    )
    .p50
}

pub fn gaps(frames: &[FrameRow], period: f64) -> Vec<Gap> {
    let mut out = Vec::new();
    for (i, w) in frames.windows(2).enumerate() {
        let ms = w[1][frame::RAF] - w[0][frame::RAF];
        if ms > 1.5 * period {
            out.push(Gap {
                index: i + 1,
                ms,
                missed: (ms / period).round() as u32 - 1,
            });
        }
    }
    out
}

pub struct Facts<'a> {
    pub now: &'a [f64],
    /// Number of the first row in `frames`.
    pub first_frame: usize,
    pub frames: &'a [FrameRow],
    pub jobs: &'a [JobRow],
    /// Names and values the page adds: address options, browser, card, errors.
    pub texts: &'a [(&'a str, String)],
    /// What the page let in although a full world wouldn't.
    pub warnings: &'a [String],
    pub time_origin: f64,
    pub hidden: u32,
    /// Leaves out the long per-frame lists.
    pub brief: bool,
}

/// How a scenario went, in the shape `tools/flight/README.md` asks for.
pub struct Played<'a> {
    pub scenario: &'a str,
    pub finished: bool,
    pub seconds: f64,
    pub frames: f64,
    /// Shader groups that became ready after they were needed.
    pub late_shaders: f64,
    pub most_pipelines: f64,
    pub adapter: &'a str,
    pub errors: &'a [String],
}

pub fn played(p: &Played, now: &[f64], fov_degrees: f64) -> String {
    let now = |n: Now| now[n as usize];
    let mut j = Json::default();
    j.open('{');
    j.key("scenario").string(p.scenario);
    j.key("finished").bool(p.finished);
    j.key("seconds").number(p.seconds);
    j.key("frames").number(p.frames);
    j.key("picture").open('{');
    j.key("width").number(now(Now::Width));
    j.key("height").number(now(Now::Height));
    j.key("fovDegrees").number(fov_degrees);
    j.close('}');
    j.key("adapter").string(p.adapter);
    j.key("late").open('{');
    j.key("shaders").number(p.late_shaders);
    // Nothing streams in yet.
    j.key("pages").number(0.0).key("textures").number(0.0);
    j.close('}');
    j.key("detailLoosened").number(0.0);
    j.key("pools").open('[').open('{');
    j.key("name").string("pipelines");
    j.key("peak").number(p.most_pipelines);
    j.key("failAbove").number(192.0);
    j.close('}').close(']');
    j.key("streamed").open('{');
    j.key("pages").number(0.0).key("bytes").number(0.0);
    j.close('}');
    j.key("errors").open('[');
    for e in p.errors {
        j.string(e);
    }
    j.close(']').close('}');
    j.text
}

pub fn results(f: &Facts) -> String {
    let now = |n: Now| f.now[n as usize];
    let column = |c: usize| f.frames.iter().map(move |r| r[c]);
    let period = period(f.frames);
    let gaps = gaps(f.frames, period);
    let span = match (f.frames.first(), f.frames.last()) {
        (Some(a), Some(b)) => b[frame::RAF] - a[frame::RAF],
        _ => 0.0,
    };
    let has = |r: &FrameRow, bit: u32| r[frame::FLAGS] as u32 & bit != 0;

    let mut j = Json::default();
    j.open('{');
    j.key("schema").number(1.0);
    j.key("state")
        .string(STATES[(now(Now::State) as usize).min(4)]);
    for (k, v) in f.texts {
        j.key(k).string(v);
    }
    j.key("warnings").open('[');
    for w in f.warnings {
        j.string(w);
    }
    j.close(']');
    j.key("time_origin_ms").number(f.time_origin);
    j.key("times_hidden").number(f.hidden as f64);
    j.key("width").number(now(Now::Width));
    j.key("height").number(now(Now::Height));
    for (name, first) in [("view_from", Now::FromSeat), ("view_to", Now::ToSeat)] {
        let seat = &f.now[first as usize..][..SEAT];
        j.key(name).open('{');
        j.key("pose").open('[').number(0.0);
        for &n in &seat[..SEAT - 1] {
            j.number(n);
        }
        j.close(']');
        j.key("unsettled").number(seat[SEAT - 1]).close('}');
    }

    j.key("frames").open('{');
    j.key("first").number(f.first_frame as f64);
    j.key("count").number(f.frames.len() as f64);
    j.key("seconds").number(span / 1000.0);
    j.key("period_ms").number(period);
    j.key("fps")
        .number((f.frames.len().max(1) - 1) as f64 / span * 1000.0);
    j.key("late").number(gaps.len() as f64);
    j.key("missed")
        .number(gaps.iter().map(|g| g.missed as f64).sum());
    j.key("worst_missed_in_a_row")
        .number(gaps.iter().map(|g| g.missed).max().unwrap_or(0) as f64);
    j.key("skipped")
        .number(f.frames.iter().filter(|r| has(r, flag::SKIPPED)).count() as f64);
    j.key("most_allocations")
        .number(column(frame::ALLOCS).fold(0.0, f64::max));
    j.spread(
        "gap_ms",
        spread(
            f.frames
                .windows(2)
                .map(|w| w[1][frame::RAF] - w[0][frame::RAF]),
        ),
    );
    j.spread("cpu_ms", spread(column(frame::CPU)));
    // Only pictures: what is skipped takes no time and would hide what the others take.
    let drawn = || f.frames.iter().filter(|r| !has(r, flag::SKIPPED));
    j.key("drawn").number(drawn().count() as f64);
    j.key("moved").number(drawn().filter(|r| has(r, flag::MOVED)).count() as f64);
    j.key("cpu_parts_ms").open('{');
    for (i, name) in frame::PARTS.iter().enumerate() {
        j.spread(name, spread(drawn().map(|r| r[frame::PART + i])));
    }
    j.close('}');
    j.spread("gpu_ms", spread(column(frame::GPU).filter(|v| *v >= 0.0)));
    for (name, c) in [
        ("gpu_cull_ms", frame::CULL),
        ("gpu_main_ms", frame::MAIN),
        ("gpu_bloom_ms", frame::BLOOM),
        ("gpu_tone_ms", frame::TONE),
    ] {
        let known = f.frames.iter().filter(|r| r[frame::GPU] >= 0.0);
        j.spread(name, spread(known.map(|r| r[c])));
    }
    j.spread(
        "triangles",
        spread(column(frame::TRIANGLES).filter(|v| *v > 0.0)),
    );
    j.close('}');

    j.key("gaps").open('[');
    for g in &gaps {
        let (before, at) = (&f.frames[g.index - 1], &f.frames[g.index]);
        j.open('{');
        j.key("frame").number((f.first_frame + g.index) as f64);
        j.key("at_ms").number(at[frame::RAF]);
        j.key("gap_ms").number(g.ms);
        j.key("missed").number(g.missed as f64);
        j.key("start_gap_ms")
            .number(at[frame::START] - before[frame::START]);
        j.key("cpu_before_ms").number(before[frame::CPU]);
        let parts = &before[frame::PART..];
        let most = (0..parts.len()).fold(0, |a, b| if parts[b] > parts[a] { b } else { a });
        j.key("longest_part_before").string(frame::PARTS[most]);
        j.key("longest_part_before_ms").number(parts[most]);
        j.key("gpu_before_ms").number(before[frame::GPU]);
        j.key("flags_before").number(before[frame::FLAGS]);
        j.key("flags").number(at[frame::FLAGS]);
        j.close('}');
    }
    j.close(']');

    let good = || f.jobs.iter().filter(|r| r[job::OK] == 1.0);
    let between = |a: usize, b: usize| spread(good().map(move |r| r[b] - r[a]));
    j.key("compile").open('{');
    j.key("finished").number(good().count() as f64);
    let first = good().map(|r| r[job::READY]).fold(f64::INFINITY, f64::min);
    let last = good()
        .map(|r| r[job::READY])
        .fold(f64::NEG_INFINITY, f64::max);
    j.key("per_second")
        .number((good().count().max(1) - 1) as f64 / (last - first) * 1000.0);
    for (k, n) in [
        ("queued", Now::Queued),
        ("compiling", Now::Compiling),
        ("warming", Now::Warming),
        ("ready", Now::Ready),
        ("started_ever", Now::Started),
        ("failed_ever", Now::Failed),
        ("stale_ever", Now::Stale),
        ("evicted_ever", Now::Evicted),
        ("late_ever", Now::Late),
        ("refused_ever", Now::Refused),
    ] {
        j.key(k).number(now(n));
    }
    j.spread("wait_ms", between(job::ASKED, job::STARTED));
    j.spread("service_ms", between(job::STARTED, job::FINISHED));
    j.spread("warm_ms", between(job::FINISHED, job::READY));
    j.spread("start_cost_ms", spread(good().map(|r| r[job::START_COST])));
    j.spread(
        "finish_cost_ms",
        spread(good().map(|r| r[job::FINISH_COST])),
    );
    let warm = f
        .frames
        .iter()
        .filter(|r| has(r, flag::WARMED))
        .map(|r| r[frame::GPU_WARM]);
    j.spread("warm_gpu_ms", spread(warm.filter(|v| *v >= 0.0)));
    j.close('}');

    j.key("memory").open('{');
    for (k, n) in [
        ("wasm_bytes", Now::WasmBytes),
        ("pool_bytes", Now::PoolBytes),
        ("target_bytes", Now::TargetBytes),
        ("pipelines", Now::Ready),
    ] {
        j.key(k).number(now(n));
    }
    j.close('}');

    j.key("scene").open('{');
    j.key("triangles").number(now(Now::SceneTriangles));
    j.key("draw_lists").number(now(Now::Lists));
    j.key("baked_lists").number(now(Now::BakedLists));
    j.close('}');
    j.key("stream").open('{');
    for (k, n) in [
        ("pages", Now::Pages),
        ("copied", Now::PagesCopied),
        ("late", Now::PagesLate),
        ("waiting", Now::PagesWaiting),
        ("loosened_frames", Now::Loosened),
        ("lists_full", Now::ListsFull),
        ("clusters_looked_at", Now::LookedAt),
        ("clusters_seen", Now::Seen),
        ("copies_seen", Now::Copies),
        ("copies_looked_at", Now::CopiesLookedAt),
        ("clusters_hidden", Now::Hidden),
        ("copies_hidden", Now::HiddenCopies),
        ("clusters_hidden_in_cull", Now::HiddenInCull),
        ("triangles_hidden_in_cull", Now::HiddenTriangles),
        ("hiders", Now::Hiders),
        ("passes", Now::Passes),
        ("left_out", Now::LeftOut),
        ("left_out_leaves", Now::LeftOutLeaves),
        ("crowded", Now::Crowded),
        ("crowded_from", Now::CrowdedFrom),
        ("bodies", Now::Bodies),
        ("body_triangles", Now::BodyTriangles),
        ("late_after", Now::LateAfter),
        ("near_lacks", Now::NearLacks),
        ("near_flips", Now::NearFlips),
        ("near_late", Now::NearLate),
        ("late_px", Now::LatePx),
        #[cfg(feature = "count")]
        ("missing", Now::Missing),
        #[cfg(feature = "count")]
        ("missing_px", Now::MissingPx),
        ("detail", Now::Quality),
        ("shrunk", Now::Shrunk),
        ("live_reach", Now::LiveReach),
        ("copy_detail", Now::CopyDetail),
        ("copies_to", Now::CopiesTo),
        ("copy_portions", Now::CopyPortions),
        ("triangles_plants", Now::TrianglesPlants),
        ("triangles_copies", Now::TrianglesCopies),
        ("triangles_beside", Now::TrianglesBeside),
        ("large_trees", Now::LargeTrees),
        ("large_things", Now::LargeThings),
        ("list_triangles", Now::ListTriangles),
        ("triangles_drawn", Now::TrianglesDrawn),
        ("triangles_painted", Now::TrianglesPainted),
        ("triangles_wanted", Now::TrianglesWanted),
        ("copy_detail_lowest", Now::CopyDetailLowest),
        ("triangles_most", Now::TrianglesMost),
        ("triangles_drawn_most", Now::TrianglesDrawnMost),
        ("picture", Now::Picture),
        ("picture_lowest", Now::PictureLowest),
        ("plant_blocks", Now::PlantBlocks),
        ("plant_blocks_lost", Now::PlantBlocksLost),
        ("plant_maps_short", Now::PlantMapsShort),
        ("numbers_lost", Now::NumbersLost),
        #[cfg(not(feature = "count"))]
        ("missing", Now::Absent),
        ("missing_unasked", Now::MissingUnasked),
        ("missing_coming", Now::MissingComing),
        ("missing_held", Now::MissingHeld),
        ("missing_no_room", Now::MissingNoRoom),
        ("missing_most", Now::MissingMost),
        ("missing_second", Now::MissingSecond),
        ("missing_third", Now::MissingThird),
        ("model_rooms", Now::ModelRooms),
        ("model_rooms_short", Now::ModelRoomsShort),
        ("model_rooms_sent_away_ever", Now::ModelRoomsSentAway),
        (
            "model_rooms_sent_away_seen_ever",
            Now::ModelRoomsSentAwaySeen,
        ),
        ("model_rooms_given_ever", Now::ModelRoomsGiven),
        ("model_rooms_grown_ever", Now::ModelRoomsGrown),
        ("model_rooms_bytes_ever", Now::ModelRoomsBytes),
        ("model_rooms_late_ever", Now::ModelRoomsLate),
        ("model_parts_asked", Now::ModelPartsAsked),
        ("model_parts_asked_most", Now::ModelPartsAskedMost),
        ("model_parts", Now::ModelParts),
        ("model_movers", Now::ModelMovers),
        ("seats_file", Now::SeatsFile),
        ("seats_tables", Now::SeatsTables),
        ("seats_plants", Now::SeatsPlants),
        ("seats_models", Now::SeatsModels),
        ("seats_shaders", Now::SeatsShaders),
        ("seats_filled_ever", Now::SeatsFilled),
        ("rows_visited", Now::RowsVisited),
    ] {
        j.key(k).number(now(n));
    }
    j.key("loader_ms_ever").open('[');
    for i in 0..4 {
        j.number(f.now[Now::LoaderMs as usize + i]);
    }
    j.close(']');
    j.key("full").open('{');
    for (i, k) in STREAM_LIMITS.iter().enumerate() {
        j.key(k).number(f.now[Now::LimitPages as usize + i]);
    }
    j.close('}');
    j.key("brain").open('{');
    for (k, n) in [
        ("margin", Now::Margin),
        ("way", Now::Way),
        ("solid_pages", Now::SolidPages),
        ("solid_missed", Now::SolidMissed),
        ("solid_short", Now::SolidShort),
        ("solid_ms_most", Now::SolidMsMost),
        ("bots", Now::Bots),
        ("bot_ahead", Now::BotAhead),
        ("bot_figures", Now::BotFigures),
        ("others_ms_most", Now::OthersMsMost),
        ("view_tris", Now::ViewTris),
        ("view_tris_most", Now::ViewTrisMost),
        ("pages_needed", Now::PagesNeeded),
        ("pages_spare", Now::PagesSpare),
        ("queued", Now::StreamQueued),
        ("in_flight", Now::InFlight),
        ("under_way_most", Now::UnderWayMost),
        ("nodes", Now::StreamNodes),
        ("entries", Now::StreamEntries),
        ("easing", Now::Easing),
        ("cut_left", Now::CutLeft),
        ("want_left", Now::WantLeft),
        ("bytes_written", Now::Written),
        ("writes", Now::Writes),
        ("longest_wait_ms", Now::LongestWait),
        ("flies_at_ms", Now::FliesAt),
        ("near_px", Now::NearPx),
        ("seen_px", Now::SeenPx),
        ("rows", Now::StreamRows),
        ("aspect", Now::StreamAspect),
    ] {
        j.key(k).number(now(n));
    }
    j.key("others_steps_ms_most").open('{');
    for (i, k) in heard::STEPS.iter().enumerate() {
        j.key(k).number(f.now[Now::OthersStep as usize + i]);
    }
    j.close('}');
    j.close('}');
    j.close('}');
    j.key("device_losses").number(now(Now::DeviceLosses));
    j.key("gpu_errors").number(now(Now::GpuErrors));

    if !f.brief {
        j.key("series").open('{');
        for (name, c) in [
            ("raf_ms", frame::RAF),
            ("start_ms", frame::START),
            ("cpu_ms", frame::CPU),
            ("gpu_ms", frame::GPU),
            ("triangles", frame::TRIANGLES),
            ("flags", frame::FLAGS),
            ("number", frame::NUMBER),
            ("submit_ms", frame::SUBMIT),
            ("done_ms", frame::DONE),
            ("in_flight", frame::IN_FLIGHT),
        ] {
            j.numbers(name, column(c));
        }
        j.close('}');
        j.key("jobs").open('{');
        for (name, c) in [
            ("asked_ms", job::ASKED),
            ("started_ms", job::STARTED),
            ("finished_ms", job::FINISHED),
            ("ready_ms", job::READY),
            ("start_cost_ms", job::START_COST),
            ("finish_cost_ms", job::FINISH_COST),
            ("start_frame", job::START_FRAME),
            ("warm_frame", job::WARM_FRAME),
            ("ok", job::OK),
        ] {
            j.numbers(name, f.jobs.iter().map(|r| r[c]));
        }
        j.close('}');
    }
    j.close('}');
    j.text
}

/// What one can do on the mount with this number: "rises" and sinks, "jumps", or "goes" and no more. "" without one.
pub fn ride_word(told: u8) -> &'static str {
    match crate::steeds::Steed::told(told).map(|s| s.mount) {
        _ if told == 0 => "",
        Some(m) if m.flies.is_some() || m.water == touch::OnWater::Under => "rises",
        Some(m) if m.water == touch::OnWater::Floats => "goes",
        _ => "jumps",
    }
}

/// Which key does what just now, two and two beside each other. The menu's list in `web/menu.js` says more about each.
fn keys(now: &impl Fn(Now) -> f64) -> Vec<(&'static str, &'static str)> {
    const LOOK: (&str, &str) = ("Mouse", "look, after a click");
    const ENDS: [(&str, &str); 2] = [("M", "map"), ("Esc", "menu")];
    let mut keys = match now(Now::Way) as u32 {
        way @ (0 | 1) => vec![
            ("W A S D", "fly"),
            LOOK,
            ("Q  E", "down, up"),
            ("Wheel", "how fast"),
            ("Shift", "faster"),
            ("N", if way == 0 { "noclip off" } else { "noclip on" }),
            ("F", "walk"),
            ("H", "ride"),
            ("B", "hoverboard"),
            ("P", "camera flies alone"),
        ],
        _ if now(Now::Rides) == 1.0 => {
            let (on_mount, does) = (now(Now::Horse) == 1.0, ride_word(now(Now::Mount) as u8));
            let mut keys = vec![("W A S D", "ride"), LOOK];
            match does {
                "rises" => keys.extend([("Space", "up"), ("Q", "down")]),
                "goes" => {}
                _ => keys.push(("Space", "jump")),
            }
            if on_mount {
                keys.push(("Shift", "faster"));
            }
            keys.extend([(if on_mount { "H" } else { "B" }, "get off"), ("F", "fly"), ("V", "wave")]);
            keys
        }
        _ if now(Now::Swims) > 0.0 => vec![
            ("W A S D", "swim"),
            LOOK,
            ("Space", "up, out of it"),
            ("Q", "dive"),
            ("H", "ride"),
            ("F", "fly"),
        ],
        _ => vec![
            ("W A S D", "walk"),
            LOOK,
            ("Shift", "run"),
            ("Space", "jump, held: glide"),
            ("E", "talk"),
            ("V", "wave"),
            ("H", "ride"),
            ("B", "hoverboard"),
            ("F", "fly"),
        ],
    };
    keys.extend(ENDS);
    keys
}

/// How the player moves, and what each key does: for the numbers in the corner.
pub fn moves(now: impl Fn(Now) -> f64) -> String {
    let way = now(Now::Way) as u32;
    let how = match way {
        0 => "flying, noclip on",
        1 => "flying, noclip off",
        _ if now(Now::Rides) == 1.0 => "riding",
        _ if now(Now::Swims) > 0.0 => "swimming",
        _ => "walking",
    };
    let solid = match now(Now::SolidHere) as u32 {
        _ if now(Now::WalkRefused) == 1.0 => "no walking here: this zone has no solid shapes yet",
        _ if now(Now::SolidWaits) == 3.0 => "no ground here",
        _ if now(Now::SolidWaits) > 0.0 => "waits for solid shapes",
        0 if way != 0 => "solid shapes are loading",
        1 if way != 0 => "this zone has no solid shapes yet",
        _ => "",
    };
    let mut text = format!("moves   {how}");
    if !solid.is_empty() {
        text = format!("{text}\n        {solid}");
    }
    let (missed, held) = (now(Now::SolidMissed), now(Now::WalkHeld));
    if missed + held > 0.0 {
        text =
            format!("{text}\n        late: passed {missed:.0} solid pages, held {held:.0} steps");
    }
    for pair in keys(&now).chunks(2) {
        let line: String = pair.iter().map(|(key, does)| format!("{key:<8}{does:<21}")).collect();
        text = format!("{text}\n{}", line.trim_end());
    }
    text
}

#[cfg(test)]
mod tests {
    use super::*;

    fn frames(times: &[f64]) -> Vec<FrameRow> {
        let row = |&t: &f64| {
            let mut row = [0.0; frame::COLUMNS];
            (row[frame::RAF], row[frame::START]) = (t, t + 0.5);
            (row[frame::CPU], row[frame::GPU]) = (1.0, 2.0);
            (row[frame::TRIANGLES], row[frame::NUMBER]) = (9.0, 1.0);
            row
        };
        times.iter().map(row).collect()
    }

    #[test]
    fn the_corner_says_what_each_key_does_just_now() {
        let of = |is: &'static [(Now, f64)]| {
            moves(move |n| is.iter().find(|(m, _)| *m as u32 == n as u32).map_or(0.0, |(_, v)| *v))
        };
        let flying = of(&[]);
        assert!(flying.contains("noclip on\n") && flying.contains("N       noclip off"), "{flying}");
        let walking = of(&[(Now::Way, 2.0)]);
        assert!(walking.contains("E       talk") && walking.contains("held: glide"), "{walking}");
        let board = of(&[(Now::Way, 2.0), (Now::Rides, 1.0), (Now::Mount, 1.0)]);
        assert!(board.contains("B       get off") && board.contains("Space   jump"), "{board}");
        let horse = of(&[(Now::Way, 2.0), (Now::Rides, 1.0), (Now::Horse, 1.0)]);
        assert!(horse.contains("H       get off") && !horse.contains("B       "), "{horse}");
        let swims = of(&[(Now::Way, 2.0), (Now::Swims, 1.0)]);
        assert!(swims.contains("Q       dive"), "{swims}");
        // The panel in the corner is so wide, and has room for so many lines beside the twelve of the numbers.
        for text in [flying, walking, board, horse, swims] {
            assert!(text.lines().all(|l| l.chars().count() <= 58) && text.lines().count() <= 8, "{text}");
            assert!(text.contains("M       map") && text.contains("Esc     menu"), "{text}");
        }
    }

    #[test]
    fn the_numbers_turn_amber_and_red_where_it_is_felt() {
        let of = |fps, longest| pace_colour(Some((fps, longest)));
        assert_eq!([of(60.0, 17.0), of(50.0, 100.0), of(49.0, 30.0)], [WELL, WELL, SLOW]);
        assert_eq!([of(29.0, 40.0), of(60.0, 101.0)], [BAD, BAD]);
        assert_eq!([None, Some(250), Some(251)].map(line_colour), [WELL, WELL, SLOW]);
        assert_eq!(pace_colour(None), WELL);
    }

    #[test]
    fn a_gap_names_the_part_that_took_longest() {
        let mut parts = Parts::default();
        parts.begin(100.0);
        parts.was(part::MOVE, 101.0);
        parts.was(part::PAGES, 351.0);
        parts.was(part::DRAW, 353.0);
        parts.was(part::PAGES, 354.0);
        assert_eq!(parts.ms[part::PAGES], 251.0);
        assert_eq!(parts.ms.iter().sum::<f64>(), 254.0);
        let mut rows = frames(&[0.0, 8.0, 16.0, 24.0, 32.0, 290.0]);
        rows[4][frame::PART..].copy_from_slice(&parts.ms);
        // One that drew nothing doesn't count among the parts.
        rows[1][frame::FLAGS] = flag::SKIPPED as f64;
        rows[3][frame::FLAGS] = flag::MOVED as f64;
        let text = results(&Facts {
            now: &vec![0.0; Now::Count as usize],
            first_frame: 0,
            frames: &rows,
            jobs: &[],
            texts: &[],
            warnings: &[],
            time_origin: 0.0,
            hidden: 0,
            brief: true,
        });
        check_json(&text);
        let said = "\"longest_part_before\":\"pages\",\"longest_part_before_ms\":251";
        assert!(text.replace(' ', "").contains(said), "{text}");
        assert!(text.replace(' ', "").contains("\"drawn\":5,\"moved\":1,"), "{text}");
    }

    #[test]
    fn finds_late_frames() {
        let p = 1000.0 / 120.0;
        let mut t: Vec<f64> = (0..200).map(|i| i as f64 * p).collect();
        for x in &mut t[50..] {
            *x += p; // one missed
        }
        for x in &mut t[120..] {
            *x += 3.0 * p; // three missed in a row
        }
        for x in &mut t[150..] {
            *x += 0.3 * p; // wobble, not a miss
        }
        let f = frames(&t);
        assert!((period(&f) - p).abs() < 1e-9);
        let g = gaps(&f, period(&f));
        assert_eq!(
            g.iter().map(|g| (g.index, g.missed)).collect::<Vec<_>>(),
            [(50, 1), (120, 3)]
        );
    }

    #[test]
    fn percentiles_are_real_values() {
        let s = spread((1..=100).map(f64::from).chain([f64::NAN]));
        assert_eq!((s.n, s.p50, s.p99, s.max), (100, 51.0, 100.0, 100.0));
        assert_eq!(s.mean, 50.5);
        assert!(spread(std::iter::empty()).p50.is_nan());
    }

    #[test]
    fn results_are_valid_json() {
        let rows = frames(&[0.0, 8.0, 16.0, 40.0]);
        let jobs = [[1.0, 2.0, 900.0, 905.0, 0.2, 0.01, 1.0, 3.0, 1.0, 0.0]];
        let now = vec![0.0; Now::Count as usize];
        for (frames, jobs) in [(&rows[..], &jobs[..]), (&[], &[])] {
            let text = results(&Facts {
                now: &now,
                first_frame: 7,
                frames,
                jobs,
                texts: &[("error", "a \"quoted\"\nline\\".into())],
                warnings: &["one".into(), "two".into()],
                time_origin: 1.5,
                hidden: 0,
                brief: false,
            });
            check_json(&text);
        }
    }

    #[test]
    fn times_move_to_the_pages_clock() {
        let mut rows = frames(&[100.0]);
        rows[0][frame::SUBMIT] = 101.0;
        shift(&mut rows, &[frame::RAF, frame::SUBMIT, frame::DONE], 40.0);
        assert_eq!(rows[0][frame::RAF], 140.0);
        assert_eq!(rows[0][frame::SUBMIT], 141.0);
        assert_eq!(rows[0][frame::DONE], 0.0);
        assert_eq!(rows[0][frame::CPU], 1.0);
    }

    #[test]
    fn a_played_scenario_is_valid_json() {
        let now = vec![0.0; Now::Count as usize];
        let p = Played {
            scenario: "a \"b\"",
            finished: true,
            seconds: 1.5,
            frames: 9.0,
            late_shaders: 0.0,
            most_pipelines: 48.0,
            adapter: "x",
            errors: &["one".into(), "two".into()],
        };
        check_json(&played(&p, &now, 60.0));
    }

    /// Just enough of a JSON reader to catch a missing comma or bracket.
    fn check_json(s: &str) {
        fn value(s: &mut std::iter::Peekable<std::str::Chars>) {
            match s.next().unwrap() {
                '{' => list(s, '}', true),
                '[' => list(s, ']', false),
                '"' => string(s),
                c => {
                    assert!(c.is_ascii_digit() || "-ntf".contains(c), "{c}");
                    while s
                        .peek()
                        .is_some_and(|c| c.is_ascii_alphanumeric() || *c == '.')
                    {
                        s.next();
                    }
                }
            }
        }
        fn string(s: &mut std::iter::Peekable<std::str::Chars>) {
            loop {
                match s.next().unwrap() {
                    '"' => return,
                    '\\' => drop(s.next()),
                    c => assert!(c >= ' '),
                }
            }
        }
        fn list(s: &mut std::iter::Peekable<std::str::Chars>, end: char, keys: bool) {
            if s.peek() == Some(&end) {
                s.next();
                return;
            }
            loop {
                if keys {
                    assert_eq!(s.next(), Some('"'));
                    string(s);
                    assert_eq!(s.next(), Some(':'));
                }
                value(s);
                match s.next().unwrap() {
                    ',' => {}
                    c => return assert_eq!(c, end),
                }
            }
        }
        let mut chars = s.chars().peekable();
        value(&mut chars);
        assert_eq!(chars.next(), None);
    }
}
