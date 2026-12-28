//! Jumps to and fro in real zones, with every size of the page's store, and says what still lacks its near pages once one stands:
//! those are drawn in the painted look, and nobody may ever be left with that. Needs no graphics card.
//!
//! `jumps [--pools large,middle,small,phone,iphone] [--stand seconds] [--at "x,y,z,tx,ty,tz;…"] <file.wshard>...`
//!
//! It stands at each place in turn (without `--at` at four corners of a square round the middle, five jumps), then for 40 s, then
//! 1.5 m aside, and back. Prints for each: groups in view without near pages, the detail, pages and tiles needed, and what is
//! still queued. It fails if anybody lacks near pages and nobody asks, and if after those 40 s anything is still queued that
//! the brain doesn't know to be without room. The names of the pools are the page's own, and it is set up as there.
//! A file in the form that is published has to go through `cook back` first.

use client::{needs, share::Share, steering, zone::Zone};
use stream::sim::{flight::Rig, host::Net, model::World};
use stream::{WorldPos, check, real::RealZone};

const CORNERS: &str = "-120,6,-120,0,4,0;120,6,120,0,4,0;-120,6,120,0,4,0;120,6,-120,0,4,0;-120,6,-120,0,4,0";

/// Whether nobody was left without asking.
fn zone(path: &str, pools: &str, stand: u32, at: Option<&str>) -> Result<bool, String> {
    let bad = |e: &dyn std::fmt::Debug| format!("{path}: {e:?}");
    let raw = std::fs::read(path).map_err(|e| bad(&e))?;
    let shard = format::Shard::parse(&raw).map_err(|e| format!("{path}: {e:?}. A published file has to go through `cook back` first"))?;
    let real = RealZone::read(&raw).map_err(|e| bad(&e))?;
    let costs = stream::Costs::read(&raw)?;
    let stands = stream::nearest::Stands::of(&shard, &costs, &|_, _| None);
    let needs = needs::of(&Zone::open(Box::new(raw.clone()), None)?.1);
    let near: Vec<u32> = shard.tables.pages.iter().map(|e| e.near_page).collect();
    let up = if at.is_some() { 0.0 } else { real.ground };
    let mut views = Vec::new();
    for v in at.unwrap_or(CORNERS).split(';') {
        let n: Vec<f32> = v.split(',').map(str::parse).collect::<Result<_, _>>().map_err(|e| bad(&e))?;
        let n: [f32; 6] = n.try_into().map_err(|_| format!("'{v}' isn't six numbers"))?;
        views.push([n[0], n[1] + up, n[2], n[3], n[4] + up, n[5]]);
    }
    let world = World::from_layout(vec![real], &[0]);
    let mut good = true;
    for name in pools.split(',') {
        let sizes = Share::asked(name)?.sizes();
        let mut config = steering::config(&sizes, 0, 1.0, (0.8, true));
        (config.rows, config.aspect) = (steering::rows(f32::INFINITY, sizes.rows()), 1.777);
        let mut rig = Rig::new(config, Net { segment: 1, ..Net::local() }, &world, 7);
        rig.host.near_pages = vec![near.clone()];
        rig.step = 1.0 / 60.0;
        // What the page knows of a kind before its file is open.
        rig.brain.is_too_large(0, steering::is_too_large(&needs, rig.brain.cfg.page_limit));
        rig.brain.gives_way(steering::far_first(steering::wants_all_pages(&needs)));
        rig.brain.set_costs(0, costs.clone());
        rig.brain.set_stands(0, stands.clone());
        let mut told = Vec::new();
        let last = *views.last().ok_or("no place to stand")?;
        let walk = views.iter().map(|v| (*v, 0.0, stand, true)).chain([(last, 0.0, 40, false), (last, 1.5, 5, false), (last, 0.0, 5, false)]);
        for (v, aside, seconds, jump) in walk {
            let d: [f32; 3] = std::array::from_fn(|k| v[k + 3] - v[k]);
            let l = d.iter().map(|x| x * x).sum::<f32>().sqrt().max(1.0e-6);
            for f in 0..seconds * 60 {
                rig.brain.look(d.map(|x| x / l));
                rig.frame(WorldPos::new(0, 0, [v[0] + aside, v[1], v[2]]), [0.0; 3], jump && f == 0, &mut |work| work());
            }
            let [seen, _] = check::near_why(&rig.brain);
            let [nobody, others, queued, coming, lost] = seen;
            good &= nobody + others + lost == 0;
            let s = &rig.brain.stats;
            // Whoever has stood for 40 s has everything that will ever come.
            let stays = if seconds == 40 { (s.queued + s.in_flight).saturating_sub(s.no_room + s.lost_queued) } else { 0 };
            good &= stays == 0;
            told.push(format!(
                "{}{} at {:.2}, {} pages, {} tiles{}{}",
                if nobody + others + lost > 0 { format!("NOBODY ASKS for {}", nobody + others + lost) } else { "0".to_owned() },
                if queued + coming > 0 { format!(", {} waiting", queued + coming) } else { String::new() },
                s.quality,
                s.pages_needed,
                s.tiles_needed,
                if s.queued + s.in_flight > 0 { format!(", queued {} with {} under way, no room {}", s.queued, s.in_flight, s.no_room) } else { String::new() },
                if stays > 0 { format!(", {stays} STAY QUEUED") } else { String::new() }
            ));
        }
        println!("{path}, {name}: {}", told.join(" | "));
    }
    Ok(good)
}

fn main() {
    let mut args = std::env::args().skip(1);
    let (mut pools, mut stand, mut at, mut files) = ("large,middle,small,phone,iphone".to_owned(), 8, None, Vec::new());
    while let Some(a) = args.next() {
        match a.as_str() {
            "--pools" => pools = args.next().expect("--pools large,iphone"),
            "--stand" => stand = args.next().and_then(|n| n.parse().ok()).expect("--stand seconds"),
            "--at" => at = Some(args.next().expect("--at x,y,z,tx,ty,tz")),
            _ => files.push(a),
        }
    }
    let mut good = !files.is_empty();
    for f in &files {
        good &= zone(f, &pools, stand, at.as_deref()).unwrap_or_else(|e| {
            eprintln!("{e}");
            false
        });
    }
    println!("{}", if good { "all who lack near pages are being served" } else { "FAILED" });
    std::process::exit(i32::from(!good));
}
