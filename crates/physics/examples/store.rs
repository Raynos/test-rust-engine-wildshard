//! Whether the ground is there in time for one who walks: goes along ways as the page does it, asks for solid pages in the page's order
//! and lets each come some pictures later. store FILE.wshard WAYS METRES-AHEAD... WAYS: a name and places "x,y,z" in each line.
use format::solid::SLOT;
use glam::Vec3;
use physics::{Ask, Near, Touch, Walker};

#[path = "zone/mod.rs"]
#[allow(dead_code)]
mod zone;

const DT: f32 = 1.0 / 60.0;
/// Pictures until a page has come from the disk.
const LATE: usize = 4;
/// Pictures that one stands at the beginning, so that all that is wanted there has come.
const STANDS: usize = 2400;
/// Metres a second.
const RUNS: f32 = 8.0;
const CELL: f32 = format::GROUND_CELL;

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let file = zone::Zone::open(&args[0]);
    let solid = file.solid();
    let all: Vec<Box<[u32; SLOT]>> = (file.pages.iter().enumerate())
        .map(|(i, stored)| {
            let mut page = Box::new([0u32; SLOT]);
            solid.unpack(i, stored, &mut page).expect("a page");
            page
        })
        .collect();
    let text = std::fs::read_to_string(&args[1]).expect("the ways");
    let ways: Vec<Vec<Vec3>> = text
        .lines()
        .map(|l| l.split_whitespace().skip(1).map(Vec3::from_iter_of).collect())
        .collect();
    println!("{}: {} solid pages, {} ways", args[0].rsplit('/').next().unwrap(), solid.pages.len(), ways.len());
    let mut near: Vec<Near> = (0..9).map(|i| Near { zone: i, at: Vec3::new((i % 3) as f32 - 1.0, 0.0, (i / 3) as f32 - 1.0) * CELL }).collect();
    near.sort_by(|a, b| a.at.length_squared().total_cmp(&b.at.length_squared()));
    let own = near[0].zone;
    let stops: u32 = std::env::var("STOPS").map_or(0, |s| s.parse().expect("pictures"));
    for round in args[2..].iter().map(|m| m.parse::<f32>().expect("metres")) {
        let (mut frames, mut waits, mut came, mut worst, mut held) = (0u32, 0u32, 0u64, 0u32, 0u32);
        let (mut short, mut bad) = (0, Vec::new());
        for way in &ways {
            let mut touch = Box::new(Touch::new());
            let mut under: std::collections::VecDeque<(usize, Ask)> = Default::default();
            let (mut at, mut leg, mut frame, mut stood, mut still, mut rests) = (way[0], 1, 0usize, 0u32, 0u32, 0u32);
            while leg < way.len() && stood < 600 {
                frame += 1;
                while under.front().is_some_and(|u| u.0 <= frame) {
                    match under.pop_front().unwrap().1 {
                        Ask::Tables { zone } if zone == own => touch.put_tables(zone, file.tables()),
                        // A neighbour without solid shapes.
                        Ask::Tables { zone } => touch.put_tables(zone, &[]),
                        Ask::Page { zone, page } => {
                            came += 1;
                            touch.fill_page(zone, page, Some(|to: &mut [u32]| to[..SLOT].copy_from_slice(&all[page as usize][..])));
                        }
                    }
                }
                let w = Walker::new(at + Vec3::Y * physics::EYES, Vec3::ZERO);
                let (here, wide, down) = w.needs();
                let misses = !touch.ready(&near, here, wide, down);
                let to = way[leg] - at;
                let mut asks = [Ask::Tables { zone: 0 }; 16];
                let most = if misses { 16 } else { 6usize };
                let asks = &mut asks[..most.saturating_sub(under.len())];
                let mut n = if misses { touch.plan_here(&near, here, wide, down, asks) } else { 0 };
                if n == 0 {
                    n = touch.plan_round(&near, here, to.normalize_or_zero() * RUNS, round, asks);
                }
                under.extend(asks[..n].iter().map(|a| (frame + LATE, *a)));
                let counts = frame > STANDS;
                frames += u32::from(counts);
                if misses {
                    (waits, stood) = (waits + u32::from(counts), stood + 1);
                    still = still.max(stood);
                    continue;
                }
                stood = 0;
                if frame > STANDS {
                    at += to.clamp_length_max(RUNS * DT);
                    if way[leg].distance(at) < 0.05 {
                        // STOPS=1200: so many pictures at each place, until the store is full there too.
                        rests += 1;
                        if rests > stops {
                            (leg, rests) = (leg + 1, 0);
                        }
                    }
                }
            }
            worst = worst.max(still);
            if stood >= 600 {
                held += 1;
                bad.push(at);
            }
            short += touch.stats().short;
        }
        println!("  {round} m ahead: {frames} pictures, in {waits} the ground was missing, {worst} in a row at most; {held} ways ended for good; {came} pages loaded, {short} found no room; {bad:.1?}");
    }
}

trait FromWord {
    fn from_iter_of(w: &str) -> Vec3;
}
impl FromWord for Vec3 {
    fn from_iter_of(w: &str) -> Vec3 {
        Vec3::from_slice(&w.split(',').map(|n| n.parse().expect("x,y,z")).collect::<Vec<f32>>())
    }
}
