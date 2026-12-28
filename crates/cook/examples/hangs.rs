//! `hangs <zone.wshard> [pack.wspack]`: how many models a zone brings, how many places its own groups have for them to hang
//! from, and how many rows of the page's table of parts they take, by the names in the pack.
use format::{Shard, group_flags};
use std::collections::{BTreeMap, HashMap};
const PLACES: usize = stream::meta::MAX_KIDS - 2;
fn kind(name: &str) -> String {
    let words = name.split(' ').map(|w| if w.chars().any(|c| c.is_ascii_digit()) { "N" } else { w });
    let mut out: Vec<&str> = vec![];
    for w in words { if w != "N" || out.last() != Some(&"N") { out.push(w); } }
    out.join(" ")
}
fn main() {
    let a: Vec<String> = std::env::args().skip(1).collect();
    let file = std::fs::read(&a[0]).expect("the zone file");
    let old = if Shard::parse(&file).is_ok() { file } else { cook::back::back(&file).expect("a zone file") };
    let s = Shard::parse(&old).expect("a shard");
    let t = &s.tables;
    // The zone's own groups by their error, each step twice as coarse.
    let (mut by, mut own) = (BTreeMap::<i32, [usize; 3]>::new(), 0);
    let mut rows = vec![0usize; t.models.len()];
    let mut tris = vec![0usize; t.models.len()];
    for g in t.groups.iter() {
        if g.model != 0 { rows[g.model as usize] += g.page_count as usize; tris[g.model as usize] += 1; continue; }
        if g.flags & group_flags::BATCH != 0 { continue; }
        own += 1;
        let e = by.entry(if g.error < 100.0 { g.error.max(1e-3).log2().floor() as i32 } else { 99 }).or_default();
        let kids = t.children(g).len();
        *e = [e[0] + 1, e[1] + kids, e[2] + PLACES.saturating_sub(kids)];
    }
    println!("{}: {} models, {} rows of parts, {own} groups of its own", a[0], t.models.len() - 1, rows.iter().sum::<usize>());
    for (e, [n, kids, free]) in by.iter().rev() { println!("  error from {:>8.3} m: {n:>5} groups, {kids:>6} places taken, {free:>6} free", 2f32.powi(*e)); }
    let Some(pack) = a.get(1) else { return };
    let pack = cook::wspack::Pack::read(&std::fs::read(pack).expect("the pack")).expect("a pack");
    let names: HashMap<u32, &str> = pack.json.meshes.iter().map(|m| (format::name_hash(&m.name), &m.name[..])).collect();
    let mut kinds = BTreeMap::<String, [usize; 3]>::new();
    for (i, m) in t.models.iter().enumerate().skip(1) {
        let e = kinds.entry(kind(names.get(&m.name).copied().unwrap_or("?"))).or_default();
        *e = [e[0] + 1, e[1] + rows[i], e[2] + tris[i]];
    }
    let mut kinds: Vec<_> = kinds.into_iter().collect();
    kinds.sort_by_key(|k| std::cmp::Reverse(k.1[1]));
    for (k, [n, r, g]) in kinds.iter().take(40) { println!("  {r:>6} rows, {n:>5} models, {g:>6} groups: {k}"); }
}
