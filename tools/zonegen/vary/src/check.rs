//! The proof over cooked files that no two zones share anything, with the marks of check.ts.
//!   shaders   no two zones have a shader function of the same structure, nor a group of the same text
//!   pictures  no two zones have a picture tile in common
//!   content   no stretch of 48 bytes that matters turns up in two zones; one in 1,024 is looked up
//!   together  two zones compressed as one save next to nothing

use crate::shaders::name_of;
use crate::{Fallible, mix, read};
use format::{PAGE_SIZE, Segment, Shard, hash16, tag};
use std::collections::HashMap;

const CONTENT: f64 = 0.005;
const TOGETHER: f64 = 0.01;
/// Pairs that are compressed together.
const PAIRS: usize = 24;
const WINDOW: usize = 48;
const DISTINCT: u32 = 12;

type Hash = [u8; 16];

/// Hashes of about one in `one_in` stretches, chosen by what is in them. Dull ones, with few
/// different bytes, are left out.
fn samples(b: &[u8], one_in: u64) -> Vec<u64> {
    const M: u64 = 0x0100_0000_01b3;
    let away = (0..WINDOW).fold(1u64, |a, _| a.wrapping_mul(M));
    let (mut h, mut distinct, mut count) = (0u64, 0u32, [0u16; 256]);
    let mut out = Vec::new();
    for i in 0..b.len() {
        h = h.wrapping_mul(M).wrapping_add(b[i] as u64 + 1);
        count[b[i] as usize] += 1;
        distinct += (count[b[i] as usize] == 1) as u32;
        if i >= WINDOW {
            let o = b[i - WINDOW];
            h = h.wrapping_sub(away.wrapping_mul(o as u64 + 1));
            count[o as usize] -= 1;
            distinct -= (count[o as usize] == 0) as u32;
        }
        if i + 1 >= WINDOW && distinct >= DISTINCT {
            let m = mix(h, 77);
            if m.is_multiple_of(one_in) {
                out.push(m);
            }
        }
    }
    out.sort_unstable();
    out.dedup();
    out
}

/// A shader without its names and numbers: what is left is its steps and their order.
fn shape(code: &str, name: &str) -> Hash {
    let code = code.replace(name, "NAME");
    let (b, mut out) = (code.as_bytes(), String::new());
    let mut i = 0;
    while i < b.len() {
        let c = b[i];
        let digit = |k: usize| b.get(k).is_some_and(u8::is_ascii_digit);
        if digit(i) || c == b'.' && digit(i + 1) {
            let in_name = out.ends_with(|c: char| c.is_ascii_alphanumeric() || c == '_');
            while i < b.len()
                && (b[i].is_ascii_alphanumeric() || b[i] == b'.' || b[i] == b'-' && b[i - 1] == b'e')
            {
                i += 1;
            }
            // `v12` and `v3` are the same, and so are `(-0.5)` and `(0.5)`.
            if !in_name {
                if out.ends_with("(-") {
                    out.pop();
                }
                out.push('#');
            }
            continue;
        }
        if !c.is_ascii_whitespace() {
            out.push(c as char);
        } else if !out.ends_with(' ') {
            out.push(' ');
        }
        i += 1;
    }
    hash16(out.as_bytes())
}

struct Zone {
    name: String,
    /// All segments unzipped but still filtered, and all tables, as check.ts takes them.
    content: Vec<u8>,
    shapes: Vec<(String, Hash)>,
    texts: Vec<Hash>,
    tiles: Vec<Hash>,
}

fn unzip(stored: &[u8], g: &Segment) -> Fallible<Vec<u8>> {
    match g.codec {
        0 => Ok(stored.to_vec()),
        _ => zstd::bulk::decompress(stored, 2 * g.raw as usize + 4096).map_err(|e| e.to_string()),
    }
}

fn load(path: &str) -> Fallible<Zone> {
    let file = read(path)?;
    let bad = |e: format::Error| format!("{path}: {e:?}");
    let s = Shard::parse(&file).map_err(bad)?;
    let mut content = Vec::new();
    for e in s.root.chunks {
        let apart = [tag::GEOM, tag::TEXD, tag::WGSL, tag::SEGS, tag::TSEG, tag::FELD, tag::SOLD];
        if !apart.contains(&e.tag) {
            let at = e.offset.get() as usize;
            content.extend_from_slice(&file[at..at + e.len as usize]);
        }
    }
    for g in s.tables.segments.iter() {
        content.extend_from_slice(&unzip(s.segment_bytes(g).map_err(bad)?, g)?);
    }
    let (materials, spaces) = (s.materials.len() as u32, s.spaces.len() as u32);
    let plants = format::field::Fields::parse(s.fields, materials, spaces).map_err(bad)?;
    if !plants.rows.is_empty() {
        content.extend_from_slice(&plants.unpack_pages(materials, spaces).map_err(bad)?);
        for i in 0..plants.rows.len() {
            // As they are in memory.
            content.extend_from_slice(bytemuck::cast_slice(&plants.unpack_map(i).map_err(bad)?));
        }
    }
    for page in crate::solid::all_pages(s.solid, s.solid_pages)? {
        // Without the empty end of its place in memory.
        let used = page.iter().rposition(|w| *w != 0).map_or(0, |i| i + 1);
        content.extend_from_slice(bytemuck::cast_slice(&page[..used]));
    }
    let mut tiles = Vec::new();
    for g in s.tile_segments {
        let raw = unzip(s.segment_bytes(g).map_err(bad)?, g)?;
        // A tile of one colour, or an empty one, isn't a picture.
        let painted = |t: &&[u8]| t.chunks(16).any(|b| b != &t[..16]);
        tiles.extend(raw.chunks(PAGE_SIZE).filter(painted).map(hash16));
        content.extend_from_slice(&raw);
    }
    let (mut shapes, mut texts) = (Vec::new(), Vec::new());
    for g in s.shader_groups {
        let from = g.wgsl_offset as usize;
        let code = &s.wgsl[from..from + g.wgsl_len as usize];
        texts.push(hash16(code.as_bytes()));
        let own = &s.shader_functions[g.first_function as usize..][..g.function_count as usize];
        // Each function's text goes to the shader whose name it bears.
        let mut mine: Vec<(&str, String)> = own.iter().map(|f| (name_of(f), String::new())).collect();
        for piece in code.split("\nfn ").map(|p| p.trim_start_matches("fn ")) {
            let called = piece.split('(').next().unwrap_or("");
            let plain = called.strip_prefix("surface_").or(called.strip_prefix("move_"));
            let bears =
                |n: &str| plain == Some(n) || called.strip_prefix(n).is_some_and(|c| c.starts_with('_'));
            if let Some(m) = mine.iter_mut().filter(|m| bears(m.0)).max_by_key(|m| m.0.len()) {
                m.1.push_str(piece);
            }
        }
        for (n, text) in mine {
            if text.is_empty() {
                return Err(format!("{path}: no text for shader {n}"));
            }
            shapes.push((n.to_string(), shape(&text, n)));
        }
    }
    let name = std::path::Path::new(path).file_stem().and_then(|s| s.to_str()).unwrap_or(path);
    Ok(Zone { name: name.to_string(), content, shapes, texts, tiles })
}

fn squeeze(bytes: &[u8]) -> Fallible<usize> {
    let mut c = zstd::bulk::Compressor::new(3).map_err(|e| e.to_string())?;
    c.long_distance_matching(true).map_err(|e| e.to_string())?;
    c.window_log(27).map_err(|e| e.to_string())?;
    Ok(c.compress(bytes).map_err(|e| e.to_string())?.len())
}
/// The share that two zones save by being compressed as one.
fn saved(a: &[u8], b: &[u8]) -> Fallible<f64> {
    let apart = (squeeze(a)? + squeeze(b)?) as f64;
    Ok((apart - squeeze(&[a, b].concat())? as f64) / apart)
}

pub fn check(files: &[String], one_in: u64) -> Fallible<()> {
    if files.len() < 2 {
        return Err("it takes two zones".into());
    }
    let mut seen: HashMap<Hash, u32> = HashMap::new();
    let mut stretches: HashMap<u64, u32> = HashMap::new();
    let mut names: Vec<String> = Vec::new();
    let mut faults = Vec::new();
    let (mut shaders, mut tiles, mut bytes, mut pairs) = (0, 0, 0u64, 0);
    let (mut worst, mut most) = ((0.0, String::new()), (0.0, String::new()));
    // The first zone of each source, for the pairs that are most alike.
    let mut first: HashMap<String, Zone> = HashMap::new();
    for (i, path) in files.iter().enumerate() {
        let (z, me) = (load(path)?, i as u32);
        shaders += z.shapes.len();
        tiles += z.tiles.len();
        bytes += z.content.len() as u64;
        let mut look = |key: Hash, what: &str| {
            let who = *seen.entry(key).or_insert(me);
            if who != me {
                faults.push(format!("{what} of {} is also in {}", z.name, names[who as usize]));
            }
        };
        z.shapes.iter().for_each(|(n, k)| look(*k, &format!("shader {n}")));
        z.texts.iter().for_each(|k| look(*k, "a shader group"));
        z.tiles.iter().for_each(|k| look(*k, "a picture tile"));

        let mine = samples(&z.content, one_in);
        let mut from: HashMap<u32, usize> = HashMap::new();
        for q in &mine {
            let who = *stretches.entry(*q).or_insert(me);
            if who != me {
                *from.entry(who).or_default() += 1;
            }
        }
        let share = from.values().sum::<usize>() as f64 / mine.len().max(1) as f64;
        let whose = from.iter().max_by_key(|f| f.1).map_or("", |f| &names[*f.0 as usize]);
        if share > worst.0 {
            worst = (share, format!("{}, mostly with {whose}", z.name));
        }
        if share > CONTENT {
            let much = share * 100.0;
            faults.push(format!("{much:.2}% of {}'s content is in other zones, mostly {whose}", z.name));
        }

        let source = match z.name.rsplit_once('-') {
            Some((source, _)) if z.name.starts_with("var-") => source.to_string(),
            _ => String::new(),
        };
        if let Some(other) = first.get(&source).filter(|_| pairs < PAIRS) {
            let much = saved(&other.content, &z.content)?;
            pairs += 1;
            let who = format!("{} with {}", other.name, z.name);
            if much > TOGETHER {
                faults.push(format!("{who}: compressed together they save {:.2}%", much * 100.0));
            }
            if much > most.0 {
                most = (much, who);
            }
        }
        names.push(z.name.clone());
        first.entry(source).or_insert(z);
    }
    let (content, together) = (worst.0 * 100.0, most.0 * 100.0);
    println!("{} zones, {:.0} MB unpacked", files.len(), bytes as f64 / 1e6);
    println!("shaders    {shaders}, compared by structure");
    println!("pictures   {tiles} tiles");
    println!("content    at worst {content:.3}% is in another zone too ({}); the mark is 0.5%", worst.1);
    println!("together   at most {together:.2}% saved ({}), {pairs} pairs tried; the mark is 1%", most.1);
    if faults.is_empty() {
        println!("PASS: nothing is shared");
        return Ok(());
    }
    faults.iter().take(30).for_each(|f| println!("  {f}"));
    Err(format!("{} faults", faults.len()))
}

/// Which parts of two zones are the same: for finding out what a variant fails to change.
pub fn alike(a: &str, b: &str) -> Fallible<()> {
    let mut lists = Vec::new();
    for path in [a, b] {
        let file = read(path)?;
        let s = Shard::parse(&file).map_err(|e| format!("{path}: {e:?}"))?;
        let mut parts: Vec<(String, Vec<u8>)> = Vec::new();
        for e in s.root.chunks {
            if ![tag::GEOM, tag::TEXD, tag::WGSL, tag::SEGS, tag::TSEG].contains(&e.tag) {
                let at = e.offset.get() as usize;
                parts.push((String::from_utf8_lossy(&e.tag).into(), file[at..at + e.len as usize].to_vec()));
            }
        }
        for g in s.tile_segments {
            parts.push(("tiles".into(), unzip(s.segment_bytes(g).map_err(|e| format!("{e:?}"))?, g)?));
        }
        let pages = s.decode_all_pages().map_err(|e| format!("{e:?}"))?;
        for page in pages.as_chunks::<PAGE_SIZE>().0 {
            let h = *format::Page::header(page).map_err(|e| format!("{e:?}"))?;
            if h.kind != format::page_kind::GEOMETRY {
                parts.push((
                    if h.kind == format::page_kind::NEAR { "near points" } else { "placements" }.into(),
                    page.to_vec(),
                ));
                continue;
            }
            let mut f = Vec::new();
            format::codec::filter_page(page, &mut f);
            let (n, points) = (h.point_count as usize, 1 + h.point_offset as usize);
            parts.push(("clusters".into(), f[1..points].to_vec()));
            const NAMES: [&str; 23] = [
                "x0", "x1", "x2", "y0", "y1", "y2", "z0", "z1", "z2", "target0", "target1", "red", "green",
                "blue", "glow", "normal x", "normal y", "sun", "sky", "u0", "u1", "v0", "v1",
            ];
            for (k, name) in NAMES.iter().enumerate() {
                parts.push((name.to_string(), f[points + k * n..points + (k + 1) * n].to_vec()));
            }
            parts.push(("triangles".into(), f[points + 23 * n..].to_vec()));
        }
        lists.push(parts);
    }
    let known: std::collections::HashSet<u64> = lists[0].iter().flat_map(|p| samples(&p.1, 16)).collect();
    let mut sums: HashMap<&str, (usize, usize)> = HashMap::new();
    for (name, bytes) in &lists[1] {
        let list = samples(bytes, 16);
        let sum = sums.entry(name).or_default();
        sum.0 += list.len();
        sum.1 += list.iter().filter(|q| known.contains(q)).count();
    }
    let all: usize = sums.values().map(|s| s.0).sum();
    let mut rows: Vec<_> = sums.into_iter().filter(|s| s.1.1 > 0).collect();
    rows.sort_by_key(|s| std::cmp::Reverse(s.1.1));
    for (name, (n, same)) in rows {
        println!(
            "{name:12} {:6.2}% of it the same, {:5.2}% of the whole",
            100.0 * same as f64 / n as f64,
            100.0 * same as f64 / all as f64
        );
    }
    Ok(())
}
