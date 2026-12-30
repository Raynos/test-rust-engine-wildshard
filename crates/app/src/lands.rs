//! What the menu and the map know of the world: which kind of zone stands in which cell, and good places
//! to be in each. Each zone says that itself, and the page reads the same files of the world: `world.traits` has
//! the spots, the names and the music, `world.map` has what each zone looks like from above.

use std::collections::HashMap;
use std::f64::consts::{PI, TAU};
use std::sync::{PoisonError, RwLock};

use client::flight::Pose;
use client::traits::{Card, Told};

pub const CELL: f64 = format::GROUND_CELL as f64;
pub const HALF: f64 = CELL / 2.0;
/// A zone's square on the map is cut into so many each way.
const TOPS: usize = 32;
/// Metres over what stands there, in the air and on foot.
const OVER: f64 = 25.0;
const STEP_DOWN: f64 = 2.0;

/// Metres in the zone, then the way one looks there.
type Spot = [f64; 5];

/// What the zones of a world say of themselves.
#[derive(Default)]
struct Known {
    /// Where one begins. Empty as long as no world is there.
    home: String,
    zones: HashMap<String, Zone>,
    /// Seconds of the loop for the roads.
    roads: Option<f64>,
}
#[derive(Default)]
struct Zone {
    called: Option<String>,
    card: Card,
    facts: Option<Facts>,
}
impl Known {
    fn read(traits: &str, map: &str) -> Known {
        // The engine reads the same text, and a world whose text it can't read doesn't open.
        let told = Told::read(traits).unwrap_or_else(|e| {
            eprintln!("what the zones say of themselves: {e}");
            Told::default()
        });
        let zones = told.zones.into_iter().map(|(name, own)| {
            let called = (!own.called.is_empty()).then_some(own.called);
            (name, Zone { called, card: own.card, facts: None })
        });
        let mut known = Known { home: told.home.unwrap_or_default(), roads: told.roads, zones: zones.collect() };
        for (name, lines) in parts(map).filter(|p| p.1.starts_with("map 1\n")) {
            known.zones.entry(name.into()).or_default().facts = Some(Facts::read(lines));
        }
        known
    }
}
/// The parts of a text that has one for each zone.
fn parts(text: &str) -> impl Iterator<Item = (&str, &str)> {
    let start = text.strip_prefix("zone ").into_iter();
    let first = start.map(|t| t.split("\nzone ").next().unwrap_or_default());
    let all = first.chain(text.split("\nzone ").skip(1));
    all.filter_map(|p| p.split_once('\n'))
}

/// A world is opened once or twice in a program's life, so what it says may stay for good.
static KNOWN: RwLock<Option<&'static Known>> = RwLock::new(None);
/// Takes in `world.traits` and `world.map`, before anything asks for them.
pub fn learn(traits: &str, map: &str) {
    let known: &'static Known = Box::leak(Box::new(Known::read(traits, map)));
    *KNOWN.write().unwrap_or_else(PoisonError::into_inner) = Some(known);
}
fn known() -> &'static Known {
    #[cfg(test)]
    return tests::known();
    #[cfg(not(test))]
    {
        static NOTHING: std::sync::LazyLock<Known> = std::sync::LazyLock::new(Known::default);
        let now = *KNOWN.read().unwrap_or_else(PoisonError::into_inner);
        now.unwrap_or(&NOTHING)
    }
}
fn zone(kind: &str) -> Option<&'static Zone> {
    known().zones.get(kind)
}
/// The kind of zone where one begins. The world says it, and before one is there it is empty.
pub fn home() -> &'static str {
    &known().home
}
/// Seconds of a zone's loop of music, with the zone's name.
pub fn loop_in(kind: &str) -> Option<(&'static str, f64)> {
    let (name, zone) = known().zones.get_key_value(kind)?;
    Some((name, zone.card.music?))
}
#[cfg(test)]
pub fn with_music() -> Vec<&'static str> {
    let all = known().zones.iter().filter(|z| z.1.card.music.is_some());
    let mut all: Vec<&str> = all.map(|z| &z.0[..]).collect();
    all.sort_unstable();
    all
}
pub fn loop_of_roads() -> Option<f64> {
    known().roads
}
fn spot_of(kind: &str) -> Option<Spot> {
    zone(kind)?.card.view
}
/// For a zone that has none.
const ELSEWHERE: Spot = [0.0, 150.0, 265.0, 0.0, -0.38];

/// How wide in metres, and its lines.
pub type Road = (f64, Vec<Vec<[f64; 2]>>);

/// A zone from above.
#[derive(Default)]
pub struct Facts {
    pub colour: [u8; 3],
    /// How wide its roads are in the mean, in metres. As wide are the ways in from the roads between zones.
    pub wide: f64,
    pub roads: Vec<Road>,
    low: f64,
    step: f64,
    tops: String,
    stands: String,
}
impl Facts {
    fn read(lines: &str) -> Facts {
        let text = |name: &str| {
            let mut all = lines.lines().filter_map(|l| l.split_once(' '));
            all.find(|l| l.0 == name).map_or("", |l| l.1)
        };
        let number = |name: &str| text(name).parse().unwrap_or(0.0);
        let colour = u32::from_str_radix(text("colour").trim_start_matches('#'), 16);
        let [_, r, g, b] = colour.unwrap_or(0x4a_5a_60).to_be_bytes();
        let wide = number("wide");
        // A line `road` for each width. A map without them has one for all, as in web/map.js.
        let own = lines.lines().filter_map(|l| l.strip_prefix("road ")?.split_once(' '));
        let mut roads: Vec<Road> = own.filter_map(|(wide, path)| Some((wide.parse().ok()?, lines_of(path)))).collect();
        if roads.is_empty() {
            roads.push((wide, lines_of(text("roads"))));
        }
        Facts {
            colour: [r, g, b],
            wide,
            roads,
            low: number("low"),
            step: number("step"),
            tops: text("tops").into(),
            stands: text("stands").into(),
        }
    }
}
static PLAIN: Facts = Facts {
    colour: [0x4a, 0x5a, 0x60],
    wide: 0.0,
    roads: Vec::new(),
    low: 0.0,
    step: 0.0,
    tops: String::new(),
    stands: String::new(),
};
/// From `M0 -250L1 -240L18 -212M250 0L...`.
fn lines_of(path: &str) -> Vec<Vec<[f64; 2]>> {
    let point = |p: &str| {
        let (x, z) = p.trim().split_once(' ')?;
        Some([x.parse().ok()?, z.parse().ok()?])
    };
    let line = |l: &str| l.split('L').filter_map(point).collect::<Vec<_>>();
    path.split('M').skip(1).map(line).collect()
}
pub fn facts(kind: &str) -> &'static Facts {
    zone(kind).and_then(|z| z.facts.as_ref()).unwrap_or(&PLAIN)
}

/// The digits of the numbers in `tops` and `stands`.
fn digit(c: u8) -> Option<usize> {
    const DIGITS: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    DIGITS.iter().position(|d| *d == c)
}

/// What people call it.
pub fn name_of(kind: &str) -> String {
    if let Some(called) = zone(kind).and_then(|z| z.called.clone()) {
        return called;
    }
    let word = |w: &str| {
        let mut all = w.chars();
        let first = all.next().map(|c| c.to_ascii_uppercase());
        first.into_iter().chain(all).collect::<String>()
    };
    kind.split('-').map(word).collect::<Vec<_>>().join(" ")
}
pub fn inside(kind: &str) -> String {
    let own = zone(kind).and_then(|z| z.card.inside.clone());
    own.unwrap_or_else(|| format!("in {}", name_of(kind)))
}
/// Whether its card says that the zone isn't finished.
pub fn is_early(kind: &str) -> bool {
    in_menu(kind) == Some("early")
}
fn in_menu(kind: &str) -> Option<&'static str> {
    zone(kind)?.card.menu.as_deref()
}

pub type Cell = [i32; 2];

/// Which zones the world has, and which one stands in each cell.
#[derive(Default)]
pub struct Lands {
    /// The bare names of the kinds.
    pub names: Vec<String>,
    stands: Vec<Option<usize>>,
    /// Quarter turns of each cell, anti-clockwise from above.
    turns: Vec<u8>,
    side: i32,
    pub half: i32,
}

impl Lands {
    /// From the start of a world's own file, as in `crates/format/src/world.rs`.
    pub fn read(file: &[u8]) -> Option<Lands> {
        let number = |at: usize| {
            let four = file.get(at..at + 4)?;
            Some(u32::from_le_bytes(four.try_into().ok()?) as usize)
        };
        if !file.starts_with(b"WSWORLD1") {
            return None;
        }
        let table = |name: &[u8]| {
            let mut all = (128..number(12)?).step_by(32);
            let at = all.find(|at| file.get(*at..at + 4) == Some(name))?;
            Some((number(at + 4)?, number(at + 8)?, number(at + 12)?))
        };
        let (stride, from, rows) = table(b"SHRD")?;
        let name = |i: usize| {
            let at = from + i * stride + 40;
            let text = file.get(at..at + 40)?.split(|b| *b == 0).next()?;
            Some(format::world::zone_name(std::str::from_utf8(text).ok()?).to_string())
        };
        let names = (0..rows).map(name).collect::<Option<Vec<_>>>()?;
        let (stride, from, rows) = table(b"CELL")?;
        let row = |i: usize| number(from + i * stride);
        let stands: Option<Vec<_>> = (0..rows).map(row).collect();
        let stands = stands?.into_iter();
        let stands: Vec<_> = stands.map(|k| (k < names.len()).then_some(k)).collect();
        let turn = |i: usize| Some(file.get(from + i * stride + 4)? & 3);
        let turns = (0..rows).map(turn).collect::<Option<Vec<_>>>()?;
        let side = stands.len().isqrt() as i32;
        (side as usize * side as usize == stands.len() && side > 0).then_some(Lands {
            names,
            stands,
            turns,
            side,
            half: side / 2,
        })
    }
    pub fn side(&self) -> i32 {
        self.side
    }
    fn number_at(&self, [x, z]: Cell) -> Option<usize> {
        let is_in = x.abs() <= self.half && z.abs() <= self.half;
        is_in.then(|| ((z + self.half) * self.side + x + self.half) as usize)
    }
    pub fn at(&self, cell: Cell) -> Option<&str> {
        let kind = (*self.stands.get(self.number_at(cell)?)?)?;
        Some(&self.names[kind])
    }
    pub fn turn_at(&self, cell: Cell) -> u8 {
        let turn = self.number_at(cell).and_then(|i| self.turns.get(i));
        turn.copied().unwrap_or(0)
    }
    fn cells(&self) -> impl Iterator<Item = (Cell, usize)> {
        let (side, half) = (self.side, self.half);
        let all = self.stands.iter().enumerate();
        all.filter_map(move |(i, kind)| {
            let i = i as i32;
            Some(([i % side - half, i / side - half], (*kind)?))
        })
    }
    /// How many cells there are of a kind, and in all.
    pub fn many(&self, kind: &str) -> [usize; 2] {
        let mut many = [0, 0];
        for (_, k) in self.cells() {
            many[0] += usize::from(self.names[k] == kind);
            many[1] += 1;
        }
        many
    }
    /// The cell with this kind that is nearest to `from`.
    pub fn nearest(&self, kind: &str, from: Cell) -> Option<Cell> {
        let own = self.cells().filter(|(_, k)| self.names[*k] == kind);
        own.map(|(cell, _)| cell)
            .min_by_key(|c| (c[0] - from[0]).pow(2) + (c[1] - from[1]).pow(2))
    }
    /// The kinds that stand anywhere and have a card, in the order of the cards: the one where one begins first. With more of them
    /// than there are cards, the nearest first.
    pub fn row(&self, from: Cell, cards: usize) -> Vec<String> {
        let is_there = |name: &&String| self.nearest(name, from).is_some() && in_menu(name) != Some("none");
        let mut all: Vec<String> = self.names.iter().filter(is_there).cloned().collect();
        if all.len() > cards {
            let far = |name: &String| {
                let c = self.nearest(name, from).unwrap_or_default();
                (c[0] - from[0]).pow(2) + (c[1] - from[1]).pow(2)
            };
            all.sort_by_cached_key(far);
        } else {
            all.sort_by_key(|name| name != home());
        }
        all
    }

    /// The good place in a kind of zone, in the cell nearest to `from`.
    pub fn spot(&self, kind: &str, from: Cell) -> Pose {
        spot_in(kind, self.nearest(kind, from).unwrap_or_default())
    }

    /// How high things stand round a place in a zone: the highest there and in the squares beside it.
    fn top_at(&self, kind: &str, turn: u8, at: [f64; 2]) -> Option<f64> {
        let (f, [j, i]) = (facts(kind), turned(i32::from(turn), at).map(square_of));
        let mut top = None::<f64>;
        for i in i.saturating_sub(1)..=(i + 1).min(TOPS - 1) {
            for j in j.saturating_sub(1)..=(j + 1).min(TOPS - 1) {
                if let Some(n) = f.tops.as_bytes().get(i * TOPS + j).and_then(|c| digit(*c)) {
                    let high = f.low + n as f64 * f.step;
                    top = Some(top.map_or(high, |t| t.max(high)));
                }
            }
        }
        top
    }
    /// Where one can stand there: low, level and with nothing over it, in the same square of 18 m or in
    /// the nearest that has such a place, up to 70 m away.
    fn stand_at(&self, kind: &str, turn: u8, at: [f64; 2]) -> Option<[f64; 3]> {
        let turn = i32::from(turn);
        let (f, [j, i]) = (facts(kind), turned(turn, at).map(square_of));
        let mut best: Option<(f64, [usize; 4])> = None;
        for r in i.saturating_sub(4)..=(i + 4).min(TOPS - 1) {
            for c in j.saturating_sub(4)..=(j + 4).min(TOPS - 1) {
                let place = (r * TOPS + c) * 2;
                let two = f.stands.as_bytes().get(place..place + 2);
                let Some([Some(y), Some(k)]) = two.map(|t| [digit(t[0]), digit(t[1])]) else {
                    continue;
                };
                let far = (r as f64 - i as f64).hypot(c as f64 - j as f64);
                if far < best.map_or(4.1, |b| b.0) {
                    best = Some((far, [r, c, y, k]));
                }
            }
        }
        let [r, c, y, k] = best?.1;
        let place = |square: usize, part: usize| {
            ((square as f64 + (part as f64 + 0.75) / 8.0) / TOPS as f64 - 0.5) * CELL
        };
        let [x, z] = turned(-turn, [place(c, k % 8), place(r, k >> 3)]);
        Some([x, f.low + y as f64 * f.step + STEP_DOWN, z])
    }
    /// The camera for a place that somebody chose on the map.
    pub fn pose_for(&self, p: &Place, heading: f64, on_foot: bool) -> Pose {
        let turn = self.turn_at(p.cell);
        if !p.exact && turn == 0 && spot_of(&p.kind).is_some() {
            return spot_in(&p.kind, p.cell);
        }
        let [cx, cz] = p.cell.map(f64::from);
        let at = [p.at[0] - cx * CELL, p.at[1] - cz * CELL];
        let at = at.map(|v| v.clamp(-HALF + 1.0, HALF - 1.0));
        if let Some([x, y, z]) = on_foot.then(|| self.stand_at(&p.kind, turn, at)).flatten() {
            return [0.0, cx, cz, x, y, z, heading, 0.0];
        }
        // A zone nobody has looked at from above may be as high as any.
        let is_known = !facts(&p.kind).tops.is_empty();
        let top = is_known.then(|| self.top_at(&p.kind, turn, at).unwrap_or(20.0));
        let y = top.unwrap_or(280.0) + OVER;
        [0.0, cx, cz, at[0], y, at[1], heading, -0.3]
    }
}

/// A place on the map.
#[derive(Clone, Debug, PartialEq)]
pub struct Place {
    pub cell: Cell,
    pub kind: String,
    /// The spot itself is meant, and not only the zone.
    pub exact: bool,
    /// In metres from the middle of the world.
    pub at: [f64; 2],
}

fn spot_in(kind: &str, cell: Cell) -> Pose {
    let [x, y, z, yaw, pitch] = spot_of(kind).unwrap_or(ELSEWHERE);
    let [cx, cz] = cell.map(f64::from);
    [0.0, cx, cz, x, y, z, yaw, pitch]
}
/// From a cell's own axes to its zone's, which may be turned. Backwards with a negative turn.
pub fn turned(turn: i32, [x, z]: [f64; 2]) -> [f64; 2] {
    let (s, c) = (f64::from(turn) * PI / 2.0).sin_cos();
    [x * c - z * s, x * s + z * c]
}
fn square_of(v: f64) -> usize {
    ((v / CELL + 0.5) * TOPS as f64)
        .floor()
        .max(0.0)
        .min((TOPS - 1) as f64) as usize
}

/// A way for the camera, and how long it is in seconds.
pub struct Flight {
    pub poses: Vec<Pose>,
    pub laps: f64,
    pub seconds: f64,
}

/// A slow way to the side and back with the eye on the same place, for ever.
pub fn drift(pose: &Pose) -> Flight {
    const SECONDS: f64 = 80.0;
    const METRES: f64 = 7.0;
    const STEPS: usize = 40;
    let [_, cx, cz, x, y, z, yaw, pitch] = *pose;
    let one = |i: usize| {
        let part = i as f64 / STEPS as f64;
        let swing = (part * TAU).sin();
        let (s, c) = yaw.sin_cos();
        let aside = swing * METRES;
        let yaw = yaw + swing * 0.035;
        let (x, z) = (x + c * aside, z - s * aside);
        [part * SECONDS, cx, cz, x, y, z, yaw, pitch]
    };
    Flight {
        poses: (0..=STEPS).map(one).collect(),
        laps: 1e6,
        seconds: SECONDS,
    }
}

/// Metres from the middle of the world, as a pose has them.
fn pose(t: f64, [x, y, z]: [f64; 3], yaw: f64, pitch: f64) -> Pose {
    let [cx, cz] = [x, z].map(|v| (v / CELL).round());
    [t, cx, cz, x - cx * CELL, y, z - cz * CELL, yaw, pitch]
}

/// Once round over every kind of zone in the world, back to where it began: `web/benchmark.js`.
pub fn tour(lands: &Lands, kinds: &[String]) -> Option<Flight> {
    let cells = kinds.iter().filter_map(|k| lands.nearest(k, [0, 0]));
    let mut left: Vec<[f64; 2]> = cells.map(|c| c.map(f64::from)).collect();
    if left.is_empty() {
        return None;
    }
    let far = |a: [f64; 2], b: [f64; 2]| (a[0] - b[0]).hypot(a[1] - b[1]);
    // Always on to the nearest one that is left.
    let mut way = vec![left.remove(0)];
    while !left.is_empty() {
        let last = way[way.len() - 1];
        let next = (0..left.len()).min_by(|a, b| {
            let of = |i: &usize| far(left[*i], last);
            of(a).total_cmp(&of(b))
        });
        way.push(left.remove(next.unwrap_or(0)));
    }
    // Undo crossings, so that the way back isn't a line over everything.
    let mut is_better = true;
    while is_better {
        is_better = false;
        for i in 1..way.len().saturating_sub(1) {
            for j in i + 1..way.len() {
                let after = way[(j + 1) % way.len()];
                let new = far(way[i - 1], way[j]) + far(way[i], after);
                if new < far(way[i - 1], way[i]) + far(way[j], after) - 1e-9 {
                    way[i..=j].reverse();
                    is_better = true;
                }
            }
        }
    }
    // With fewer than three places it goes round the first.
    let points: Vec<[f64; 2]> = if way.len() > 2 {
        way.iter().map(|p| p.map(|v| v * CELL)).collect()
    } else {
        let [x, z] = way[0].map(|v| v * CELL);
        let round = (0..6).map(|i| (f64::from(i) * PI / 3.0).sin_cos());
        round.map(|(s, c)| [x + 230.0 * c, z + 230.0 * s]).collect()
    };
    let n = points.len();
    let at = |u: f64, k: usize| {
        let (i, f) = (u.floor() as usize + n, u.fract());
        let [a, b, c, d] = [i - 1, i, i + 1, i + 2].map(|j| points[j % n][k]);
        b + f * (c - a + f * (2.0 * a - 5.0 * b + 4.0 * c - d + f * (3.0 * (b - c) + d - a))) / 2.0
    };
    const SPEED: f64 = 30.0;
    let steps = n * 60;
    let along = |i: usize| i as f64 / 60.0;
    let mut line: Vec<_> = (0..steps)
        .map(|i| [0, 1].map(|k| at(along(i), k)))
        .collect();
    // Corners become wide bends: each place moves to the middle of those around it, three times.
    for _ in 0..3 {
        let around = |i: usize, k: usize| {
            let all = (0..31).map(|j| line[(i + j + steps - 15) % steps][k]);
            all.sum::<f64>() / 31.0
        };
        line = (0..steps).map(|i| [0, 1].map(|k| around(i, k))).collect();
    }
    line.push(line[0]);
    // It looks along the way, and turns its head slowly: the middle of the directions around each place.
    let mut yaws: Vec<f64> = Vec::new();
    for i in 0..=steps {
        let ([x, z], ahead) = (line[i], line[(i + 10) % steps]);
        let to = (x - ahead[0]).atan2(z - ahead[1]);
        let last = yaws.last().copied().unwrap_or(to);
        let (s, c) = (to - last).sin_cos();
        yaws.push(last + s.atan2(c));
    }
    let once = yaws[steps] - yaws[0];
    let yaw_at = |i: i64| {
        let steps = steps as i64;
        yaws[i.rem_euclid(steps) as usize] + once * i.div_euclid(steps) as f64
    };
    let mut t = 0.0;
    let mut poses = Vec::with_capacity(steps + 1);
    for i in 0..=steps {
        if i > 0 {
            t += far(line[i], line[i - 1]) / SPEED;
        }
        let yaw = (-25..=25).map(|j| yaw_at(i as i64 + j) / 51.0).sum();
        let high = 150.0 - 40.0 * (6.0 * PI * i as f64 / steps as f64).cos();
        poses.push(pose(t, [line[i][0], high, line[i][1]], yaw, -0.28));
    }
    Some(Flight {
        poses,
        laps: 100.0,
        seconds: t,
    })
}

#[cfg(test)]
pub mod tests {
    use super::*;

    pub fn made_up() -> Lands {
        let kinds = ["village", "glowfen", "nalati", "cratefall"];
        Lands {
            names: kinds.map(String::from).to_vec(),
            // 5 x 5 cells, the village in the middle, nothing in one corner.
            stands: (0..25)
                .map(|i| (i > 0).then_some((i + 4) % 4 % 4))
                .collect(),
            turns: vec![0; 25],
            side: 5,
            half: 2,
        }
    }

    /// The zones of this repository, as `wshard` and `tables` would write them: from each `zone.ts` the lines that matter here.
    pub(super) fn known() -> &'static Known {
        static ALL: std::sync::LazyLock<Known> = std::sync::LazyLock::new(|| {
            let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
            let mut traits = std::fs::read_to_string(root.join("tools/world/world.head")).unwrap();
            let mut map = String::new();
            for folder in std::fs::read_dir(root.join("zones")).unwrap() {
                let folder = folder.unwrap().path();
                let Ok(own) = std::fs::read_to_string(folder.join("zone.ts")) else {
                    continue;
                };
                let name = folder.file_name().unwrap().to_str().unwrap();
                traits += &format!("zone {name}\ntraits 1\n");
                for what in ["view", "music", "inside"] {
                    let from = own.split_once(&format!("zone.{what}("));
                    if let Some((said, _)) = from.and_then(|f| f.1.split_once(')')) {
                        let said = said.replace(['[', ']', ',', '\''], " ");
                        let said: Vec<&str> = said.split_whitespace().collect();
                        traits += &format!("{what} {}\n", said.join(" "));
                    }
                }
                if let Ok(own) = std::fs::read_to_string(folder.join("map.txt")) {
                    map += &format!("zone {name}\n{own}");
                }
            }
            Known::read(&traits, &map)
        });
        &ALL
    }

    #[test]
    fn what_the_zones_say_is_understood() {
        // Each zone in zones/, however many there are. One without a map has not been built yet, and one may have no music.
        let built = || known().zones.iter().filter(|z| z.1.facts.is_some());
        assert!(built().count() > 1 && with_music().len() > 1);
        // Where one looks from in a small zone isn't in its zone.ts: `zones/plots/plot.ts` works it out from the ground.
        let small = |kind: &str| {
            let own = format!("{}/../../zones/{kind}/zone.ts", env!("CARGO_MANIFEST_DIR"));
            std::fs::read_to_string(own).is_ok_and(|own| own.contains("plots/plot.ts"))
        };
        let blind = built().filter(|z| z.1.card.view.is_none() && !small(z.0));
        assert_eq!(blind.map(|z| &z.0[..]).collect::<Vec<_>>(), [""; 0]);
        for (kind, f) in known().zones.iter().filter_map(|(k, z)| Some((k, z.facts.as_ref()?))) {
            assert_eq!(f.tops.len(), TOPS * TOPS, "{kind}");
            assert_eq!(f.stands.len(), TOPS * TOPS * 2, "{kind}");
            // No road may run in from the next zone, as in a city on a rock. Then there are none, and not half of one.
            // Through Glowfen's shallow water nothing is built or trodden: `zones/glowfen/roads.txt`.
            let lines = || f.roads.iter().flat_map(|r| &r.1);
            let roads = f.wide > 0.0 && lines().count() >= 2 || f.wide == 0.0 && lines().count() == 0;
            assert!(roads && f.step > 0.0, "{kind}");
        }
        assert_eq!(facts("nobody knows it").colour, [0x4a, 0x5a, 0x60]);
        assert_eq!(inside("nobody-knows it"), "in Nobody Knows it");
        let one = Known::read(
            "world 1\nhome a\nmusic roads 90.5\nzone a\ntraits 1\ncalled An A\nview 1 -2 3 0.5 -0.1\ninside on the A\nmusic 61.25\n",
            "zone a\nmap 1\ncolour #010203\nwide 4\nroads M0 0L9 9\n",
        );
        assert_eq!(one.zones["a"].called.as_deref(), Some("An A"));
        assert_eq!(one.zones["a"].card.menu, None);
        let early = Known::read("zone a\ntraits 1\nmenu early\n", "");
        assert_eq!(early.zones["a"].card.menu.as_deref(), Some("early"));
        assert_eq!(one.zones["a"].facts.as_ref().map(|f| f.colour), Some([1, 2, 3]));
        assert_eq!((&one.home[..], one.roads), ("a", Some(90.5)));
        let card = &one.zones["a"].card;
        assert_eq!((card.view, card.inside.as_deref(), card.music), (Some([1.0, -2.0, 3.0, 0.5, -0.1]), Some("on the A"), Some(61.25)));
    }

    #[test]
    fn each_road_is_as_wide_as_the_zone_says() {
        let roads = |lines: &str| Facts::read(lines).roads;
        // From before the lines `road`: one width for all.
        assert_eq!(roads("map 1\nwide 4\nroads M0 0L9 9M1 1L2 2\n"), [(4.0, vec![vec![[0.0, 0.0], [9.0, 9.0]], vec![[1.0, 1.0], [2.0, 2.0]]])]);
        // And with them, `roads` says the same once more, so it isn't drawn twice.
        let own = "map 1\nwide 4\nroads M0 0L9 9M1 1L2 2\nroad 8 M0 0L9 9\nroad 3 M1 1L2 2\n";
        assert_eq!(roads(own), [(8.0, vec![vec![[0.0, 0.0], [9.0, 9.0]]]), (3.0, vec![vec![[1.0, 1.0], [2.0, 2.0]]])]);
    }

    #[test]
    fn cells_and_kinds() {
        let l = made_up();
        assert_eq!(l.at([0, 0]), Some("village"));
        assert_eq!((l.at([-2, -2]), l.at([3, 0])), (None, None));
        assert_eq!(l.nearest("village", [0, 0]), Some([0, 0]));
        assert_eq!(l.row([0, 0], 12)[0], "village");
        assert_eq!(l.row([0, 0], 12).len(), 4);
        assert_eq!(l.many("village")[1], 24);
        assert_eq!(l.spot("village", [0, 0])[..4], [0.0, 0.0, 0.0, -74.0]);
        assert_eq!(name_of("signal-dunes"), "Signal Dunes");
    }

    #[test]
    fn a_place_on_the_map_becomes_a_camera() {
        let l = made_up();
        let mut p = Place {
            cell: [0, 0],
            kind: "village".into(),
            exact: false,
            at: [0.0, 0.0],
        };
        assert_eq!(l.pose_for(&p, 1.0, true), spot_in("village", [0, 0]));
        p.exact = true;
        let air = l.pose_for(&p, 1.0, false);
        assert!(air[4] > 25.0 && air[6] == 1.0, "{air:?}");
        let foot = l.pose_for(&p, 1.0, true);
        assert!(foot[4] < air[4] && foot[7] == 0.0, "{foot:?}");
        assert!(foot[3].hypot(foot[5]) < 90.0, "{foot:?}");
    }

    #[test]
    fn the_tour_closes_and_is_even() {
        let l = made_up();
        let t = tour(&l, &l.row([0, 0], 12)).unwrap();
        let world = |p: &Pose| [p[1] * CELL + p[3], p[2] * CELL + p[5]];
        let (first, last) = (world(&t.poses[0]), world(t.poses.last().unwrap()));
        assert!((first[0] - last[0]).hypot(first[1] - last[1]) < 1e-6);
        for two in t.poses.windows(2) {
            let (a, b) = (world(&two[0]), world(&two[1]));
            let speed = (a[0] - b[0]).hypot(a[1] - b[1]) / (two[1][0] - two[0][0]);
            assert!((speed - 30.0).abs() < 1e-6, "{speed}");
            assert!((two[1][6] - two[0][6]).abs() < 0.2);
        }
        assert_eq!(t.seconds, t.poses.last().unwrap()[0]);
        let d = drift(&spot_in("village", [0, 0]));
        assert_eq!(d.poses.len(), 41);
        assert!((d.poses[0][3] - d.poses[40][3]).abs() < 1e-9);
    }
}
