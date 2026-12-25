//! `onlylook OLD NEW SHADER...`: whether two files of one zone differ only in how some shaders draw. Two files of the cook, or
//! two that a page loads. Ends with 0 only if
//! - every shape, model step, place, solid page, field of plants, light, ride and point of the ground is the same, byte for byte;
//! - no shader but the named ones has another text, and no material another record, but for the named shaders' pictures;
//! - every picture of old is there again. Those that aren't the same are named, with how many of their tiles differ: a person
//!   has to judge them.
//!
//! Numbers of pictures and shaders and places in the file may move, so those are followed to what they stand for.
use bytemuck::bytes_of;
use format::group::Group;
use format::read::Things;
use format::zone::{NO_NEAR, TILES, Unpacker, ZoneFile, packing};
use format::{NONE, PAGE_SIZE, Shard, tag};
use std::collections::BTreeMap;

type Error = Box<dyn std::error::Error>;

/// What both kinds of file have, with everything that isn't look as named bytes.
struct Zone<'a> {
    things: Things<'a>,
    tiles: Vec<u8>,
    ground: Option<format::types::Ground>,
    fixed: Vec<(String, Vec<u8>)>,
    /// Every group of a file for pages with its near part, opened: packed, they also say which pictures they wear.
    groups: Vec<(u8, Group, Option<Group>)>,
}

/// A shader's text without its remarks, which draw nothing. Those between `/*` and `*/` may lie in each other.
fn plain(text: &str) -> String {
    let (mut out, mut rest, mut deep) = (String::new(), text, 0);
    while let Some(c) = rest.chars().next() {
        if rest.starts_with("/*") {
            deep += 1;
            rest = &rest[2..];
        } else if deep > 0 && rest.starts_with("*/") {
            deep -= 1;
            rest = &rest[2..];
        } else if deep == 0 && rest.starts_with("//") {
            rest = &rest[rest.find('\n').unwrap_or(rest.len())..];
        } else {
            if deep == 0 {
                out.push(c);
            }
            rest = &rest[c.len_utf8()..];
        }
    }
    out
}

/// Every function, constant and struct of a shader's text by its name. What is outside of them is under "".
fn blocks(text: &str) -> BTreeMap<String, String> {
    let mut out: BTreeMap<String, String> = BTreeMap::new();
    let (mut name, mut deep) = (String::new(), 0i32);
    for line in text.lines() {
        if deep == 0 {
            let mut words = line
                .split(|c: char| !c.is_ascii_alphanumeric() && c != '_')
                .filter(|w| !w.is_empty());
            name = match words
                .find(|w| ["fn", "struct", "const", "var", "override", "alias"].contains(w))
            {
                Some(_) => words
                    .find(|w| !["private", "workgroup", "uniform", "storage", "read"].contains(w))
                    .unwrap_or("")
                    .into(),
                None => String::new(),
            };
        }
        for c in line.chars() {
            deep += i32::from(c == '{') - i32::from(c == '}');
        }
        let to = out.entry(name.clone()).or_default();
        to.push_str(line);
        to.push('\n');
    }
    out
}

fn large<'a>(s: &Shard<'a>) -> Result<Zone<'a>, Error> {
    let mut fixed = vec![];
    let look = [
        tag::MATL,
        tag::SHDR,
        tag::SHFN,
        tag::WGSL,
        tag::TEXT,
        tag::TMIP,
        tag::TSEG,
        tag::TEXD,
        tag::GRND,
    ];
    for c in s.root.chunks.iter().filter(|c| !look.contains(&c.tag)) {
        let name = format!("{} {}", String::from_utf8_lossy(&c.tag), c.part);
        let mut b = s.bytes[c.offset.get() as usize..][..c.len as usize].to_vec();
        if c.tag == tag::SEGS {
            // Where they lie may move.
            for g in bytemuck::cast_slice_mut::<u8, format::types::Segment>(&mut b) {
                g.offset = Default::default();
            }
        }
        fixed.push((name, b));
    }
    let h = s.root.header;
    fixed.push((
        "head: bounds, ground, counts".into(),
        format!(
            "{:?} {:?} {} {} {} {}",
            h.bounds_min, h.bounds_max, h.ground, h.page_count, h.model_count, h.flags
        )
        .into_bytes(),
    ));
    Ok(Zone {
        things: s.things,
        tiles: s.decode_all_tiles()?,
        ground: s.things.ground.copied(),
        fixed,
        groups: vec![],
    })
}

fn small<'a>(z: &'a ZoneFile<'_>) -> Result<Zone<'a>, Error> {
    let p = z.parts()?;
    let mut fixed: Vec<(String, Vec<u8>)> = vec![];
    for step in 0..format::zone::STEPS {
        let mut records = vec![];
        for g in p.groups.iter().filter(|g| g.record.step == step) {
            records.extend(bytes_of(&g.record));
            records.extend(bytemuck::cast_slice::<u16, u8>(&g.parents));
        }
        fixed.push((format!("records of step {step}"), records));
    }
    fixed.push((
        "solid pages".into(),
        p.solids
            .iter()
            .flat_map(|k| [&[k.packing][..], &k.stored].concat())
            .collect(),
    ));
    fixed.push(("tables of what is solid".into(), z.solid_bytes()?.to_vec()));
    fixed.push(("models".into(), bytemuck::cast_slice(z.models()?).to_vec()));
    fixed.push((
        "where copies stand".into(),
        bytemuck::cast_slice(z.reaches()?).to_vec(),
    ));
    fixed.push((
        "roots of models".into(),
        bytemuck::cast_slice(z.roots()?).to_vec(),
    ));
    fixed.push(("fields of plants".into(), p.fields));
    fixed.push(("how pages are made".into(), p.pages.1));
    fixed.push(("far shape".into(), bytes_of(&z.look.far).to_vec()));
    fixed.push(("first space".into(), bytes_of(&z.look.space).to_vec()));
    let t = z.things()?;
    let mut tiles = vec![];
    let mut u = Unpacker::default();
    for i in 0..z.entries(TILES).map_or(0, |l| l.len()) {
        tiles.extend(z.pack(TILES, i, &mut u)?);
    }
    let (mut groups, mut placed) = (vec![], vec![]);
    for (i, g) in p.groups.iter().enumerate() {
        // Placements of copies are packs of their own kind, that say nothing of pictures.
        if matches!(g.base.packing, packing::PLAIN | packing::ZSTD) {
            let line = z.group(i as u32, false, &mut u)?;
            if line.first().is_none_or(|kind| *kind > 1) {
                placed.extend((i as u32).to_le_bytes());
                placed.extend(line);
                continue;
            }
        }
        let (mut base, mut near) = (Group::default(), None);
        z.read_group(i as u32, None, &mut u, &mut base)?;
        if g.record.near != NO_NEAR {
            let mut to = Group::default();
            z.read_group(i as u32, Some(&base), &mut u, &mut to)?;
            near = Some(to);
        }
        groups.push((g.record.step, base, near));
    }
    fixed.push(("placements of copies".into(), placed));
    macro_rules! list { ($($f:ident)*) => { $( fixed.push((stringify!($f).into(), bytemuck::cast_slice(t.$f).to_vec())); )* } }
    list!(spaces openings movers clip_keys lights live spawns rides routes route_points grades);
    let h = z.front.head;
    fixed.push((
        "head: bounds, ground, counts".into(),
        format!(
            "{:?} {:?} {} {} {} {} {}",
            h.bounds_min, h.bounds_max, h.ground, h.groups, h.near_parts, h.models, h.solid_pages
        )
        .into_bytes(),
    ));
    Ok(Zone {
        ground: Some(z.look.ground),
        things: t,
        tiles,
        fixed,
        groups,
    })
}

/// The texels of one mip as they are stored, with the edge around them.
fn mip(z: &Zone<'_>, m: &format::types::TextureMip) -> Result<Vec<u8>, Error> {
    let tile = |n: u32| {
        z.tiles
            .get(n as usize * PAGE_SIZE..)
            .and_then(|t| t.get(..PAGE_SIZE))
            .ok_or("a tile that isn't there")
    };
    let whole = m.x == 4 && m.y == 4 && (m.width > 56 || m.height > 56);
    let mut out = vec![];
    for n in 0..m.tiles_x as u32 * m.tiles_y as u32 {
        let t = tile(m.first_tile + n)?;
        if whole {
            out.extend(t);
            continue;
        }
        let (x0, y0) = ((m.x as usize - 4) / 4, (m.y as usize - 4) / 4);
        let (x1, y1) = (
            (m.x + m.width + 4).div_ceil(4) as usize,
            (m.y + m.height + 4).div_ceil(4) as usize,
        );
        for y in y0..y1.min(32) {
            out.extend(&t[(y * 32 + x0) * 16..(y * 32 + x1.min(32)) * 16]);
        }
    }
    Ok(out)
}

fn check(old: &Zone<'_>, new: &Zone<'_>, named: &[String]) -> Result<bool, Error> {
    let (mut good, mut same, mut bytes) = (true, 0, 0);
    let mut bad = |t: String| {
        println!("DIFFERS  {t}");
        good = false;
    };
    if old
        .fixed
        .iter()
        .map(|f| &f.0)
        .ne(new.fixed.iter().map(|f| &f.0))
    {
        bad("the list of tables".into());
    }
    for (name, a) in &old.fixed {
        let Some((_, b)) = new.fixed.iter().find(|f| f.0 == *name) else {
            bad(format!("{name}: gone"));
            continue;
        };
        if a == b {
            same += 1;
            bytes += a.len();
        } else {
            let n = a.iter().zip(b).filter(|(a, b)| a != b).count();
            bad(format!(
                "{name}: {} bytes and {}, {n} of the shared ones differ, the first at {:?}",
                a.len(),
                b.len(),
                a.iter().zip(b).position(|(a, b)| a != b)
            ));
        }
    }
    println!(
        "the same {same} of {} tables that aren't look, {bytes} bytes",
        old.fixed.len()
    );

    // Pictures, by what they show and not by number.
    let (x, y) = (&old.things, &new.things);
    let mut goes = vec![NONE; x.textures.len()];
    for (i, t) in x.textures.iter().enumerate() {
        let is_ground = |z: &Zone<'_>, i: usize| z.ground.is_some_and(|g| g.texture == i as u32);
        // Two may have one name, so the number of the same name counts.
        let nth = x.textures[..i].iter().filter(|o| o.name == t.name).count();
        let Some((k, o)) = y
            .textures
            .iter()
            .enumerate()
            .filter(|(_, o)| o.name == t.name)
            .nth(nth)
        else {
            bad(format!("picture {i}: gone"));
            continue;
        };
        goes[i] = k as u32;
        if (t.width, t.height, t.layers, t.mips, t.flags, t.form)
            != (o.width, o.height, o.layers, o.mips, o.flags, o.form)
            || is_ground(old, i) != is_ground(new, k)
        {
            bad(format!("picture {i}: another size or kind"));
            continue;
        }
        let (mut off, mut all, mut mips) = (0, 0, vec![]);
        for m in 0..t.layers as u32 * t.mips as u32 {
            let (a, b) = (
                &x.texture_mips[(t.first_mip + m) as usize],
                &y.texture_mips[(o.first_mip + m) as usize],
            );
            let (a, b) = (mip(old, a)?, mip(new, b)?);
            let n = a
                .as_chunks::<16>()
                .0
                .iter()
                .zip(b.as_chunks::<16>().0)
                .filter(|(a, b)| a != b)
                .count();
            (off, all) = (off + n, all + a.len() / 16);
            if n > 0 || a.len() != b.len() {
                mips.push(m)
            }
        }
        let what = if is_ground(old, i) {
            " (the ground from above)"
        } else {
            ""
        };
        if off > 0 || !mips.is_empty() {
            println!(
                "CHANGED  picture {i} -> {k}{what}, {} x {}: {off} of {all} blocks, in mips {mips:?}; mean {:?} -> {:?}",
                t.width, t.height, t.average, o.average
            );
            if is_ground(old, i) {
                bad("the ground from above".into());
            }
        } else {
            println!(
                "the same picture {i} -> {k}{what}, {} x {}: {all} blocks",
                t.width, t.height
            );
            if t.average != o.average {
                bad(format!("picture {i}: its mean"));
            }
        }
    }
    for (k, o) in y
        .textures
        .iter()
        .enumerate()
        .filter(|(k, _)| !goes.contains(&(*k as u32)))
    {
        println!(
            "NEW      picture {k}, {} x {}, {} mips",
            o.width, o.height, o.mips
        );
    }
    match (old.ground, new.ground) {
        (Some(mut a), Some(b)) => {
            a.texture = goes.get(a.texture as usize).copied().unwrap_or(a.texture);
            if a != b {
                bad(format!("the record of the ground from above: {a:?} {b:?}"));
            }
        }
        (a, b) => {
            if a.is_some() != b.is_some() {
                bad("the ground from above is only in one".into())
            }
        }
    }

    // Shaders by name, each with all that its group's text says under names of its own.
    let texts =
        |t: &Things<'_>| -> Result<Vec<(String, u32, String, BTreeMap<String, String>)>, Error> {
            t.shader_functions
                .iter()
                .map(|f| {
                    let g = t.shader_groups.get(f.group as usize).ok_or("no group")?;
                    let name = std::str::from_utf8(&f.name)?
                        .trim_end_matches('\0')
                        .to_owned();
                    let text = t
                        .wgsl
                        .get(g.wgsl_offset as usize..)
                        .and_then(|t| t.get(..g.wgsl_len as usize))
                        .ok_or("text")?;
                    Ok((
                        name,
                        f.group,
                        format!("{} {} {} {}", f.nodes, f.textures, f.flags, f.max_offset),
                        blocks(&plain(text)),
                    ))
                })
                .collect()
        };
    let (s, t) = (texts(x)?, texts(y)?);
    // A heavier shader may be compiled in another company, and all then get other numbers. That is told, and is no fault.
    if s.iter()
        .map(|f| (&f.0, f.1))
        .ne(t.iter().map(|f| (&f.0, f.1)))
    {
        println!(
            "CHANGED  the shaders' order or groups: {:?} -> {:?}",
            s.iter().map(|f| (&f.0, f.1)).collect::<Vec<_>>(),
            t.iter().map(|f| (&f.0, f.1)).collect::<Vec<_>>()
        );
    }
    if s.len() != t.len() {
        bad("the number of shaders".into());
    }
    let shader = |k: u32| {
        s.get(k as usize)
            .and_then(|f| t.iter().position(|o| o.0 == f.0))
            .map_or(k, |k| k as u32)
    };
    let mine = |b: &str| {
        named.iter().any(|n| {
            b == format!("surface_{n}")
                || b == format!("move_{n}")
                || b.starts_with(&format!("{n}_"))
        })
    };
    for a in &s {
        let Some(b) = t.iter().find(|b| b.0 == a.0) else {
            bad(format!("shader {}: gone", a.0));
            continue;
        };
        if a.2 != b.2 {
            if named.contains(&a.0) {
                println!(
                    "CHANGED  shader {}: nodes, pictures, flags, way {} -> {}",
                    a.0, a.2, b.2
                );
            } else {
                bad(format!("shader {}: {} -> {}", a.0, a.2, b.2));
            }
        }
    }
    // Pieces have a name of their own in the whole zone, but for what lies outside of all of them.
    let pieces = |l: &[(String, u32, String, BTreeMap<String, String>)]| {
        let mut out: BTreeMap<String, String> = BTreeMap::new();
        for (name, text) in l.iter().flat_map(|f| &f.3) {
            if name.is_empty() {
                for line in text.lines().filter(|l| !l.trim().is_empty()) {
                    out.insert(format!("outside of all: {line}"), String::new());
                }
            } else {
                out.insert(name.clone(), text.clone());
            }
        }
        out
    };
    let (p, q, mut equal) = (pieces(&s), pieces(&t), 0);
    for k in p.keys().chain(q.keys().filter(|k| !p.contains_key(*k))) {
        if p.get(k) == q.get(k) {
            equal += 1;
        } else if mine(k) {
            println!("CHANGED  text of `{k}`");
        } else {
            bad(format!("text of `{k}`"));
        }
    }
    println!("the same {equal} pieces of the shaders' text");

    if x.materials.len() != y.materials.len() {
        bad("the number of materials".into());
    }
    let mut equal = 0;
    for (i, (a, b)) in x.materials.iter().zip(y.materials).enumerate() {
        let mut a = *a;
        let own = a.shader;
        if a.shader != NONE {
            a.shader = shader(a.shader);
        }
        for t in a.textures.iter_mut().filter(|t| **t != NONE) {
            *t = goes.get(*t as usize).copied().unwrap_or(*t);
        }
        if a == *b {
            equal += 1;
            continue;
        }
        let used = a.textures.iter().take_while(|t| **t != NONE).count();
        let mut more = a;
        more.textures[used..].copy_from_slice(&b.textures[used..]);
        let of_named = s.get(own as usize).is_some_and(|f| named.contains(&f.0));
        if of_named && more == *b {
            println!(
                "CHANGED  material {i}: pictures {:?} more",
                b.textures
                    .iter()
                    .skip(used)
                    .filter(|t| **t != NONE)
                    .collect::<Vec<_>>()
            );
        } else {
            bad(format!("material {i}"));
        }
    }
    println!("the same {equal} of {} materials", x.materials.len());

    if old.groups.len() != new.groups.len() {
        bad("the number of groups".into());
    }
    // What a group wears goes by its materials. More pictures are only for those that a named shader draws.
    let (mut equal, mut more, mut near) = (0, 0, 0);
    let bare = |g: &Group| Group {
        textures: vec![],
        ..g.clone()
    };
    for (i, ((step, a, an), (_, b, bn))) in old.groups.iter().zip(&new.groups).enumerate() {
        near += usize::from(an.is_some());
        let of_named = b.clusters.iter().any(|c| {
            let m = y.materials.get(c.material as usize);
            m.and_then(|m| t.get(m.shader as usize))
                .is_some_and(|f| named.contains(&f.0))
        });
        let mut fine = bare(a) == bare(b) && an.as_ref().map(bare) == bn.as_ref().map(bare);
        for (a, b) in std::iter::once((a, b)).chain(an.iter().zip(bn)) {
            let wears =
                |mine: u16, mip: u8| b.textures.iter().any(|w| (w.texture, w.mip) == (mine, mip));
            fine &= a.textures.iter().all(|w| {
                goes.get(w.texture as usize)
                    .is_some_and(|k| wears(*k as u16, w.mip))
            });
            fine &= b.textures.len() == a.textures.len() || of_named;
        }
        if !fine {
            bad(format!("group {i} of step {step}"));
        } else if a.textures.len() != b.textures.len() {
            more += 1;
        } else {
            equal += 1;
        }
    }
    if !old.groups.is_empty() {
        println!(
            "the same {equal} groups when opened, {near} near parts among them and the next: every cluster, point and corner"
        );
        println!(
            "the same shape in {more} groups that wear more pictures now, all with a named shader"
        );
    }
    Ok(good)
}

fn words(path: &str) -> Result<Vec<u128>, Error> {
    let b = std::fs::read(path)?;
    let mut w = vec![0u128; b.len().div_ceil(16)];
    bytemuck::cast_slice_mut::<u128, u8>(&mut w)[..b.len()].copy_from_slice(&b);
    Ok(w)
}

fn main() -> Result<(), Error> {
    let a: Vec<String> = std::env::args().skip(1).collect();
    let [old, new, named @ ..] = &a[..] else {
        return Err("onlylook OLD NEW SHADER...".into());
    };
    let (x, y) = (words(old)?, words(new)?);
    let len = |p: &str| std::fs::metadata(p).map(|m| m.len() as usize);
    let (x, y) = (
        &bytemuck::cast_slice::<u128, u8>(&x)[..len(old)?],
        &bytemuck::cast_slice::<u128, u8>(&y)[..len(new)?],
    );
    let good = if format::zone::Front::parse(x).is_ok() {
        let (a, b) = (ZoneFile::read(x)?, ZoneFile::read(y)?);
        check(&small(&a)?, &small(&b)?, named)?
    } else {
        check(
            &large(&Shard::parse(x)?)?,
            &large(&Shard::parse(y)?)?,
            named,
        )?
    };
    println!(
        "{}",
        if good {
            "ONLY THE LOOK DIFFERS"
        } else {
            "MORE THAN THE LOOK DIFFERS"
        }
    );
    std::process::exit(i32::from(!good))
}
