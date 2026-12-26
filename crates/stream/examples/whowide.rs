//! whowide <zone files>...: groups whose model's copies span more than 150 m, by why the streamer can't tell how near they are.
use std::collections::BTreeMap;
fn main() {
    for path in std::env::args().skip(1) {
        let f = std::fs::read(&path).unwrap();
        let s = format::Shard::parse(&f).expect("a good shard");
        let costs = stream::Costs::read(&f).expect("its costs");
        let t = &s.tables;
        let mut of: BTreeMap<u32, Vec<&stream::costs::Clump>> = BTreeMap::new();
        costs.clumps.iter().for_each(|c| of.entry(c.curve).or_default().push(c));
        println!("== {path}: {} groups, {} models, {} clumps, {} movers", t.groups.len(), t.models.len(), costs.clumps.len(), s.movers.len());
        let mut sum: BTreeMap<String, (usize, usize)> = BTreeMap::new();
        let mut each: BTreeMap<u16, usize> = BTreeMap::new();
        for (i, g) in t.groups.iter().enumerate() {
            if g.model == 0 { continue }
            let top = t.models[g.model as usize].top == i as u32;
            let list = of.get(&(g.model as u32)).cloned().unwrap_or_default();
            let rides: Vec<_> = list.iter().filter(|c| c.rides > 0).collect();
            let wide = rides.iter().any(|c| { let m = &s.movers[c.rides as usize - 1]; (0..3).any(|k| m.swept_max[k] - m.swept_min[k] > 150.0) });
            let far = { let lo: [f32; 3] = std::array::from_fn(|k| list.iter().map(|c| c.at[k] - c.radius).fold(f32::MAX, f32::min)); let hi: [f32; 3] = std::array::from_fn(|k| list.iter().map(|c| c.at[k] + c.radius).fold(f32::MIN, f32::max)); (0..3).any(|k| hi[k] - lo[k] > 150.0) };
            let why = if top { "the last group, goes by its box" } else if wide { "rides a mover with a way of over 150 m" } else if far { "copies far apart, but goes by the nearest" } else { "neither" };
            let e = sum.entry(why.into()).or_default(); e.0 += 1; e.1 += (g.page_count.max(1)) as usize;
            if wide && !top { *each.entry(g.model).or_default() += 1 }
        }
        for (w, (n, p)) in &sum { println!("  {n:6} groups {p:6} pages: {w}") }
        let mut each: Vec<_> = each.into_iter().collect(); each.sort_by_key(|e| std::cmp::Reverse(e.1));
        let mut by: BTreeMap<Vec<u32>, (usize, usize)> = BTreeMap::new();
        for (m, n) in &each { let mut r: Vec<u32> = of[&(*m as u32)].iter().map(|c| c.rides).collect(); r.sort(); r.dedup(); let e = by.entry(r).or_default(); e.0 += n; e.1 += 1 }
        let mut by: Vec<_> = by.into_iter().collect(); by.sort_by_key(|b| std::cmp::Reverse(b.1.0));
        for (r, (n, m)) in by.iter().take(8) {
            let sw: Vec<String> = r.iter().take(3).map(|&r| if r == 0 { "still".into() } else { let m = &s.movers[r as usize - 1]; format!("{r}: way {:.0?} box {:.0?} from {:.0?}", m.period, [0, 1, 2].map(|k| m.swept_max[k] - m.swept_min[k]), m.swept_min) }).collect();
            println!("     {n} groups of {m} models ride {} movers: {}", r.len(), sw.join("; "));
        }
    }
}
