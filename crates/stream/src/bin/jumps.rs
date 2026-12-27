//! Jumps to and fro in real zones, with every size of the page's store, and says what still lacks its near pages once one stands:
//! those are drawn in the painted look, and nobody may ever be left with that. Needs no graphics card.
//!
//! `jumps [--stores 49152:16384,8192:3072] [--stand seconds] [--at "x,y,z,tx,ty,tz;…"] <file.wshard>...`
//!
//! It stands at each place in turn (without `--at` at four corners of a square round the middle, five jumps), then for 40 s, then
//! 1.5 m aside, and back. Prints for each: groups in view without near pages, the detail, pages and tiles needed, and what is
//! still queued. It fails if anybody lacks near pages and nobody asks, and if after those 40 s anything is still queued that
//! the brain doesn't know to be without room, but for what `KNOWN` names. A store is pages:tiles.
//! A file in the form that is published has to go through `cook back` first.

use stream::sim::{flight::Rig, host::Net, model::World};
use stream::{Config, Fill, WorldPos, check, real::RealZone};

/// The sizes in crates/gpu/src/rows.rs, 13,312 tiles for computers, and what Low takes on an iPhone.
const STORES: &str = "49152:16384,49152:13312,32000:12288,24000:8192,16384:6144,12288:6144,8192:3072";
/// File, pages of the store, and how many stay queued there at most: Sky Reach needs 9,167 pages at its coarsest, and an iPhone has
/// 8,192. The same in release 49. It goes once that zone is cooked leaner: nothing else may be added here.
const KNOWN: &[(&str, u32, u32)] = &[("sky-reach.wshard", 8_192, 448)];
const CORNERS: &str = "-120,6,-120,0,4,0;120,6,120,0,4,0;-120,6,120,0,4,0;120,6,-120,0,4,0;-120,6,-120,0,4,0";

/// As the page sets it up: crates/client/src/steering.rs.
fn config(slots: u32, tiles: u32) -> Config {
    let phone = slots <= 16_384;
    let share = |n: u32| n / 100 * if slots <= 24_000 { 95 } else { 85 };
    // Mi of the triangle list.
    let list = match slots {
        49_152.. => 39.0,
        32_000.. => 24.0,
        24_000.. => 14.0,
        16_384.. => 10.5,
        _ => 8.0,
    };
    Config {
        page_slots: slots,
        page_limit: share(slots),
        tile_slots: tiles,
        tile_limit: share(tiles),
        rows: (slots as f32 / 25.0).min(1330.0),
        aspect: 1.777,
        view_tris: if phone { 11_324_620.0 } else { 33_973_862.0 },
        seen_tris: 0.9 * (list * 1_048_576.0 / 3.0 - 131_072.0),
        entries: if phone { 57_344 } else { 172_032 },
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
    let stands = stream::nearest::Stands::of(&shard, &costs, &|_, _| None);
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
    for store in stores.split(',') {
        let (slots, tiles) = store.split_once(':').ok_or_else(|| format!("'{store}' isn't pages:tiles"))?;
        let mut rig = Rig::new(config(slots.parse().map_err(|e| bad(&e))?, tiles.parse().map_err(|e| bad(&e))?), Net { segment: 1, ..Net::local() }, &world, 7);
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
            // Whoever has stood for 40 s has everything that will ever come.
            let known = KNOWN.iter().any(|&(file, pages, most)| path.ends_with(file) && rig.brain.cfg.page_slots == pages && s.queued + s.in_flight <= most);
            let stays = if seconds == 40 { (s.queued + s.in_flight).saturating_sub(s.no_room + s.lost_queued) } else { 0 };
            good &= stays == 0 || known;
            told.push(format!(
                "{}{} at {:.2}, {} pages, {} tiles{}{}",
                if nobody + others + lost > 0 { format!("NOBODY ASKS for {}", nobody + others + lost) } else { "0".to_owned() },
                if queued + coming > 0 { format!(", {} waiting", queued + coming) } else { String::new() },
                s.quality,
                s.pages_needed,
                s.tiles_needed,
                if s.queued + s.in_flight > 0 { format!(", queued {} with {} under way, no room {}", s.queued, s.in_flight, s.no_room) } else { String::new() },
                if stays > 0 { format!(", {stays} {}", if known { "stay queued, which is known" } else { "STAY QUEUED" }) } else { String::new() }
            ));
        }
        println!("{path}, store {store}: {}", told.join(" | "));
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
