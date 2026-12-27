//! Jumps to and fro in real zones, with every size of the page's store, and says what still lacks its near pages once one stands:
//! those are drawn in the painted look, and nobody may ever be left with that. Needs no graphics card.
//!
//! `jumps [--stores 49152,8192] [--stand seconds] [--at "x,y,z,tx,ty,tz;…"] <file.wshard>...`
//!
//! It stands at each place in turn (without `--at` at four corners of a square round the middle, five jumps), then for 40 s, then
//! 1.5 m aside, and back. Prints for each: groups in view without near pages, the detail, pages needed. It fails if anybody
//! lacks them and nobody asks. Where a store is smaller than a zone's coarsest shape, some stay queued: that is only told.
//! A file in the form that is published has to go through `cook back` first.

use stream::sim::{flight::Rig, host::Net, model::World};
use stream::{Config, Fill, WorldPos, check, real::RealZone};

/// The sizes in crates/gpu/src/rows.rs, and what Low takes on an iPhone.
const STORES: &str = "49152,32000,24000,16384,12288,8192";
const CORNERS: &str = "-120,6,-120,0,4,0;120,6,120,0,4,0;-120,6,120,0,4,0;120,6,-120,0,4,0;-120,6,-120,0,4,0";

/// As the page sets it up: crates/client/src/steering.rs.
fn config(slots: u32) -> Config {
    let phone = slots <= 16_384;
    Config {
        page_slots: slots,
        page_limit: slots / 100 * if slots <= 24_000 { 95 } else { 85 },
        tile_slots: if phone { 6_144 } else { 16_384 },
        tile_limit: if phone { 5_830 } else { 13_900 },
        rows: (slots as f32 / 25.0).min(1330.0),
        aspect: 1.777,
        view_tris: if phone { 11_324_620.0 } else { 33_973_862.0 },
        seen_tris: if phone { 2_398_617.0 } else { 12_150_000.0 },
        entries: 172_032,
        tex_chunks: 98_304,
        lists_drop: true,
        view_first: true,
        winners: false,
        back_px_per_s: 0.8,
        fill_gaps: if slots > 24_000 { Fill::InTurns } else { Fill::AtRest },
        timeout_s: f64::INFINITY,
        ..Config::laptop()
    }
}

/// Whether nobody was left without asking.
fn zone(path: &str, stores: &str, stand: u32, at: Option<&str>) -> Result<bool, String> {
    let bad = |e: &dyn std::fmt::Debug| format!("{path}: {e:?}");
    let raw = std::fs::read(path).map_err(|e| bad(&e))?;
    let shard = format::Shard::parse(&raw).map_err(|e| format!("{path}: {e:?}. A published file has to go through `cook back` first"))?;
    let real = RealZone::read(&raw).map_err(|e| bad(&e))?;
    let costs = stream::Costs::read(&raw)?;
    let stands = stream::nearest::Stands::of(&shard, &costs);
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
    for slots in stores.split(',') {
        let slots = slots.parse().map_err(|e| bad(&e))?;
        let mut rig = Rig::new(config(slots), Net { segment: 1, ..Net::local() }, &world, 7);
        rig.host.near_pages = vec![near.clone()];
        rig.step = 1.0 / 60.0;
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
            told.push(format!(
                "{}{} at {:.2}, {} pages",
                if nobody + others + lost > 0 { format!("NOBODY ASKS for {}", nobody + others + lost) } else { "0".to_owned() },
                if queued + coming > 0 { format!(", {} waiting", queued + coming) } else { String::new() },
                s.quality,
                s.pages_needed
            ));
        }
        println!("{path}, store {slots}: {}", told.join(" | "));
    }
    Ok(good)
}

fn main() {
    let mut args = std::env::args().skip(1);
    let (mut stores, mut stand, mut at, mut files) = (STORES.to_owned(), 8, None, Vec::new());
    while let Some(a) = args.next() {
        match a.as_str() {
            "--stores" => stores = args.next().expect("--stores a,b"),
            "--stand" => stand = args.next().and_then(|n| n.parse().ok()).expect("--stand seconds"),
            "--at" => at = Some(args.next().expect("--at x,y,z,tx,ty,tz")),
            _ => files.push(a),
        }
    }
    let mut good = !files.is_empty();
    for f in &files {
        good &= zone(f, &stores, stand, at.as_deref()).unwrap_or_else(|e| {
            eprintln!("{e}");
            false
        });
    }
    println!("{}", if good { "all who lack near pages are being served" } else { "FAILED" });
    std::process::exit(i32::from(!good));
}
