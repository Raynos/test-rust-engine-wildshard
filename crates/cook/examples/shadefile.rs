//! shadefile <large file.wshard> <ratios.txt> <name.shade> [<the same zone in another form>, which it is then for]: `Links::dark` for a zone, a line for each model and then for each field.
//! Beside the ratios may lie `<zone>.models.txt`: `<r> <g> <b> <away> <material> <copies> <x> <y> <z> <name>`, a model by the
//! place of one of its copies. It goes before the material's own ratio.
//! A line of the ratios is `<material> <r> <g> <b> <away> <name>`: finished light without sun by finished light with it, on a face that
//! looks at the sun, and the part of that loss which a face turned away from it has. The latter goes into the highest byte.
use format::field::Fields;
use format::types::*;
use format::{BAKED, Page, Shard};
use std::collections::{BTreeMap, BTreeSet};

/// The bytes at a place that the records can be read from.
fn aligned(from: &[u8], room: &mut Vec<u128>) {
    room.resize(from.len().div_ceil(16), 0);
    bytemuck::cast_slice_mut::<u128, u8>(room)[..from.len()].copy_from_slice(from);
}
fn bytes(room: &[u128], len: usize) -> &[u8] {
    &bytemuck::cast_slice::<u128, u8>(room)[..len]
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let file = std::fs::read(&args[0]).expect("file");
    let mut room = Vec::new();
    aligned(&file, &mut room);
    let s = Shard::parse(bytes(&room, file.len())).expect("shard");
    let mut ratio: BTreeMap<u32, [f32; 4]> = BTreeMap::new();
    let text = std::fs::read_to_string(&args[1]).expect("ratios");
    for l in text.lines().filter(|l| !l.trim().is_empty() && !l.starts_with('#')) {
        let w: Vec<&str> = l.split_whitespace().collect();
        let rgb = std::array::from_fn(|i| w[i + 1].parse().expect("a ratio"));
        ratio.insert(w[0].parse().expect("a material's number"), rgb);
    }
    let groups: Vec<_> = s.tables.groups.iter().collect();
    let raw = s.decode_all_pages().expect("pages");
    let mut room = Vec::new();
    aligned(&raw, &mut room);
    let pages = bytes(&room, raw.len()).as_chunks::<{ format::PAGE_SIZE }>().0;
    let n = s.tables.models.len();
    let spot = |p: [f32; 3]| p.map(|v| (v * 50.0).round() as i32);   // 2 cm
    let mut places: BTreeMap<[i32; 3], BTreeSet<usize>> = BTreeMap::new();
    let mut mats = vec![BTreeSet::<u32>::new(); n];
    let (mut unlit, mut shaded) = (vec![false; n], vec![0u32; n]);
    for (page, e) in pages.iter().zip(s.tables.pages.iter()) {
        if e.kind == page_kind::INSTANCES {
            let (runs, rows) = Page::parse_instances(page).expect("copies");
            for r in runs {
                let own = &rows[r.first as usize..][..r.count as usize];
                for i in own {
                    places.entry(spot(i.pos)).or_default().insert(r.model as usize);
                }
                shaded[r.model as usize] += own.iter().filter(|i| i.light[0] < 200).count() as u32;
            }
        }
        if e.kind != page_kind::GEOMETRY {
            continue;
        }
        for c in Page::parse(page).expect("page").clusters {
            let m = groups[c.group as usize].model as usize;
            if m == 0 || m >= n || c.flags as u32 & cluster_flags::UNLIT as u32 == 0 {
                continue;
            }
            unlit[m] = true;
            if c.material as u32 != BAKED as u32 {
                mats[m].insert(c.material as u32);
            }
        }
    }
    let pack = |r: &[f32; 4]| {
        let d = [r[0], r[1], r[2]].map(|v| ((1.0 - v.clamp(0.0, 1.0)) * 255.0).round() as u32);
        let rgb = d[0] | d[1] << 8 | d[2] << 16;
        if rgb == 0 { 0 } else { rgb | ((r[3].clamp(0.0, 1.0) * 255.0).round() as u32) << 24 }
    };
    let mut own: BTreeMap<usize, [f32; 4]> = BTreeMap::new();
    let (mut lost, mut unsure, mut odd) = (0, 0, 0);
    // Ratio, material and the models that stand where the line says. A second line of the same model leaves only those
    // that stand in both places.
    let mut sets: Vec<([f32; 4], u32, &str, BTreeSet<usize>)> = Vec::new();
    let text = std::fs::read_to_string(args[1].replace(".txt", ".models.txt")).unwrap_or_default();
    for l in text.lines().filter(|l| !l.trim().is_empty() && !l.starts_with('#')) {
        let w: Vec<&str> = l.split_whitespace().collect();
        let num = |i: usize| w[i].parse::<f32>().expect("a number");
        let (rgb, material) = ([num(0), num(1), num(2), num(3)], num(4) as u32);
        let at = spot([num(6), num(7), num(8)]);
        let mut found = BTreeSet::new();
        for k in 0..27 {
            let near = [at[0] + k % 3 - 1, at[1] + k / 3 % 3 - 1, at[2] + k / 9 - 1];
            found.extend(places.get(&near).into_iter().flatten().filter(|m| mats[**m].contains(&material)));
        }
        if let Some(last) = sets.last_mut()
            && (last.0, last.1, last.2) == (rgb, material, w[5])
            && !last.3.is_disjoint(&found)
        {
            last.3 = &last.3 & &found;
            continue;
        }
        sets.push((rgb, material, w[5], found));
    }
    // Who is sure of its model has the last word.
    sets.sort_by_key(|s| std::cmp::Reverse(s.3.len()));
    let lines = sets.len();
    for (rgb, _, _, found) in &sets {
        lost += u32::from(found.is_empty());
        unsure += u32::from(found.len() > 1);
        for m in found {
            let old = own.insert(*m, *rgb);
            odd += u32::from(found.len() == 1 && old.is_some_and(|o| (0..4).any(|i| (o[i] - rgb[i]).abs() > 0.03)));
        }
    }
    let guessed = |m: &usize| !own.contains_key(m);
    let left: u32 = (0..n).filter(|m| unlit[*m] && guessed(m)).map(|m| shaded[m]).sum();
    let (mut out, mut set, mut stay, mut several, mut unknown) = (Vec::new(), 0, 0, 0, 0);
    for m in 0..n {
        let mut dark = 0;
        if unlit[m] {
            let known = mats[m].iter().next().and_then(|k| ratio.get(k));
            if mats[m].len() > 1 {
                several += shaded[m];
            } else if let Some(r) = own.get(&m).or(known) {
                dark = pack(r);
            } else {
                unknown += shaded[m];
            }
            *(if dark == 0 { &mut stay } else { &mut set }) += shaded[m];
        }
        out.push(dark);
    }
    let (materials, spaces) = (s.materials.len() as u32, s.spaces.len() as u32);
    let fields = Fields::parse(s.fields, materials, spaces).expect("fields");
    out.extend(fields.rows.iter().map(|f| ratio.get(&f.material).map_or(0, pack)));
    let mut by: BTreeMap<u32, [u32; 2]> = BTreeMap::new();
    for m in (0..n).filter(|m| unlit[*m] && !own.contains_key(m)) {
        for k in &mats[m] {
            let e = by.entry(*k).or_default();
            *e = [e[0] + 1, e[1] + shaded[m]];
        }
    }
    let by: Vec<String> = by.iter().filter(|b| b.1[1] > 0).map(|(k, v)| format!("{k}: {} models {} shaded {:?}", v[0], v[1], ratio.get(k))).collect();
    println!("  by material: {by:?}");
    println!("  by place: {lines} sets, {} models found, {lost} sets without one, {unsure} with several, {odd} that changed a ratio; {left} copies in shade go by their material", own.len());
    let own: Vec<String> = out[n..].iter().map(|d| format!("{d:06x}")).collect();
    // The same zone in another form has the same models in the same order, but other bytes.
    let named = args.get(3).map_or_else(|| file.clone(), |p| std::fs::read(p).expect("the other form"));
    let of: String = format::hash16(&named).iter().map(|b| format!("{b:02x}")).collect();
    let text: String = [of + "\n"].into_iter().chain(out.iter().map(|d| format!("{d:x}\n"))).collect();
    std::fs::write(&args[2], text).expect("written");
    println!(
        "{}: {n} models, {} with finished light; copies in shade (sun under 200 of 255): {set} get darker, {stay} stay, of those {several} of several materials and {unknown} of unknown ones; fields {own:?}",
        args[0].rsplit('/').next().unwrap(),
        unlit.iter().filter(|u| **u).count()
    );
}
