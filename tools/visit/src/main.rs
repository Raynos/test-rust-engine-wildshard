//! A visit to a world of many kinds of zone, without a browser, a graphics card or a line: what is asked for, when it
//! comes, what memory it takes, and what is late. The page's own rules decide (`openings`, `order`, `shelf`, `tally` and
//! `pieces` of `crates/client`); this imitates the line, the loaders and whoever travels.
//!
//!   visit <folder with .wshard and .tables files> [--kinds 100] [--by board|low|flight|high|mixed] [--minutes 30]
//!         [--mbit 50] [--ms 60] [--trace]
//!
//! What it can't say: how long shaders take, what a frame costs, and what the player sees of a late piece.

#[path = "../../../crates/client/src/front.rs"]
#[allow(dead_code)]
mod front;
mod kinds;
#[path = "../../../crates/client/src/openings.rs"]
#[allow(dead_code)]
mod openings;
#[path = "../../../crates/client/src/order.rs"]
#[allow(dead_code)]
mod order;
#[path = "../../../crates/client/src/pieces.rs"]
#[allow(dead_code)]
mod pieces;
#[path = "../../../crates/client/src/shelf.rs"]
#[allow(dead_code)]
mod shelf;
#[path = "../../../crates/client/src/tally.rs"]
#[allow(dead_code)]
mod tally;
/// `front.rs` reads a file through this.
mod zone {
    pub trait Body {
        fn size(&self) -> u64;
        fn read(&self, at: u64, out: &mut [u8]) -> Result<(), String>;
    }
}

use gpu::rows::CELL_METRES;
use kinds::Kind;
use openings::{FAR_MOST, Openings};
use order::{AROUND, Fetch, Line, cell_of};
use shelf::Shelf;
use std::collections::{HashMap, HashSet};
use tally::{Tally, Why};

const SIDE: i32 = 81;
const LOADERS: usize = 4;
/// Seconds of a step, and between two looks at what is missing.
const STEP: f64 = 0.02;
const LOOK: f64 = 0.25;
/// Seconds in which a loader opens a zone that is there: 47 to 86 ms measured.
const OPENS: f64 = 0.066;
/// As in `kept.rs` and `fetcher.rs`.
const MOST_ON_DISK: u64 = 1_000_000_000;
const BLOCK: u32 = 4 << 20;
const FRONT: u32 = 1 << 31;
const PART: u64 = 256 << 10;
const MOVED: f32 = 50.0;
/// The design's PLAY waits for what is due within so many seconds, for one who flies off at 100 m/s.
const STARTS: f32 = 2.0;
const OPENING: f64 = 10.0;
const FIRST_VIEW: f64 = 30.0;
/// The first part of a kind: bytes without its shape, and the least error, in metres, of the shape in it.
const LIGHT: u64 = 60_000;
const COARSE: f32 = 3.0;
/// Pixels to a radian, as the streamer counts them with a limit of 1.7 pixels at 1,000 times the error.
const PIXELS: f32 = 1_700.0;
/// No shape counts as more metres wrong than this: a zone's coarsest one has no error of its own.
const MOST_WRONG: f32 = 30.0;
/// Metres that count as near the eye.
const NEAR_EYE: f32 = 150.0;

enum What {
    /// A zone's front with its coarse look, and its tables.
    Open(usize),
    Fetch(Fetch, usize),
}
struct Request {
    what: What,
    begins: f64,
    bytes: f64,
    came: f64,
}

struct Way {
    name: &'static str,
    /// Metres up, metres a second, seconds; again and again.
    legs: &'static [(f32, f32, f32)],
}
const WAYS: [Way; 5] = [
    Way {
        name: "board",
        legs: &[(2.0, 40.0, 60.0)],
    },
    Way {
        name: "low",
        legs: &[(100.0, 100.0, 60.0)],
    },
    Way {
        name: "flight",
        legs: &[(333.0, 100.0, 60.0)],
    },
    Way {
        name: "high",
        legs: &[(1000.0, 300.0, 60.0)],
    },
    Way {
        name: "mixed",
        legs: &[
            (2.0, 40.0, 300.0),
            (333.0, 100.0, 120.0),
            (1000.0, 300.0, 60.0),
            (6667.0, 2000.0, 20.0),
            (100.0, 100.0, 100.0),
        ],
    },
];

/// Rows to and fro, five cells apart, so that nearly every cell on the way is a new one.
fn place(metres: f64) -> [f32; 2] {
    let half = (SIDE / 2 - 3) as f64 * CELL_METRES as f64;
    let (row, hop) = (2.0 * half, 5.0 * CELL_METRES as f64);
    let s = metres + half;
    let (n, rest) = ((s / (row + hop)).floor(), s % (row + hop));
    let right = n % 2.0 == 0.0;
    let along = rest.min(row) - half;
    let rows = 13.0;
    let z = |n: f64| {
        let k = n.rem_euclid(2.0 * rows);
        (if k < rows { k } else { 2.0 * rows - 1.0 - k }) * hop
    };
    let down = z(n) + (z(n + 1.0) - z(n)) * ((rest - row).max(0.0) / hop);
    // The first row lies in the middle of the world.
    let wide = SIDE as f64 * CELL_METRES as f64;
    let down = (down + wide / 2.0).rem_euclid(wide) - wide / 2.0;
    [
        if right { along } else { -along } as f32,
        down.clamp(-half, half) as f32,
    ]
}

fn layout(kinds: usize) -> Vec<usize> {
    let mut state = 0x2545_f491_4f6c_dd1du64;
    let mut draw = |n: usize| {
        state ^= state << 13;
        state ^= state >> 7;
        state ^= state << 17;
        (state >> 33) as usize % n
    };
    let side = SIDE as usize;
    let mut all = vec![0; side * side];
    for i in 0..all.len() {
        let (x, z) = (i % side, i / side);
        let near: Vec<usize> = [
            (x > 0, 1),
            (z > 0, side),
            (x > 0 && z > 0, side + 1),
            (x + 1 < side && z > 0, side - 1),
        ]
        .iter()
        .filter(|n| n.0)
        .map(|n| all[i - n.1])
        .collect();
        all[i] = loop {
            let k = draw(kinds);
            // With fewer than five kinds each may already stand next door.
            if !near.contains(&k) || kinds < 5 {
                break k;
            }
        };
    }
    all
}

#[derive(Default)]
struct Late {
    /// Seconds from the moment a piece was needed until it came, by how near it was needed.
    near: Vec<f32>,
    far: Vec<f32>,
    /// Looks in which something near the eye, or anywhere, was more than 1.7, 5 and 20 pixels wrong.
    wrong: [[u32; 3]; 2],
    looks: u32,
    /// Seconds in a zone that wasn't open.
    shut: f64,
    never: u32,
}

fn share(list: &mut [f32], of: f64) -> f32 {
    list.sort_unstable_by(f32::total_cmp);
    list.get(((list.len().max(1) - 1) as f64 * of) as usize)
        .copied()
        .unwrap_or(0.0)
}

fn main() -> Result<(), String> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let folder = args.first().ok_or("which folder?")?;
    let text = |name: &str| {
        args.iter()
            .position(|a| a == name)
            .and_then(|i| args.get(i + 1))
            .cloned()
    };
    let num = |name: &str, or: f64| text(name).and_then(|t| t.parse().ok()).unwrap_or(or);
    let (count, minutes, rate, wait) = (
        num("--kinds", 100.0) as usize,
        num("--minutes", 30.0),
        num("--mbit", 50.0) * 125_000.0,
        num("--ms", 60.0) / 1000.0,
    );
    let by = text("--by").unwrap_or("board".into());
    let way = WAYS.iter().find(|w| w.name == by).ok_or("by what?")?;
    let design = args.iter().any(|a| a == "--design");
    let trace = args.iter().any(|a| a == "--trace");

    let mut names: Vec<String> = std::fs::read_dir(folder)
        .map_err(|e| e.to_string())?
        .filter_map(|f| {
            f.ok()?
                .path()
                .to_str()?
                .strip_suffix(".wshard")
                .map(String::from)
        })
        .collect();
    names.sort();
    let mut sources = Vec::new();
    for n in &names {
        // The host sends tables with gzip: 0.235 of their size on the mean of our ten zones, measured.
        let tables =
            std::fs::metadata(format!("{n}.tables")).map_or(0, |m| (m.len() as f64 * 0.235) as u64);
        sources.push(Kind::read(
            &format!("{n}.wshard"),
            tables,
            num("--piece", 64.0) as u32 * 1024,
        )?);
    }
    let kinds: Vec<Kind> = (0..count)
        .map(|k| {
            if k < sources.len() {
                sources[k].clone()
            } else {
                sources[k % sources.len()].varied(k as u64)
            }
        })
        .map(|k| {
            if design {
                k.in_small_parts(LIGHT, COARSE)
            } else {
                k
            }
        })
        .collect();
    let cells = layout(count);
    if args.iter().any(|a| a == "--sums") {
        // One stands in the middle of 25 zones of the same kind: what is needed there, piece by piece.
        for (name, k) in names.iter().zip(&kinds) {
            let mut sums = [0.0f64; 4];
            for z in -2i32..=2 {
                for x in -2i32..=2 {
                    for (p, (ball, error)) in k.pieces.iter().zip(&k.truth) {
                        let d = [
                            x as f32 * CELL_METRES + ball[0],
                            ball[1] - 2.0,
                            z as f32 * CELL_METRES + ball[2],
                        ];
                        let d = d.iter().map(|v| v * v).sum::<f32>().sqrt() - ball[3];
                        let i = if *error == 0.0 {
                            3
                        } else if d < 1000.0 * error {
                            (x.abs().max(z.abs())) as usize
                        } else {
                            continue;
                        };
                        sums[i] += if *error == 0.0 && (x, z) != (0, 0) {
                            0.0
                        } else {
                            p.len as f64 / 1e6
                        };
                    }
                }
            }
            println!(
                "{:14} {:5} pieces; needed of its own zone {:.1} MB, the 8 round it {:.1}, the 16 round those {:.1}; tiles and solids {:.1}",
                name.rsplit('/').next().unwrap_or(name),
                k.pieces.len(),
                sums[0],
                sums[1],
                sums[2],
                sums[3]
            );
        }
        return Ok(());
    }
    let kind_at = |c: [i32; 2]| {
        let half = SIDE / 2;
        (c[0].abs() <= half && c[1].abs() <= half)
            .then(|| cells[((c[1] + half) * SIDE + c[0] + half) as usize])
    };
    let mut places: Vec<Vec<[f32; 3]>> = vec![Vec::new(); count];
    for z in -SIDE / 2..=SIDE / 2 {
        for x in -SIDE / 2..=SIDE / 2 {
            places[kind_at([x, z]).unwrap()].push([
                x as f32 * CELL_METRES,
                0.0,
                z as f32 * CELL_METRES,
            ]);
        }
    }
    let round = |c: [i32; 2]| {
        (-AROUND..=AROUND).flat_map(move |z| (-AROUND..=AROUND).map(move |x| [c[0] + x, c[1] + z]))
    };

    let mut first: Vec<u32> = round([0, 0])
        .filter_map(|c| kind_at(c).map(|k| k as u32))
        .collect();
    first.sort_unstable();
    first.dedup();
    let files: u64 = kinds.iter().map(|k| k.size).sum();
    let mut tally = Tally::new(
        kinds
            .iter()
            .enumerate()
            .map(|(i, k)| (i.to_string(), k.size)),
    );
    let hashes: Vec<[u8; 32]> = (0..count)
        .map(|k| {
            let mut h = [0; 32];
            h[..8].copy_from_slice(&(k as u64 + 1).to_le_bytes());
            h
        })
        .collect();
    let mut shelf = Shelf::new(
        (files / 100 * 108 + 8 * BLOCK as u64).min(MOST_ON_DISK),
        BLOCK,
        &hashes,
    );
    shelf.go_on();
    let mut saved = 0.0;
    let mut line = Line::new(count);
    let mut open = Openings::new(&places, &first, LOADERS);
    open.all_fit(files <= MOST_ON_DISK);
    if design {
        open.bring(3e5);
    }
    let mut limit = order::LIMITS[0];
    let mut limits: Vec<f32> = Vec::new();
    let mut full_at = None::<f64>;
    if design && files > MOST_ON_DISK {
        tally.by_way(count);
        open.comes([0.0; 3])
            .into_iter()
            .for_each(|k| tally.comes(k));
    }
    line.set_left(tally.left());
    first.iter().for_each(|&k| line.opens(k as usize, true));
    let mut waits: Vec<Vec<usize>> = vec![Vec::new(); LOADERS];
    first
        .iter()
        .rev()
        .for_each(|&k| waits[k as usize % LOADERS].push(k as usize));
    let mut busy = [false; LOADERS];
    let mut is_open = vec![false; count];
    let mut opening_done: Vec<(f64, usize)> = Vec::new();
    let mut requests: Vec<Request> = Vec::new();
    let (mut now, mut metres, mut flying) = (0.0f64, 0.0f64, None::<f64>);
    let (mut begun, mut aimed) = (false, None::<[f32; 3]>);
    let (mut came, mut since, mut looked) = (0.0f64, 0.0f64, -1.0f64);
    let mut due: HashMap<([i32; 2], u32), (f64, bool)> = HashMap::new();
    let mut late = Late::default();
    let mut seen: HashSet<usize> = HashSet::new();
    let (mut before, mut bytes_at_start) = (0, 0u64);
    let mut last_eye = [0.0f32; 3];
    let mut told = 0;
    line.view_first(FIRST_VIEW);
    loop {
        now += STEP;
        // Whoever travels.
        let (mut high, mut speed) = (2.0f32, 0.0f32);
        if let Some(from) = flying {
            let t = now - from;
            if t > minutes * 60.0 {
                break;
            }
            let whole: f32 = way.legs.iter().map(|l| l.2).sum();
            let mut rest = (t as f32) % whole;
            for l in way.legs {
                (high, speed) = (l.0, l.1);
                if rest < l.2 {
                    break;
                }
                rest -= l.2;
            }
            metres += speed as f64 * STEP;
        }
        let [x, z] = place(metres);
        let eye = [x, high, z];
        let here = cell_of(&eye);

        // What comes over the line. All requests that have begun to answer share it alike.
        let mut left = rate * STEP;
        while left > 1.0 {
            let active = requests
                .iter()
                .filter(|r| r.begins <= now && r.came < r.bytes)
                .count();
            if active == 0 {
                break;
            }
            let each = left / active as f64;
            for r in requests
                .iter_mut()
                .filter(|r| r.begins <= now && r.came < r.bytes)
            {
                let part = each.min(r.bytes - r.came);
                r.came += part;
                came += part;
                left -= part;
            }
        }
        if requests.is_empty() {
            (came, since) = (0.0, now); // the page measures only while something is under way
        }
        if now - since >= 0.5 {
            if came > 0.0 {
                line.measured(came / (now - since), wait);
            }
            (came, since) = (0.0, now);
        }
        let mut i = 0;
        while i < requests.len() {
            let r = &mut requests[i];
            let is_done = r.came >= r.bytes - 0.5;
            let mut keeps: Vec<(u32, u32, u32)> = Vec::new();
            match &mut r.what {
                What::Open(k) if is_done => {
                    opening_done.push((now + OPENS, *k));
                    tally.add(*k, Why::Opening, 1, r.bytes as u64);
                    line.set_left(tally.left());
                    let front = r.bytes as u64
                        - kinds[*k]
                            .pieces
                            .iter()
                            .filter(|p| p.first)
                            .map(|p| p.len as u64)
                            .sum::<u64>()
                            .min(r.bytes as u64);
                    keeps.extend((0..front.div_ceil(PART)).map(|i| {
                        (
                            *k as u32,
                            FRONT | i as u32,
                            PART.min(front - i * PART) as u32,
                        )
                    }));
                    keeps.extend(
                        kinds[*k]
                            .pieces
                            .iter()
                            .enumerate()
                            .filter(|p| p.1.first)
                            .map(|(i, p)| (*k as u32, i as u32, p.len)),
                    );
                }
                What::Fetch(f, next) => {
                    let list = &kinds[f.zone].pieces;
                    while *next < f.pieces.end
                        && (list[*next].at + list[*next].len as u64 - f.bytes.start) as f64
                            <= r.came + 0.5
                    {
                        line.came(f.zone, *next);
                        keeps.push((f.zone as u32, *next as u32, list[*next].len));
                        *next += 1;
                    }
                }
                _ => {}
            }
            for (z, i, len) in keeps {
                if shelf.put((z, i), len).is_none() && i < FRONT {
                    line.gone(z as usize, i as usize); // no block is free
                }
            }
            while begun && shelf.is_short() {
                let worth = |id: (u32, u32)| match id.1 < FRONT {
                    true => line.worth(id.0 as usize, id.1 as usize, now),
                    false => line.worth_open(id.0 as usize, now),
                };
                let Some(leaving) = shelf.leave(worth) else {
                    break;
                };
                for &(z, i) in leaving.gone.iter().filter(|id| id.1 < FRONT) {
                    line.gone(z as usize, i as usize);
                }
                shelf.rested(leaving.block);
            }
            if is_done {
                if let What::Fetch(f, _) = requests.swap_remove(i).what {
                    let before_limit = tally.limit();
                    tally.add(f.zone, f.why, 1, f.bytes.end - f.bytes.start);
                    line.over(&f, false, now);
                    if tally.limit() != before_limit {
                        // Only then, as the fetcher does: it drops from the plan whatever came before.
                        line.set_limit(tally.limit());
                    }
                    line.set_left(tally.left());
                }
            } else {
                i += 1;
            }
        }

        // Loaders: each opens one zone after another.
        let mut has_opened = false;
        opening_done.retain(|&(at, k)| {
            if at > now {
                return true;
            }
            let here: Vec<bool> = kinds[k].pieces.iter().map(|p| p.first).collect();
            line.add(k, kinds[k].pieces.clone(), &here, places[k].clone());
            line.opens(k, false);
            open.opened(k);
            (is_open[k], busy[k % LOADERS], has_opened) = (true, false, true);
            false
        });
        if has_opened {
            aimed = None;
        }
        if has_opened && !open.is_busy() {
            line.open_first(0.0);
            begun = true;
            let stays: u64 = shelf
                .all()
                .filter(|(id, _)| id.1 >= FRONT)
                .filter_map(|(id, _)| Some(shelf.find(id)?.1 as u64))
                .sum();
            line.set_room(shelf.size().saturating_sub(2 * BLOCK as u64 + stays) / 100 * 96);
        }
        if now - saved >= 3.0 {
            saved = now;
            if line.lacks() {
                aimed = None;
            }
        }
        let looks = now - looked >= LOOK;
        if looks {
            let dt = (now - looked) as f32;
            let to = [0, 2].map(|k| {
                if flying.is_some() && dt < 1.0 {
                    (eye[k] - last_eye[k]) / dt
                } else {
                    0.0
                }
            });
            (looked, last_eye) = (now, eye);
            let before = tally.limit();
            open.comes(eye).into_iter().for_each(|k| tally.comes(k));
            line.set_left(tally.left());
            if tally.limit() != before {
                line.set_limit(tally.limit());
            }
            if begun {
                let next = open.look(eye, to, now, line.rate());
                if !next.is_empty() {
                    line.open_first(now + OPENING);
                }
                for k in next {
                    line.opens(k as usize, true);
                    waits[k as usize % LOADERS].insert(0, k as usize);
                }
                let anew = |old: [f32; 3]| {
                    (0..3).map(|k| (old[k] - eye[k]).powi(2)).sum::<f32>() > MOVED * MOVED
                        || cell_of(&old) != here
                };
                if aimed.is_none_or(anew) {
                    aimed = Some(eye);
                    match design {
                        true => limit = line.aim_by_need(eye, to),
                        false => line.aim(eye, speed),
                    }
                }
            }
            let is_ready = match design {
                true => line.due_within(STARTS) == 0,
                false => line.rest().all(|r| r[1] == 0),
            };
            if flying.is_none() && begun && open.coming() == 0 && is_ready {
                println!(
                    "PLAY after {now:.0} s, {:.0} MB came, {} kinds open",
                    tally.came() as f64 / 1e6,
                    is_open.iter().filter(|o| **o).count()
                );
                (flying, bytes_at_start) = (Some(now), tally.came());
                line.view_first(0.0);
            }
            if trace && flying.is_none() && (now / 30.0) as u32 != ((now - LOOK) / 30.0) as u32 {
                let missing = line.rest().map(|r| r[1]).sum::<u64>() as f64 / 1e6;
                println!(
                    "{now:.0} s: {:.0} MB came, {} opening, {missing:.0} MB missing",
                    tally.came() as f64 / 1e6,
                    open.coming()
                );
            }
            if now > 600.0 && flying.is_none() {
                return Err("nobody could play after 600 s".into());
            }
        }
        if begun && line.is_idle() && !open.is_busy() {
            for k in open.far(eye, now, FAR_MOST[0], |k| line.opening(k)) {
                line.opens(k as usize, true);
                waits[k as usize % LOADERS].insert(0, k as usize);
            }
        }
        for l in 0..LOADERS {
            if !busy[l]
                && let Some(k) = waits[l].pop()
            {
                busy[l] = true;
                requests.push(Request {
                    what: What::Open(k),
                    begins: now + wait,
                    bytes: (kinds[k].front + kinds[k].tables) as f64,
                    came: 0.0,
                });
            }
        }

        // What the eye needs now, and since when it has been missing.
        if looks && begun {
            let mut worst = [0.0f32; 2];
            for cell in round(here) {
                let Some(k) = kind_at(cell) else { continue };
                seen.insert(k);
                let at = [cell[0] as f32 * CELL_METRES, cell[1] as f32 * CELL_METRES];
                for (i, (ball, error)) in kinds[k].truth.iter().enumerate().filter(|t| t.1.1 > 0.0)
                {
                    let d = [
                        at[0] + ball[0] - eye[0],
                        ball[1] - eye[1],
                        at[1] + ball[2] - eye[2],
                    ];
                    let d = (d.iter().map(|v| v * v).sum::<f32>().sqrt() - ball[3]).max(1.0);
                    let id = (cell, i as u32);
                    let error = error.min(MOST_WRONG);
                    let is_missing = d < 1000.0 * error && !(is_open[k] && line.is_here(k, i));
                    if is_missing {
                        let px = error * PIXELS / d;
                        let near = d < NEAR_EYE;
                        worst[1] = worst[1].max(px);
                        if near {
                            worst[0] = worst[0].max(px);
                        }
                        if is_open[k] && (!design || near || px > limit) {
                            line.want(k, i, -px);
                        }
                        due.entry(id).or_insert((now, near)).1 |= near;
                    } else if let Some((from, near)) = due.remove(&id)
                        && flying.is_some()
                    {
                        let came = is_open[k] && line.is_here(k, i);
                        late.never += u32::from(!came);
                        if trace && near && now - from > 0.2 && late.near.len() % 40 == 0 {
                            let p = &kinds[k].pieces[i];
                            println!(
                                "LATE {:.0} s at {:.0} s: kind {k} cell {cell:?} from {here:?}, piece {i} of {} KB, {error:.2} m wrong, ball {:.0} m, came {came}, limit {limit}, model {}",
                                now - from,
                                now,
                                p.len / 1024,
                                ball[3],
                                ball[3] > 100.0
                            );
                        }
                        if near { &mut late.near } else { &mut late.far }
                            .push((now - from.max(flying.unwrap_or(0.0))) as f32);
                    }
                }
            }
            if flying.is_some() {
                late.looks += 1;
                limits.push(limit);
                for (sums, worst) in late.wrong.iter_mut().zip(worst) {
                    for (sum, most) in sums.iter_mut().zip([1.7, 5.0, 20.0]) {
                        *sum += u32::from(worst > most);
                    }
                }
                late.shut += if kind_at(here).is_some_and(|k| !is_open[k]) {
                    LOOK
                } else {
                    0.0
                };
            }
            due.retain(|(cell, _), (from, near)| {
                let stays =
                    (cell[0] - here[0]).abs() <= AROUND && (cell[1] - here[1]).abs() <= AROUND;
                if !stays && flying.is_some() {
                    late.never += 1;
                    if *near { &mut late.near } else { &mut late.far }.push((now - *from) as f32);
                }
                stays
            });
            let minute = flying.map_or(0, |f| ((now - f) / 60.0) as u32);
            if minute > told {
                told = minute;
                if trace {
                    println!(
                        "{minute:3} min: {:.0} MB came, {:.0} Mbit/s; kinds seen {}, open {}; worst now {:.1} px near, {:.1} px anywhere",
                        tally.came() as f64 / 1e6,
                        (tally.came() - before) as f64 / 7.5e6,
                        seen.len(),
                        is_open.iter().filter(|o| **o).count(),
                        worst[0],
                        worst[1]
                    );
                }
                before = tally.came();
            }
        }
        if line.is_full()
            && full_at.is_none()
            && let Some(from) = flying
        {
            full_at = Some(now - from);
        }
        while let Some(f) = line.next(now) {
            requests.push(Request {
                begins: now + wait,
                bytes: (f.bytes.end - f.bytes.start) as f64,
                came: 0.0,
                what: What::Fetch(f.clone(), f.pieces.start),
            });
        }
    }
    let again: f64 = tally
        .report()
        .split("again ")
        .skip(1)
        .filter_map(|t| {
            t.split(" x ")
                .nth(1)?
                .split(' ')
                .next()?
                .parse::<f64>()
                .ok()
        })
        .sum();
    let opened = is_open.iter().filter(|o| **o).count();
    let lists: usize = kinds
        .iter()
        .zip(&is_open)
        .filter(|k| *k.1)
        .map(|k| k.0.pieces.len())
        .sum();
    let took = minutes * 60.0;
    println!(
        "{count} kinds, {} for {minutes} min at {:.0} Mbit/s: {:.0} km, {} kinds in the 5 x 5, {opened} opened",
        way.name,
        rate / 125_000.0,
        metres / 1000.0,
        seen.len()
    );
    println!(
        "line: {:.0} MB in flight, {:.0} Mbit/s on the mean, {again:.0} MB came twice",
        (tally.came() - bytes_at_start) as f64 / 1e6,
        (tally.came() - bytes_at_start) as f64 * 8.0 / 1e6 / took
    );
    println!(
        "disk: {:.0} of {:.0} MB; memory: {:.0} MB of facts if none closes (1.58 a kind), {:.1} MB of lists",
        shelf
            .all()
            .filter_map(|(id, _)| Some(shelf.find(id)?.1 as f64))
            .sum::<f64>()
            / 1e6,
        shelf.size() as f64 / 1e6,
        opened as f64 * 1.58,
        lists as f64 * 52.0 / 1e6
    );
    let n = [late.near.len(), late.far.len()];
    println!(
        "late within 150 m: {} pieces, half under {:.1} s, 99% under {:.1} s, the last {:.1} s",
        n[0],
        share(&mut late.near, 0.5),
        share(&mut late.near, 0.99),
        share(&mut late.near, 1.0)
    );
    println!(
        "late farther off: {} pieces, half under {:.1} s, 99% under {:.1} s, the last {:.1} s; {} never came in time to be seen",
        n[1],
        share(&mut late.far, 0.5),
        share(&mut late.far, 0.99),
        share(&mut late.far, 1.0),
        late.never
    );
    if design {
        println!(
            "pixels that a shape may be wrong by: half of the time {:.1}, 90% {:.1}, at most {:.1}",
            share(&mut limits, 0.5),
            share(&mut limits, 0.9),
            share(&mut limits, 1.0)
        );
    }
    match full_at {
        Some(t) => println!(
            "limit of the visit: {:?}; from minute {:.0} on nothing may come any more",
            tally.limit(),
            t / 60.0
        ),
        None => println!("limit of the visit: {:?}", tally.limit()),
    }
    let part = |n: u32| 100.0 * n as f64 / late.looks.max(1) as f64;
    println!(
        "time with something wrong by more than 1.7, 5, 20 px: within 150 m {:.1}, {:.1}, {:.1}%; anywhere {:.1}, {:.1}, {:.1}%; in a zone that isn't open {:.1} s",
        part(late.wrong[0][0]),
        part(late.wrong[0][1]),
        part(late.wrong[0][2]),
        part(late.wrong[1][0]),
        part(late.wrong[1][1]),
        part(late.wrong[1][2]),
        late.shut
    );
    Ok(())
}
