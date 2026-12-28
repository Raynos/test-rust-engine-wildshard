//! Air that carries whoever gets into it: streams along a line, lifts, and blasts that throw somebody in an arc.
//! And the ground that nobody gets away from, from which a fall is taken back.
//!
//! A zone brings them in `name.winds` beside its file, see [`Winds::read`]. A body asks once in each step whether
//! it is carried. While it is, it neither falls by itself nor holds on to the ground.

use crate::body::Body;
use crate::ladder::Face;
use crate::pool::{Here, Near};
use crate::walker::STEP;
use glam::Vec3;

/// Metres a second, each second.
const GRAVITY: f32 = 22.0;
/// How strong the air has to be to take hold: on foot on the ground and in the air, and the same on the board. And to
/// keep hold.
const CATCHES: [f32; 4] = [0.35, 0.3, 0.2, 0.15];
const HOLDS: f32 = 0.02;
/// Seconds in the air before a stream takes somebody on foot, so that a small hop stays one.
const HOPS: f32 = 0.3;
/// On the ground a stream takes whoever goes its way for so many seconds, in its first metres.
const LEANS: f32 = 0.2;
const MOUTH: f32 = 12.0;
/// In its last metres it takes nobody new, and of two it is the one that goes their way that does.
const ENDS: f32 = 15.0;
const AGREES: f32 = 0.5;
/// Without getting on for so long it goes up over what is in the way, at so many metres a second. Not where its way goes
/// down more steeply than this, as a sine: there up is back.
const SCRAPES: f32 = 0.2;
const CLIMBS: f32 = 6.0;
const FALLING: f32 = -0.5;
/// It holds on this far out, in parts of its radius, and there at least so strongly.
const REACHES: f32 = 2.2;
const LEAST: f32 = 0.35;
/// Per second: how soon one goes with the air, and is drawn to its middle, to the side and up. And metres a
/// second of that at most.
const FOLLOWS: f32 = 7.0;
const DRAWS: [f32; 2] = [1.8, 2.2];
const DRAWN: [f32; 2] = [15.0, 9.0];
/// Seconds ahead that somebody looks along a stream, and metres behind and before them that they may be on.
const AHEAD: f32 = 0.12;
const LOOKS: [f32; 2] = [3.0, 12.0];
/// Seconds of strokes that go this little its way, as a cosine, after which a river in the sea lets a swimmer go.
const STROKES: f32 = 0.6;
const ACROSS: f32 = 0.6;
/// Metres a second to the side that one steers with, in a stream and in a lift.
const STEERS: [f32; 2] = [6.0, 8.0];
/// From this part of its way on a stream slows down to what it lets go with.
const SLOWS: f32 = 0.78;
/// Seconds after it lets go in which nothing takes hold, and after it got nowhere.
const FREE: [f32; 2] = [1.2, 2.5];
/// Seconds after it let go in which the board brakes with hands off.
const LANDS: f32 = 4.0;
/// Seconds without getting on, after which it goes on through what holds it, for at least so many seconds and until it
/// is out: the air knows its way, and nobody is left hanging. And after which it lets go.
const PUSHES: f32 = 0.35;
const PASSES: f32 = 0.15;
const STALLS: f32 = 1.5;
/// Seconds on top of a lift with hands off, after which it puts somebody down beside it.
const HANGS: f32 = 1.0;
/// Metres round a blast's middle, to the side and up, in which it throws.
const BLAST: [f32; 2] = [1.5, 2.2];
/// Seconds on ground that nobody gets away from, after which a fall there is taken back.
const ASTRAY: f32 = 4.0;
/// Metres a second at which somebody comes down after a fall of 20 m. The best jump to lower ground stays under that,
/// and so does whoever glides or is put down by the wind.
const FALLS: f32 = 30.0;
/// What a stream doesn't let in goes out of it so fast, in metres a second.
const LEAVES: f32 = 2.0;

#[derive(Clone, Debug, PartialEq)]
struct Stream {
    radius: f32,
    /// Metres a second on its way, and where it lets go.
    speed: [f32; 2],
    /// Metres before its end in which it gets weaker.
    fades: f32,
    /// Where two take hold at once, the higher one does.
    rank: f32,
    /// It ends where it begins.
    round: bool,
    line: Vec<Vec3>,
    long: f32,
    min: Vec3,
    max: Vec3,
}

#[derive(Clone, Copy, Debug, PartialEq)]
struct Lift {
    /// Its middle at the bottom.
    foot: Vec3,
    top: f32,
    radius: f32,
    speed: f32,
    /// Where it puts somebody down who does nothing.
    lands: Option<Vec3>,
}

#[derive(Clone, Copy, Debug, PartialEq)]
struct Blast {
    from: Vec3,
    to: Vec3,
    high: f32,
    seconds: f32,
    /// A place that it goes round, seen from above.
    round: Option<Vec3>,
}

/// Metres of the lowest and the highest that anybody can be. The others hear of no place beyond: `net::state::HIGHEST`.
pub const SKY: [f32; 2] = [-295.0, 580.0];

/// The winds of one zone. All places are the zone's own.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Winds {
    streams: Vec<Stream>,
    lifts: Vec<Lift>,
    blasts: Vec<Blast>,
    /// A place and how far round it.
    lost: Vec<(Vec3, f32, f32)>,
    /// The same for ground that only hard jumps lead away from.
    hard: Vec<(Vec3, f32, f32)>,
    /// A fall ends at this height.
    deep: Option<f32>,
    /// The way that the wind goes in sails, along X and Z, 1 long.
    blows: Option<[f32; 2]>,
    /// Between these heights somebody can fly.
    air: Option<[f32; 2]>,
    /// The bottom of a shaft through rock, its top and how wide it is.
    dark: Vec<(Vec3, f32, f32)>,
    /// What can be climbed hand over hand. It isn't air, but it comes in the same file.
    faces: Vec<Face>,
    /// Doors that only move somebody. Whoever draws the hints asks for them; nobody is carried by one.
    pub doors: Vec<Door>,
    /// Which mounts are at home here.
    mounts: Vec<AtHome>,
}

/// A door that moves whoever uses it. It works one way.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Door {
    /// Where one stands to use it, on the floor, and from how many metres.
    pub at: Vec3,
    pub reach: f32,
    /// Where one stands afterwards, and the way one looks then: 0 is -z, and it grows to the left.
    pub to: Vec3,
    pub facing: f32,
    /// It leads out again.
    pub out: bool,
}

/// A mount of the zone's own, that comes when it is called.
#[derive(Clone, Debug, PartialEq)]
pub struct AtHome {
    pub name: String,
    /// Where it comes to somebody: on land, on top of water, under it, high in the air.
    pub comes: [bool; 4],
}

impl Winds {
    /// From the text that `wshard winds` writes: a first line `winds 1`, and then one thing in a line, a word, a name
    /// and numbers. What a word of a later version means is unknown here, so that line is left out.
    ///
    /// - `stream name radius speed end-speed fades rank round x y z x y z ...`
    /// - `lift name x y z top radius speed [x y z]`, the last three where it puts somebody down
    /// - `blast name x y z x y z high seconds [x y z]`, from, to, and what it goes round
    /// - `lost name x y z radius high`: ground without a way on
    /// - `hard name x y z radius high`: ground that is hard to get away from. Whoever falls there is put back, and
    ///   whoever gets there by a jump, by gliding or with the wind is not
    /// - `deep name y`: a fall ends here
    /// - `wind name x z`: the way that the wind goes in the sails of boats. Without it that is [`crate::BOAT`]'s
    /// - `air name low high`: between these heights ships fly. Without it those are [`crate::SHIP`]'s
    /// - `dark name x y z top radius`: rock that a wind carries people through. The picture goes dark there
    /// - `ladder name x y z x y z nx nz half`: its foot and its head, the way out of it, half its width
    /// - `wall name ...`, the same: a wall that can be climbed, along it too
    /// - `door name x y z reach x y z facing out`: where one stands to use it and from how far, where one stands
    ///   afterwards, the way one looks then (0 is -z, and it grows to the left), and 1 if it leads out again
    /// - `mount name land water under air`: a mount of the zone's own, 1 where it comes to somebody and 0 where not. The
    ///   first that fits is the one
    pub fn read(text: &str) -> Result<Winds, String> {
        let mut lines = text.lines();
        if lines.next().map(str::trim) != Some("winds 1") {
            return Err("this isn't a list of winds".into());
        }
        let mut all = Winds::default();
        for line in lines {
            let mut words = line.split_ascii_whitespace();
            let (Some(what), Some(name)) = (words.next(), words.next()) else {
                continue;
            };
            let odd = || format!("{what} {name}: its numbers are wrong");
            let n: Vec<f32> = words
                .map(|w| w.parse().ok().filter(|n: &f32| n.is_finite()))
                .collect::<Option<_>>()
                .ok_or_else(odd)?;
            let at = |i: usize| Vec3::from_slice(&n[i..i + 3]);
            match (what, n.len()) {
                ("stream", 12..) if n.len().is_multiple_of(3) && n[0] > 0.0 && n[1] > 0.0 => {
                    all.streams.push(Stream::new(&n).ok_or_else(odd)?);
                }
                ("lift", 6 | 9) if n[4] > 0.0 && n[5] > 0.0 && n[3] > n[1] => all.lifts.push(Lift {
                    foot: at(0),
                    top: n[3],
                    radius: n[4],
                    speed: n[5],
                    lands: (n.len() == 9).then(|| at(6)),
                }),
                ("blast", 8 | 11) if n[7] > 0.0 => all.blasts.push(Blast {
                    from: at(0),
                    to: at(3),
                    high: n[6],
                    seconds: n[7],
                    round: (n.len() == 11).then(|| at(8)),
                }),
                ("lost", 5) => all.lost.push((at(0), n[3], n[4])),
                ("hard", 5) => all.hard.push((at(0), n[3], n[4])),
                ("deep", 1) => all.deep = Some(n[0]),
                ("wind", 2) if n[0].hypot(n[1]) > 0.01 => {
                    let long = n[0].hypot(n[1]);
                    all.blows = Some([n[0] / long, n[1] / long]);
                }
                ("air", 2) if SKY[0] <= n[0] && n[0] < n[1] && n[1] <= SKY[1] => {
                    all.air = Some([n[0], n[1]]);
                }
                ("dark", 5) => all.dark.push((at(0), n[3], n[4])),
                ("ladder" | "wall", 9) => {
                    all.faces.push(Face::read(&n, what == "wall").ok_or_else(odd)?);
                }
                ("door", 9) if n[3] > 0.0 => all.doors.push(Door {
                    at: at(0),
                    reach: n[3],
                    to: at(4),
                    facing: n[7],
                    out: n[8] != 0.0,
                }),
                ("mount", 4) => all.mounts.push(AtHome {
                    name: name.to_string(),
                    comes: [n[0], n[1], n[2], n[3]].map(|n| n != 0.0),
                }),
                ("stream" | "lift" | "blast" | "lost" | "hard" | "deep" | "dark" | "mount", _)
                | ("ladder" | "wall" | "door" | "wind" | "air", _) => return Err(odd()),
                _ => {}
            }
        }
        Ok(all)
    }

    /// The winds of many zones with their names, from one text: a line `zone name` stands before each one's.
    pub fn read_all(text: &str) -> Result<Vec<(String, Winds)>, String> {
        if text.is_empty() {
            return Ok(Vec::new());
        }
        let Some(first) = text.strip_prefix("zone ") else {
            // Those of one zone alone.
            return Ok(vec![(String::new(), Winds::read(text)?)]);
        };
        let one = |one: &str| {
            let (name, rest) = one.split_once('\n').unwrap_or((one, ""));
            let winds = Winds::read(rest).map_err(|e| format!("{name}: {e}"))?;
            Ok((name.trim().to_string(), winds))
        };
        first.split("\nzone ").map(one).collect()
    }

    pub fn mounts(&self) -> &[AtHome] {
        &self.mounts
    }

    /// The way that the wind goes in sails, if the zone has its own.
    pub fn blows(&self) -> Option<[f32; 2]> {
        self.blows
    }
    /// Between which heights ships fly, if the zone says so.
    pub fn air(&self) -> Option<[f32; 2]> {
        self.air
    }

    /// So many streams, lifts and blasts.
    pub fn counts(&self) -> [usize; 3] {
        [self.streams.len(), self.lifts.len(), self.blasts.len()]
    }
}

/// Where somebody is on a stream.
struct On {
    /// The metres of the way that are behind them, and those that are left.
    gone: f32,
    left: f32,
    /// The nearest place of its line, how far that is, and which way it goes there.
    middle: Vec3,
    off: f32,
    way: Vec3,
}

impl Stream {
    fn new(n: &[f32]) -> Option<Stream> {
        let (radius, wide) = (n[0], Vec3::splat(n[0] * REACHES));
        let line: Vec<Vec3> = n[6..].as_chunks::<3>().0.iter().map(|p| Vec3::from_array(*p)).collect();
        let long = line.windows(2).map(|p| p[0].distance(p[1])).sum();
        let whole = line.windows(2).all(|p| p[0].distance(p[1]) > 0.01);
        whole.then(|| Stream {
            radius,
            speed: [n[1], n[2]],
            fades: n[3],
            rank: n[4],
            round: n[5] != 0.0,
            min: line.iter().copied().reduce(Vec3::min).unwrap_or_default() - wide,
            max: line.iter().copied().reduce(Vec3::max).unwrap_or_default() + wide,
            long,
            line,
        })
    }

    /// `from`: the metres that somebody has behind them already. Only the way near there counts for them, since it may
    /// come back past itself.
    fn on(&self, p: Vec3, from: Option<f32>) -> Option<On> {
        if p.cmplt(self.min).any() || p.cmpgt(self.max).any() {
            return None;
        }
        let (mut best, mut behind) = (None::<On>, 0.0);
        // A round goes on from its end to its beginning.
        let is_near = |low: f32, high: f32| {
            let near = |f: f32| low < f + LOOKS[1] && high > f - LOOKS[0];
            from.is_none_or(|f| near(f) || self.round && near(f - self.long))
        };
        for pair in self.line.windows(2) {
            let by = pair[1] - pair[0];
            let long = by.length();
            if !is_near(behind, behind + long) {
                behind += long;
                continue;
            }
            let t = ((p - pair[0]).dot(by) / (long * long)).clamp(0.0, 1.0);
            let middle = pair[0] + by * t;
            let off = middle.distance(p);
            if best.as_ref().is_none_or(|b| off < b.off) {
                let gone = behind + long * t;
                best = Some(On {
                    gone,
                    left: self.long - gone,
                    middle,
                    off,
                    way: by / long,
                });
            }
            behind += long;
        }
        best.filter(|b| b.off < self.radius * REACHES)
    }

    /// Which way it goes so many metres from its beginning.
    fn way_at(&self, gone: f32) -> Vec3 {
        let mut left = if self.round { gone.rem_euclid(self.long) } else { gone };
        let mut way = Vec3::ZERO;
        for pair in self.line.windows(2) {
            let by = pair[1] - pair[0];
            let long = by.length();
            way = by / long;
            left -= long;
            if left < 0.0 {
                break;
            }
        }
        way
    }

    /// How strong it is there, from 0 to 1. `carried`: it has hold of them already.
    fn strength(&self, on: &On, carried: bool) -> f32 {
        let across = 1.0 - (on.off / self.radius).powf(2.5);
        let across = if carried { across.max(LEAST) } else { across.max(0.0) };
        if self.round {
            return across;
        }
        // It takes hold softly at its mouth, and lets go over the last few metres.
        let mouth = if carried { 1.0 } else { (on.gone / 8.0 + 0.35).min(1.0) };
        let end = (on.left * 0.15 + 0.05).min(1.0);
        let fades = if self.fades > 0.0 { smooth(on.left / self.fades) } else { 1.0 };
        across * mouth * end * fades
    }
}

fn smooth(t: f32) -> f32 {
    let t = t.clamp(0.0, 1.0);
    t * t * (3.0 - 2.0 * t)
}
/// The part of a gap that closes in one step, at so much each second.
fn part(each: f32) -> f32 {
    1.0 - (-each * STEP).exp()
}

/// The winds of all zones that are open.
#[derive(Debug, Default)]
pub(crate) struct Air {
    zones: Vec<(u32, Winds)>,
}

impl Air {
    pub fn put(&mut self, zone: u32, winds: Winds) {
        self.zones.retain(|z| z.0 != zone);
        self.zones.push((zone, winds));
    }
    /// What can be climbed in a kind of zone.
    pub fn faces(&self, zone: u32) -> &[Face] {
        self.of(zone).map_or(&[], |w| &w.faces)
    }
    fn of(&self, zone: u32) -> Option<&Winds> {
        self.zones.iter().find(|z| z.0 == zone).map(|z| &z.1)
    }
    /// The zone that a place is in, seen from above.
    fn under(&self, near: &[Near], at: Vec3) -> Option<(&Winds, Vec3)> {
        let half = format::GROUND_CELL * 0.5;
        let near = near.iter().find(|n| {
            let by = (at - n.at).abs();
            by.x <= half && by.z <= half
        })?;
        Some((self.of(near.zone)?, at - near.at))
    }
    /// The way that is left of `goes` for a body that no stream lets in: along it, and out of it if it is in one.
    pub fn bars(&self, near: &[Near], body: &Body, at: Vec3, goes: Vec3) -> Vec3 {
        let points = [Vec3::ZERO, body.half, -body.half].map(|by| at + by);
        points.into_iter().fold(goes, |goes, at| {
            let Some((winds, at)) = self.under(near, at) else {
                return goes;
            };
            winds.streams.iter().fold(goes, |goes, s| {
                let wide = s.radius + body.radius;
                let more = Vec3::splat((wide - s.radius * REACHES).max(0.0));
                if at.cmplt(s.min - more).any() || at.cmpgt(s.max + more).any() {
                    return goes;
                }
                let by = |p: &[Vec3]| {
                    let long = p[1] - p[0];
                    let t = ((at - p[0]).dot(long) / long.length_squared()).clamp(0.0, 1.0);
                    at - (p[0] + long * t)
                };
                let nearest = s.line.windows(2).map(by);
                let nearest = nearest.min_by(|a, b| a.length_squared().total_cmp(&b.length_squared()));
                let Some(by) = nearest.filter(|b| b.length() < wide) else {
                    return goes;
                };
                let out = by.try_normalize().unwrap_or(Vec3::Y);
                let least = (wide - by.length()).min(LEAVES * STEP);
                goes + out * (least - goes.dot(out)).max(0.0)
            })
        })
    }
    /// The doors of the zone that a place is in, and where that zone's middle is.
    pub fn doors(&self, near: &[Near], at: Vec3) -> Option<(&[Door], Vec3)> {
        let (w, p) = self.under(near, at)?;
        Some((&w.doors, at - p))
    }
    /// Whether a ladder, a wall that can be climbed or the air leads on from there.
    pub fn leads_on(&self, near: &[Near], at: Vec3) -> bool {
        self.under(near, at).is_some_and(|(w, p)| {
            let line = |s: &Stream| {
                let wide = Vec3::splat(s.radius);
                let is_by = |q: &Vec3| q.distance(p) < s.radius + MOUTH;
                p.cmpge(s.min - wide).all() && p.cmple(s.max + wide).all() && s.line.iter().any(is_by)
            };
            let level = |q: Vec3| (p - q).with_y(0.0).length();
            w.faces.iter().any(|f| f.is_by(p))
                || w.streams.iter().any(line)
                || w.lifts.iter().any(|l| level(l.foot) < l.radius + 1.0 && p.y > l.foot.y - 2.0 && p.y < l.top)
                || w.blasts.iter().any(|b| level(b.from) < BLAST[0] + 1.0 && (p.y - b.from.y).abs() < BLAST[1])
        })
    }
    /// Whether nobody gets away from the ground there.
    pub fn is_lost(&self, near: &[Near], at: Vec3) -> bool {
        self.under(near, at).is_some_and(|(w, p)| w.lost.iter().any(|l| is_on(l, p)))
    }
    /// Which ground that is hard to get away from lies there, by the zone's kind and its number.
    fn hard_at(&self, near: &[Near], at: Vec3) -> Option<(*const Winds, usize)> {
        let (w, p) = self.under(near, at)?;
        Some((std::ptr::from_ref(w), w.hard.iter().position(|l| is_on(l, p))?))
    }
    /// Whether it lies in rock that a wind goes through.
    pub fn is_dark(&self, near: &[Near], at: Vec3) -> bool {
        self.under(near, at).is_some_and(|(w, p)| {
            w.dark.iter().any(|(foot, top, wide)| {
                p.y > foot.y && p.y < *top && (p - *foot).with_y(0.0).length() < *wide
            })
        })
    }
    /// The way that the wind goes in sails there, if that zone has its own.
    pub fn blows(&self, near: &[Near], at: Vec3) -> Option<[f32; 2]> {
        self.under(near, at)?.0.blows
    }
    /// Between which heights somebody flies there, if that zone says so.
    pub fn heights(&self, near: &[Near], at: Vec3) -> Option<[f32; 2]> {
        let (w, p) = self.under(near, at)?;
        Some(w.air?.map(|y| y + at.y - p.y))
    }
    /// Whether falls end at some depth in the zone there.
    pub fn has_deep(&self, near: &[Near], at: Vec3) -> bool {
        self.under(near, at).is_some_and(|(w, _)| w.deep.is_some())
    }
    /// Whether a fall ends there.
    pub fn is_deep(&self, near: &[Near], at: Vec3) -> bool {
        self.under(near, at).is_some_and(|(w, p)| w.deep.is_some_and(|d| p.y < d))
    }
}

/// Whether `at` is no further from the middle of some ground than its radius, and than its height up or down.
fn is_on((middle, wide, high): &(Vec3, f32, f32), at: Vec3) -> bool {
    let by = at - *middle;
    by.with_y(0.0).length() < *wide && by.y.abs() < *high
}

/// On its way through the air in an arc that began at `from`.
#[derive(Clone, Copy, Debug, PartialEq)]
struct Arc {
    from: Vec3,
    to: Vec3,
    high: f32,
    seconds: f32,
    round: Option<Vec3>,
    /// The part that is behind it.
    gone: f32,
}

impl Arc {
    fn at(&self, t: f32) -> Vec3 {
        let Some(round) = self.round else {
            return self.from.lerp(self.to, t) + Vec3::Y * (self.high * 4.0 * t * (1.0 - t));
        };
        // Out over the edge first, and then on: both at the same speed there, and across the line between them.
        const EDGE: f32 = 0.31;
        let leaves = t < EDGE;
        let u = if leaves { t / EDGE } else { (t - EDGE) / (1.0 - EDGE) };
        let v = 1.0 - u;
        let on = (self.to - round).with_y(0.0);
        let turn = if leaves { -EDGE * u } else { (1.0 - EDGE) * v };
        let turn = turn * u * v * 7.35 / on.length().max(0.1);
        let level = if leaves {
            self.from.lerp(round, 1.0 - v * v)
        } else {
            round.lerp(self.to, u * u * (2.0 - u))
        };
        let fall = self.from.y - self.to.y;
        let y = self.from.y - fall * smooth(t)
            + 3.0 * t * (1.0 - t) * ((1.0 - t) * self.high * 1.79 + t * 0.23 * fall);
        Vec3::new(level.x - on.z * turn, y, level.z + on.x * turn)
    }
}

#[derive(Clone, Copy, Debug, Default, PartialEq)]
enum By {
    #[default]
    Nothing,
    Stream(u16),
    Lift(u16),
    Arc(Arc),
}

/// How somebody goes: on foot, with or without ground, or on the board.
#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) enum Goes {
    Stands,
    Falls,
    Rides,
    Soars,
}

impl Goes {
    fn has_ground(self) -> bool {
        matches!(self, Goes::Stands | Goes::Rides)
    }
}

/// What the air does with one body. Places count from where the body's own do.
#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) struct Blown {
    by: By,
    /// The zone that the stream or lift is in, and its middle.
    zone: u32,
    at: Vec3,
    /// Seconds since it stood, of walking into a stream, in which nothing takes hold, without getting on, and with
    /// hands off on top of a lift.
    air: f32,
    leans: f32,
    free: f32,
    stalls: f32,
    hangs: f32,
    /// Seconds that a swimmer has swum out of a river.
    strokes: f32,
    /// Where it was last seen getting on, and the metres of a stream that were behind it then, and are now.
    was: Vec3,
    got: f32,
    gone: f32,
    /// Seconds for which it still goes through things, at least.
    passes: Option<f32>,
    /// Seconds on ground that nobody gets away from, and since the air let go.
    astray: f32,
    since: f32,
    /// Metres a second downwards when it was last in the air, until it has stood, and whether it came to ground that is
    /// hard to get away from by a fall.
    falls: f32,
    fell: bool,
    /// And whether nobody has touched the keys on the ground since then.
    put_down: bool,
}

impl Default for Blown {
    fn default() -> Self {
        Self {
            by: By::Nothing,
            zone: 0,
            at: Vec3::ZERO,
            air: 0.0,
            leans: 0.0,
            free: 0.0,
            stalls: 0.0,
            hangs: 0.0,
            strokes: 0.0,
            was: Vec3::ZERO,
            got: 0.0,
            gone: 0.0,
            passes: None,
            astray: 0.0,
            since: LANDS,
            falls: 0.0,
            fell: false,
            put_down: false,
        }
    }
}

impl Blown {
    pub fn is_carried(&self) -> bool {
        self.by != By::Nothing
    }

    /// It let go a moment ago.
    pub fn just_let_go(&self) -> bool {
        self.since < LANDS
    }

    /// Counts its places from another point, `by` away from the old one.
    pub fn shift(&mut self, by: Vec3) {
        self.at -= by;
        self.was -= by;
        if let By::Arc(a) = &mut self.by {
            a.from -= by;
            a.to -= by;
            a.round = a.round.map(|r| r - by);
        }
    }

    /// Whether it has stood long enough on ground that nobody gets away from, or that it fell to and that is hard to get
    /// away from. Ask in each step with ground. `home` is where it would be put back to.
    pub fn is_astray(
        &mut self,
        air: &Air,
        near: &[Near],
        feet: Vec3,
        home: Option<Vec3>,
    ) -> bool {
        let falls = std::mem::take(&mut self.falls);
        if self.fell || falls > FALLS {
            let hard = air.hard_at(near, feet);
            // Down from a rock of the same ground is no fall to it.
            let from = home.and_then(|h| air.hard_at(near, h));
            self.fell = hard.is_some() && home.is_some() && from != hard;
        }
        let astray = self.fell || air.is_lost(near, feet);
        self.astray = if astray { self.astray + STEP } else { 0.0 };
        self.astray > ASTRAY
    }
    /// Where it stands is no place to be put back to later.
    pub fn is_no_home(&self, air: &Air, near: &[Near], feet: Vec3) -> bool {
        self.fell || air.is_lost(near, feet)
    }

    /// Whether this step goes through whatever is solid. Ask while it is carried.
    pub fn is_through(&mut self, touch: Here, near: &[Near], body: &Body, middle: Vec3) -> bool {
        if self.stalls > PUSHES && self.passes.is_none() {
            self.passes = Some(PASSES);
        }
        let Some(left) = self.passes.map(|p| p - STEP) else {
            return false;
        };
        let out = left <= 0.0
            && touch.out_of(near, body, middle) == Vec3::ZERO
            && !touch.inside(near, middle);
        self.passes = (!out).then_some(left);
        !out
    }

    /// A swimmer strokes this way in a river: across it, a few of them lead out. One that goes round would hold them for ever.
    pub fn swims_off(&mut self, velocity: Vec3, stroke: Vec3) {
        let across = stroke != Vec3::ZERO
            && stroke.normalize().dot(velocity.normalize_or_zero()) < ACROSS;
        let holds = matches!(self.by, By::Stream(_)) && across;
        self.strokes = if holds { self.strokes + STEP } else { 0.0 };
        if self.strokes > STROKES {
            self.strokes = 0.0;
            self.let_go(FREE[0]);
        }
    }

    fn let_go(&mut self, free: f32) {
        (self.by, self.free, self.passes) = (By::Nothing, free, None);
        (self.stalls, self.hangs, self.since) = (0.0, 0.0, 0.0);
        self.put_down = true;
    }

    /// One step: turns `velocity` with the air at `feet`, and says whether that carries it now. `wish` is where it
    /// wants to go, level and no longer than 1.
    pub fn blow(
        &mut self,
        air: &Air,
        near: &[Near],
        feet: Vec3,
        velocity: &mut Vec3,
        wish: Vec3,
        goes: Goes,
    ) -> bool {
        self.air = if goes.has_ground() { 0.0 } else { self.air + STEP };
        if !goes.has_ground() {
            self.falls = -velocity.y;
        }
        self.free = (self.free - STEP).max(0.0);
        self.since = (self.since + STEP).min(LANDS);
        self.put_down &= !(goes.has_ground() && wish.length() > 0.25);
        if air.zones.is_empty() {
            return false;
        }
        if self.by == By::Nothing && self.free == 0.0 {
            self.take(air, near, feet, velocity, wish, goes);
        }
        if self.by == By::Nothing {
            return false;
        }
        self.stalls += STEP;
        let on = match self.by {
            By::Stream(_) => (self.gone - self.got).abs() > 1.0,
            _ => self.was.distance(feet) > 0.5,
        };
        if on {
            (self.was, self.got, self.stalls) = (feet, self.gone, 0.0);
        }
        let winds = near
            .iter()
            .find(|n| n.zone == self.zone && n.at.distance_squared(self.at) < 1.0)
            .and_then(|n| air.of(n.zone));
        match (self.by, winds) {
            (By::Arc(arc), _) => self.throw(arc, feet, velocity),
            (By::Stream(i), Some(w)) => self.stream(&w.streams[i as usize], feet, velocity, wish),
            (By::Lift(i), Some(w)) => self.lift(&w.lifts[i as usize], feet, velocity, wish),
            // It was left behind.
            _ => self.let_go(FREE[0]),
        }
        self.is_carried()
    }

    /// Whether something takes hold of it here.
    fn take(
        &mut self,
        air: &Air,
        near: &[Near],
        feet: Vec3,
        velocity: &mut Vec3,
        wish: Vec3,
        goes: Goes,
    ) {
        let (mut best, mut rank, mut leans) = (By::Nothing, f32::MIN, false);
        let heads = velocity.with_y(0.0).normalize_or_zero();
        for n in near {
            let Some(w) = air.of(n.zone) else { continue };
            let p = feet - n.at;
            for b in &w.blasts {
                let by = p - b.from;
                if by.with_y(0.0).length() < BLAST[0] && by.y.abs() < BLAST[1] {
                    let arc = Arc {
                        from: feet,
                        to: b.to + n.at,
                        high: b.high,
                        seconds: b.seconds,
                        round: b.round.map(|r| r + n.at),
                        gone: 0.0,
                    };
                    (self.by, self.was) = (By::Arc(arc), feet);
                    return;
                }
            }
            let least = CATCHES[goes as usize];
            for (i, l) in w.lifts.iter().enumerate() {
                let s = l.strength(p);
                // Off the top somebody falls past it, and not back up.
                let up = !goes.has_ground() && p.y > l.top - 1.0;
                // Nor does it take somebody whom the air has just put down in it, until they walk.
                let rests = self.put_down && (goes.has_ground() || self.just_let_go());
                if s > least && !up && !rests && s > rank {
                    (best, rank) = (By::Lift(i as u16), s);
                    (self.zone, self.at) = (n.zone, n.at);
                }
            }
            if goes == Goes::Falls && self.air < HOPS {
                continue;
            }
            for (i, s) in w.streams.iter().enumerate() {
                let Some(on) = s.on(p, None) else { continue };
                let strong = s.strength(&on, false);
                let score = strong + s.rank + AGREES * heads.dot(on.way);
                let begins = !goes.has_ground()
                    || on.gone < MOUTH && wish.dot(on.way) > 0.3;
                let ends = !s.round && on.left < ENDS;
                if strong > least && begins && !ends && score > rank {
                    (best, rank) = (By::Stream(i as u16), score);
                    (self.zone, self.at) = (n.zone, n.at);
                    (self.gone, self.got) = (on.gone, on.gone);
                    leans = goes.has_ground();
                }
            }
        }
        self.leans = if leans { self.leans + STEP } else { 0.0 };
        if leans && self.leans < LEANS {
            return;
        }
        if best != By::Nothing && goes.has_ground() {
            velocity.y = 8.0;
        }
        (self.by, self.was) = (best, feet);
        (self.stalls, self.hangs, self.leans) = (0.0, 0.0, 0.0);
    }

    fn stream(&mut self, s: &Stream, feet: Vec3, velocity: &mut Vec3, wish: Vec3) {
        let on = s.on(feet - self.at, Some(self.gone));
        let strong = on.as_ref().map_or(0.0, |on| s.strength(on, true));
        let Some(on) = on.filter(|on| (s.round || on.left > 0.05) && strong > HOLDS) else {
            return self.let_go(FREE[0]);
        };
        if self.stalls > STALLS {
            return self.let_go(FREE[1]);
        }
        let part_gone = on.gone / s.long;
        let slow = if s.round { 0.0 } else { ((part_gone - SLOWS) / (1.0 - SLOWS)).max(0.0) };
        let speed = s.speed[0] + (s.speed[1] - s.speed[0]) * slow;
        let to = on.middle + self.at - feet;
        self.gone = on.gone;
        // It turns a little before the way does, or it would be carried out of a bend.
        let ahead = s.way_at(on.gone + speed * AHEAD);
        let beside = wish - ahead * wish.dot(ahead);
        let far = if on.off > s.radius { 2.0 } else { 1.0 };
        let want = ahead * speed
            + (to.with_y(0.0) * DRAWS[0]).clamp_length_max(DRAWN[0] * far)
            + Vec3::Y * (to.y * DRAWS[1]).clamp(-DRAWN[1] * far, DRAWN[1] * far)
            + beside.with_y(0.0) * STEERS[0];
        let over = self.stalls > SCRAPES && ahead.y > FALLING;
        let want = if over { want.with_y(want.y.max(CLIMBS)) } else { want };
        *velocity += (want - *velocity) * part(FOLLOWS * strong);
        velocity.y -= GRAVITY * (1.0 - (strong * 2.5).min(1.0)) * STEP;
    }

    fn lift(&mut self, l: &Lift, feet: Vec3, velocity: &mut Vec3, wish: Vec3) {
        let p = feet - self.at;
        let strong = l.strength(p);
        if strong <= 0.0 || self.stalls > STALLS && p.y < l.top - 6.0 {
            return self.let_go(FREE[(strong > 0.0) as usize]);
        }
        let (still, below) = (wish.length() < 0.25, l.top - p.y);
        if below < 18.0 {
            // On top it holds somebody, a little lower with hands off.
            let rise = (below - if still { 2.6 } else { 0.4 }) * 2.4;
            velocity.y += (rise.clamp(-6.0, l.speed) - velocity.y) * part(7.0);
        } else {
            velocity.y = l.speed.min(velocity.y + 55.0 * strong.max(0.5) * STEP);
        }
        let want = if still {
            ((l.foot - p).with_y(0.0) * 1.2).clamp_length_max(6.0)
        } else {
            wish.with_y(0.0) * STEERS[1]
        };
        *velocity += (want - velocity.with_y(0.0)) * part(3.0);
        // With hands off, or on the way to where it lands.
        let there = l.lands.map_or(Vec3::ZERO, |to| (to - p).with_y(0.0).normalize_or_zero());
        let waits = still || wish.dot(there) > 0.7;
        self.hangs = if waits && below < 4.0 { self.hangs + STEP } else { 0.0 };
        if self.hangs > HANGS && l.lands.is_none() {
            // Down again.
            return self.let_go(FREE[1]);
        }
        if let Some(to) = l.lands.filter(|_| self.hangs > HANGS) {
            let to = to + self.at;
            let arc = Arc {
                from: feet,
                to,
                high: 2.5,
                seconds: (feet.distance(to) / 16.0).max(1.2),
                round: None,
                gone: 0.0,
            };
            self.by = By::Arc(arc);
        }
    }

    fn throw(&mut self, mut arc: Arc, feet: Vec3, velocity: &mut Vec3) {
        // Something was in its way.
        if self.stalls > STALLS {
            return self.let_go(FREE[1]);
        }
        if arc.gone >= 1.0 {
            *velocity = (*velocity * 0.45).with_y((velocity.y * 0.45).max(-6.0));
            return self.let_go(FREE[0]);
        }
        arc.gone = (arc.gone + STEP / arc.seconds).min(1.0);
        *velocity = ((arc.at(arc.gone) - feet) / STEP).clamp_length_max(80.0);
        self.by = By::Arc(arc);
    }
}

impl Lift {
    fn strength(&self, p: Vec3) -> f32 {
        let off = (p - self.foot).with_y(0.0).length() / self.radius;
        if off > 1.0 || p.y < self.foot.y - 2.0 || p.y > self.top + 6.0 {
            return 0.0;
        }
        let top = 1.0 - ((p.y - (self.top - 6.0)) / 12.0).max(0.0);
        (1.0 - off.powi(3)) * top.max(0.0)
    }
}
