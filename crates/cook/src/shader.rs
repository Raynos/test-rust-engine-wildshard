//! Packs a zone's shader functions into groups that are compiled as one job each.

use crate::wspack::{Pack, Result, ShaderModule, Side};
use format::hash16;
use format::types::{ShaderFunction, ShaderGroup};
use format::write::ShardParts;
use gpu::parts::{declared, needed, steps, top_level, words};
use std::collections::{BTreeMap, BTreeSet};

pub const GROUP_FUNCTIONS: usize = 8;
pub const GROUP_BYTES: usize = 64 * 1024;
/// Groups for one zone, and steps for one function and for one group: without a word from the zone, and the most it may ask for.
pub const GROUPS: (usize, usize) = (8, 12);
pub const STEPS: (u32, u32) = (1_200, 1_600);
pub const FUNCTION_TEXTURES: u32 = 16;
pub const MAX_OFFSET: f32 = 2.0;
/// Steps of a sky's `haze_NAME`, with all it calls. It goes into every pipeline of its zone, so it is counted by itself.
pub const HAZE_NODES: u32 = 150;

/// How many groups, and how many steps in each and in each function, this zone may have.
fn budget(pack: &Pack) -> Result<(usize, u32)> {
    let Some(b) = &pack.json.zone.budget else { return Ok((GROUPS.0, STEPS.0)) };
    if !(GROUPS.0..=GROUPS.1).contains(&b.groups) || !(STEPS.0..=STEPS.1).contains(&b.steps) || b.why.trim().is_empty() {
        return Err(format!(
            "the zone's budget asks for {} groups and {} steps ('{}'); {} to {} and {} to {} are allowed, with a reason",
            b.groups, b.steps, b.why, GROUPS.0, GROUPS.1, STEPS.0, STEPS.1
        ));
    }
    Ok((b.groups, b.steps))
}

/// Which shaders are compiled together. The page makes one pipeline for each group and way of drawing (alpha, one or
/// both sides) that occurs in it, and those are what is scarce where four zones meet. So a shader goes where its ways
/// are drawn already, and only into a group of others when no more groups are allowed. Which order packs best differs
/// from zone to zone, so four are tried, and the one with the fewest pipelines wins, then the one with the least to compile.
fn grouped(list: &[ShaderModule], ways: &[u32], most: usize, steps: u32) -> Vec<Vec<usize>> {
    let mut heavy: Vec<usize> = (0..list.len()).collect();
    heavy.sort_by_key(|&i| (std::cmp::Reverse(list[i].nodes), i));
    let pack_up = |order: &[usize], by_way: bool| {
        let mut groups: Vec<Vec<usize>> = Vec::new();
        for &i in order {
            let nodes = |g: &Vec<usize>| g.iter().map(|&k| list[k].nodes).sum::<u32>();
            let bytes = |g: &Vec<usize>| g.iter().map(|&k| list[k].wgsl.len() + 1).sum::<usize>();
            let more = |g: &Vec<usize>| (ways[i] & !g.iter().fold(0, |w, &k| w | ways[k])).count_ones();
            let may_open = by_way && groups.len() < most;
            let room = groups
                .iter()
                .enumerate()
                .filter(|(_, g)| {
                    g.len() < GROUP_FUNCTIONS
                        && nodes(g) + list[i].nodes <= steps
                        && bytes(g) + list[i].wgsl.len() < GROUP_BYTES
                        && !(may_open && more(g) > 0 && more(g) == ways[i].count_ones())
                })
                .min_by_key(|(k, g)| (if by_way { more(g) } else { 0 }, std::cmp::Reverse(nodes(g)), *k))
                .map(|(k, _)| k);
            match room {
                Some(k) => groups[k].push(i),
                None => groups.push(vec![i]),
            }
        }
        groups
    };
    let price = |groups: &Vec<Vec<usize>>| {
        let (mut pipelines, mut to_compile) = (0, 0);
        for g in groups {
            let n = g.iter().fold(0, |w, &k| w | ways[k]).count_ones();
            pipelines += n;
            to_compile += n * g.iter().map(|&k| list[k].nodes).sum::<u32>();
        }
        (pipelines, to_compile, groups.len())
    };
    let sorted = |key: &dyn Fn(u32) -> i64| {
        let mut o = heavy.clone();
        o.sort_by_key(|&i| key(ways[i]));
        pack_up(&o, true)
    };
    let few = |w: u32| i64::from(w.count_ones());
    [pack_up(&heavy, true), sorted(&|w| i64::from(w)), sorted(&|w| -few(w)), sorted(&few)]
        .into_iter()
        .filter(|g| g.len() <= most)
        .min_by_key(price)
        .unwrap_or_else(|| pack_up(&heavy, false))
}

/// The first mark in a shader's text that this cook doesn't know. The kit writes marks as constants that begin with `ws_`, and one
/// that is only passed on would be lost without a word: the page reads them where the cook has put them, not from the text.
fn unknown_mark(s: &ShaderModule) -> Option<&str> {
    let matt = format::far::matt_of(&s.wgsl, &s.name).map(|_| format!("ws_matt_{}", s.name));
    let ends = format::far::ends_of(&s.wgsl, &s.name).then(|| format!("ws_ends_{}", s.name));
    let marks = s.wgsl.match_indices("const ws_").map(|(at, _)| {
        let rest = &s.wgsl[at + 6..];
        &rest[..rest.find(|c: char| !c.is_ascii_alphanumeric() && c != '_').unwrap_or(rest.len())]
    });
    marks.into_iter().find(|m| ![&matt, &ends].iter().any(|k| k.as_deref() == Some(*m)))
}

/// Fills the shader tables. Returns the function number of each of the pack's shaders.
pub fn group_shaders(pack: &Pack, out: &mut ShardParts) -> Result<Vec<u32>> {
    group(&pack.json.shaders, &ways(pack), budget(pack)?, out)
}

/// Whether a pack from outside may have its shaders, by our own count and not by the number that it says itself. Ours aren't asked.
pub fn may_stand(pack: &Pack) -> Result<()> {
    let mut out = ShardParts::default();
    let numbers = group_shaders(pack, &mut out)?;
    for (i, s) in pack.json.shaders.iter().enumerate() {
        crate::steps::may_cost(&s.name, &s.wgsl).map_err(|e| format!("shaders[{i}] ({}): {e}", s.name))?;
    }
    // And once more as they are written: where shaders share what they have in common, their texts were cut up and put together anew.
    for (g, made) in out.shader_groups.iter().enumerate() {
        let names: Vec<&str> = pack.json.shaders.iter().zip(&numbers).filter(|(_, n)| out.shader_functions[**n as usize].group == g as u32).map(|(s, _)| &s.name[..]).collect();
        let text = &out.wgsl[made.wgsl_offset as usize..][..made.wgsl_len as usize];
        let of_group = |e: String| format!("the shaders {} in one text: {e}", names.join(", "));
        for costs in crate::steps::of_graphics(&names, text).map_err(of_group)?.iter().flatten() {
            crate::steps::fits(costs).map_err(of_group)?;
        }
    }
    Ok(())
}

/// The ways in which each shader's materials are drawn, one bit for each.
fn ways(pack: &Pack) -> Vec<u32> {
    let mut ways = vec![0u32; pack.json.shaders.len()];
    for m in &pack.json.materials {
        if let Some(w) = m.surface.as_ref().and_then(|s| ways.get_mut(s.shader)) {
            *w |= 1 << (m.alpha as u32 * 2 + (m.side == Side::Double) as u32);
        }
    }
    ways
}

fn group(list: &[ShaderModule], ways: &[u32], (most, room): (usize, u32), out: &mut ShardParts) -> Result<Vec<u32>> {
    for (i, s) in list.iter().enumerate() {
        let what = format!("shaders[{i}] ({})", s.name);
        if s.name.is_empty()
            || s.name.len() > 39
            || !s.name.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_')
        {
            return Err(format!("{what}: names are 1 to 39 letters, digits and _"));
        }
        if list[..i].iter().any(|o| o.name == s.name) {
            return Err(format!("{what}: two shaders share this name"));
        }
        if !s.wgsl.contains(&format!("fn surface_{}(", s.name)) {
            return Err(format!("{what}: has no function surface_{}", s.name));
        }
        if s.nodes > room || s.textures > FUNCTION_TEXTURES {
            return Err(format!(
                "{what}: {} nodes and {} textures; at most {room} and {FUNCTION_TEXTURES}",
                s.nodes, s.textures
            ));
        }
        let haze = needed(&s.wgsl, &[format!("haze_{}", s.name)]).iter().map(|t| steps(t)).sum::<u32>();
        if haze > HAZE_NODES {
            return Err(format!("{what}: its haze takes {haze} steps; at most {HAZE_NODES}, for every shader of the zone carries it"));
        }
        if let Some(mark) = unknown_mark(s) {
            return Err(format!("{what}: this cook doesn't know its mark '{mark}', or what it says there. Take a cook as new as the kit that built the pack"));
        }
        if let Some(wrong) = gpu::wgsl::wrong_marks(&s.wgsl) {
            return Err(format!("{what}: {wrong}"));
        }
        if s.max_offset > MAX_OFFSET {
            return Err(format!("{what}: moves points {} m; more than {MAX_OFFSET} is a mover", s.max_offset));
        }
    }
    let mut groups = grouped(list, ways, most, room);
    // A zone that has room as it is stays as it is. In another one, what several shaders of a group have word for word
    // is there once.
    let shared = (groups.len() > GROUPS.0).then(|| list.iter().map(Parts::of).collect::<Vec<_>>());
    if let Some(parts) = &shared {
        groups = pack_groups(list, room, |g| {
            let (mut nodes, mut bytes, mut seen) = (0, 0, BTreeMap::new());
            for &k in g {
                nodes += list[k].nodes;
                for p in &parts[k].0 {
                    match seen.get(&p.key) {
                        Some(near) => nodes -= if *near && p.near { p.nodes.min(nodes) } else { 0 },
                        None => bytes += p.text.len() + 1,
                    }
                    *seen.entry(&p.key).or_insert(false) |= p.near;
                }
            }
            (nodes, bytes)
        });
    }
    if groups.len() > most {
        return Err(format!(
            "the zone's {} shaders need {} groups; at most {most} are allowed: {}",
            list.len(),
            groups.len(),
            groups
                .iter()
                .map(|g| g.iter().map(|&k| format!("{} {}", list[k].name, list[k].nodes)).collect::<Vec<_>>().join(" + "))
                .collect::<Vec<_>>()
                .join("; ")
        ));
    }
    let mut numbers = vec![0; list.len()];
    for (g, members) in groups.iter_mut().enumerate() {
        members.sort_unstable();
        let start = out.wgsl.len();
        let first_function = out.shader_functions.len() as u32;
        let (mut nodes, mut written) = (members.iter().map(|&i| list[i].nodes).sum::<u32>(), BTreeMap::new());
        for &i in members.iter() {
            let s = &list[i];
            match &shared {
                Some(parts) => nodes -= parts[i].write(&mut out.wgsl, &mut written).min(nodes),
                None => out.wgsl.push_str(&s.wgsl),
            }
            out.wgsl.push('\n');
            let mut name = [0; 40];
            name[..s.name.len()].copy_from_slice(s.name.as_bytes());
            let moves = s.wgsl.contains(&format!("fn move_{}(", s.name));
            let far = s.wgsl.contains(&format!("fn far_{}(", s.name));
            let haze = s.wgsl.contains(&format!("fn haze_{}(", s.name));
            let ends = moves && format::far::ends_of(&s.wgsl, &s.name);
            numbers[i] = out.shader_functions.len() as u32;
            out.shader_functions.push(ShaderFunction {
                name,
                group: g as u32,
                nodes: s.nodes,
                textures: s.textures as u16,
                flags: moves as u16 | (s.animated as u16) << 1 | (!s.uses_extra.is_empty() as u16) << 2 | (far as u16) << 3 | (haze as u16) << 4 | (ends as u16) << 5,
                max_offset: s.max_offset,
                ..Default::default()
            });
        }
        let text = &out.wgsl[start..];
        out.shader_groups.push(ShaderGroup {
            hash: hash16(text.as_bytes()),
            wgsl_offset: start as u32,
            wgsl_len: text.len() as u32,
            first_function,
            function_count: members.len() as u16,
            textures: members.iter().map(|&i| list[i].textures).max().unwrap_or(0) as u16,
            nodes,
            ..Default::default()
        });
    }
    Ok(numbers)
}

/// Heaviest first into the group that grows least by it, and of those the fullest. `cost`: the steps and bytes of shaders
/// together.
fn pack_groups(list: &[ShaderModule], room: u32, cost: impl Fn(&[usize]) -> (u32, usize)) -> Vec<Vec<usize>> {
    let mut order: Vec<usize> = (0..list.len()).collect();
    order.sort_by_key(|&i| (std::cmp::Reverse(list[i].nodes), i));
    let mut groups: Vec<Vec<usize>> = Vec::new();
    for i in order {
        let into = groups
            .iter()
            .enumerate()
            .filter_map(|(k, g)| {
                let (was, now) = (cost(g).0, cost(&[&g[..], &[i]].concat()));
                (g.len() < GROUP_FUNCTIONS && now.0 <= room && now.1 <= GROUP_BYTES)
                    .then_some((now.0.saturating_sub(was), std::cmp::Reverse(was), k))
            })
            .min()
            .map(|(.., k)| k);
        match into {
            Some(k) => groups[k].push(i),
            None => groups.push(vec![i]),
        }
    }
    groups
}

/// The functions, structs, constants and variables of one shader.
struct Parts(Vec<Part>);
struct Part {
    name: String,
    text: String,
    /// Its text and that of all it asks for, each without the shader's own name: equal keys do the same.
    key: String,
    nodes: u32,
    /// `surface_` or `move_` asks for it. The rest is `far_NAME`'s, which has a pipeline of its own, and `haze_NAME`'s.
    near: bool,
}

impl Parts {
    fn of(shader: &ShaderModule) -> Self {
        // The marks of low graphics are comments, which `top_level` leaves out: such a text stays in one piece and shares nothing.
        let marked = shader.wgsl.contains(gpu::wgsl::MARKS[0]);
        let texts = if marked { vec![shader.wgsl.clone()] } else { top_level(&shader.wgsl) };
        let names: Vec<&str> = texts.iter().map(|t| if marked { "" } else { declared(t) }).collect();
        let asks: Vec<Vec<usize>> = texts
            .iter()
            .map(|t| {
                let words: BTreeSet<&str> = words(t).collect();
                (0..names.len()).filter(|&k| words.contains(names[k]) && names[k] != declared(t)).collect()
            })
            .collect();
        let all_from = |start: &[usize]| {
            let (mut seen, mut left) = (BTreeSet::new(), start.to_vec());
            while let Some(k) = left.pop() {
                if seen.insert(k) {
                    left.extend(&asks[k]);
                }
            }
            seen
        };
        let entry = |what: &str| names.iter().position(|n| *n == format!("{what}_{}", shader.name));
        let near = all_from(&[entry("surface"), entry("move")].into_iter().flatten().collect::<Vec<_>>());
        let own = format!("{}_", shader.name);
        // (a shader's own three functions hold its name at their end, so no other's are equal)
        let plain = |t: &str| replace_words(t, |w| w.strip_prefix(&own).map(|rest| format!("@{rest}")));
        let parts = texts.iter().enumerate().map(|(i, t)| Part {
            name: names[i].to_string(),
            text: t.clone(),
            key: all_from(&[i]).into_iter().map(|k| (k != i, plain(&texts[k]))).collect::<BTreeSet<_>>().into_iter().map(|(_, t)| t).collect::<Vec<_>>().join("\n"),
            nodes: steps(t),
            near: marked || near.contains(&i),
        });
        Self(parts.collect())
    }

    /// Writes what the group doesn't have yet, and calls the rest by the name it has there. Returns the steps saved.
    /// `written`: by key, the name and whether it is near.
    fn write(&self, out: &mut String, written: &mut BTreeMap<String, (String, bool)>) -> u32 {
        let (mut saved, mut other) = (0, BTreeMap::new());
        for p in &self.0 {
            match written.get_mut(&p.key) {
                Some((name, near)) => {
                    saved += if *near && p.near { p.nodes } else { 0 };
                    *near |= p.near;
                    other.insert(p.name.as_str(), name.clone());
                }
                None => {
                    written.insert(p.key.clone(), (p.name.clone(), p.near));
                }
            }
        }
        for p in self.0.iter().filter(|p| !other.contains_key(p.name.as_str())) {
            out.push_str(&replace_words(&p.text, |w| other.get(w).cloned()));
            out.push('\n');
        }
        saved
    }
}

fn replace_words(text: &str, with: impl Fn(&str) -> Option<String>) -> String {
    let word = |c: char| c.is_ascii_alphanumeric() || c == '_';
    let (mut out, mut rest) = (String::with_capacity(text.len()), text);
    while !rest.is_empty() {
        let long = rest.find(|c| !word(c)).unwrap_or(rest.len());
        let long = if long > 0 { long } else { rest.find(word).unwrap_or(rest.len()) };
        // (what follows a dot is a field)
        let field = out.ends_with('.');
        match with(&rest[..long]).filter(|_| !field) {
            Some(new) => out.push_str(&new),
            None => out.push_str(&rest[..long]),
        }
        rest = &rest[long..];
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::wspack::{Alpha, Budget, PackBuilder, SurfaceUse};

    fn shader(name: &str, helpers: &str, body: &str) -> ShaderModule {
        let wgsl = format!("{helpers}\nfn surface_{name}(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {{ {body} }}").replace('@', &format!("{name}_"));
        let nodes: u32 = top_level(&wgsl).iter().map(|t| steps(t)).sum();
        serde_json::from_value(serde_json::json!({ "name": name, "wgsl": wgsl, "hash": "", "nodes": nodes, "textures": 0, "maxOffset": 0.0, "usesExtra": [], "animated": false })).unwrap()
    }
    const HELP: &str = "var<private> @kept: f32;\nstruct @Two { a: f32, b: f32 }\n// says two\nfn @two(v: f32) -> @Two { @kept = v * 2.0; return @Two(v, v); }\nfn @sum(v: f32) -> f32 { let t = @two(v); return t.a + t.b + @kept; }";
    const BODY: &str = "return @end(@sum(p.dist));";

    #[test]
    fn counts_steps_as_the_sdk_does() {
        assert_eq!(steps("let a = b * c + max(d, -1.0) >= e.x && f(g) || H(1);"), 8);
        assert_eq!(steps("fn a(p: vec2<f32>) -> f32 { x += 1.0; }"), 4);
    }

    #[test]
    fn the_same_helper_is_written_once() {
        let list = [shader("one", HELP, BODY), shader("two", HELP, BODY)];
        let (mut out, mut written) = (String::new(), BTreeMap::new());
        let saved: Vec<u32> = list.iter().map(|s| Parts::of(s).write(&mut out, &mut written)).collect();
        assert_eq!(out.matches("fn ").count(), 4, "{out}");
        assert_eq!(out.matches("var<private>").count(), 1);
        assert_eq!(out.matches("struct ").count(), 1);
        assert!(out.contains("fn surface_two(") && out.contains("two_end(one_sum(p.dist))") && !out.contains("two_sum"), "{out}");
        assert_eq!(saved, [0, top_level(&list[0].wgsl)[..4].iter().map(|t| steps(t)).sum::<u32>()]);
    }

    #[test]
    fn a_haze_is_counted_by_itself() {
        let zone = |n: usize| {
            let mut sky = shader("sky", HELP, BODY);
            sky.wgsl += &format!("\nfn haze_sky(light: vec3f, p: PixelIn, m: MaterialRow, z: ZoneRow) -> vec3f {{ var x = sky_sum(p.dist); {} return light * x; }}", "x = x * 0.5;".repeat(n));
            let mut out = ShardParts::default();
            group(&[sky], &[1], (GROUPS.0, STEPS.0), &mut out).map(|_| (out.shader_functions[0].flags, out.shader_functions[0].nodes))
        };
        let plain = shader("sky", HELP, BODY).nodes;
        assert_eq!(zone(100).unwrap(), (16, plain));
        assert!(zone(150).unwrap_err().contains("its haze takes"));
    }

    #[test]
    fn helpers_of_one_name_that_do_something_else_stay_apart() {
        // Another text, and the same text over something else: a function, a struct, a variable.
        for (was, now) in [("v * 2.0", "v * 3.0"), ("b: f32 }", "b: f32, c: f32 }"), ("@kept: f32", "@kept: i32")] {
            let list = [shader("one", HELP, BODY), shader("two", &HELP.replace(was, now), BODY)];
            let (mut out, mut written) = (String::new(), BTreeMap::new());
            for s in &list {
                Parts::of(s).write(&mut out, &mut written);
            }
            assert!(out.contains("fn one_sum(") && out.contains("fn two_sum(") && out.contains("two_end(two_sum(p.dist))"), "{now}: {out}");
            assert!(out.contains("fn two_two(") && !out.replace("fn surface_two", "").contains("two_sum(v: f32) -> f32 { let t = one_two"), "{now}: {out}");
        }
    }

    #[test]
    fn a_zone_that_fits_keeps_its_text_and_a_full_one_shares() {
        let long = |n: usize| (0..n).map(|k| format!("x = x * {k}.5;")).collect::<String>();
        let helpers = format!("fn @big(v: f32) -> f32 {{ var x = v; {} return x; }}", long(900));
        let zone = |n: usize| (0..n).map(|k| shader(&format!("s{k}"), &helpers, &format!("var x = @big(p.dist); {} return @end(x);", long(40 + k)))).collect::<Vec<_>>();
        let made = |list: Vec<ShaderModule>| {
            let mut out = ShardParts::default();
            group(&list, &vec![1; list.len()], (GROUPS.0, STEPS.0), &mut out).map(|_| out)
        };
        let few = zone(8);
        let out = made(few.clone()).unwrap();
        assert_eq!(out.shader_groups.len(), 8);
        assert_eq!(out.wgsl, few.iter().rev().map(|s| format!("{}\n", s.wgsl)).collect::<String>());
        let out = made(zone(12)).unwrap();
        assert!(out.shader_groups.len() <= 3 && out.shader_groups.iter().all(|g| g.nodes <= STEPS.0), "{:?}", out.shader_groups.iter().map(|g| g.nodes).collect::<Vec<_>>());
        assert_eq!(out.wgsl.matches("_big(v: f32)").count(), out.shader_groups.len());
        for g in &out.shader_groups {
            let text = &out.wgsl[g.wgsl_offset as usize..][..g.wgsl_len as usize];
            assert_eq!(top_level(text).iter().map(|t| steps(t)).sum::<u32>(), g.nodes);
        }
    }

    /// The smallest shading that is right.
    fn shading(name: &str) -> String {
        format!("fn surface_{name}(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {{ return Surface(p.nrm, 1.0, p.nrm, 1.0, vec3f(0.0), 0.0, 1.0); }}")
    }
    /// A zone with this many shaders of so many steps: how many groups it gets, or what the cook says.
    fn cooked(count: usize, nodes: u32, budget: Option<(usize, u32, &str)>) -> Result<usize> {
        let mut b = PackBuilder::new("test", [0.0; 6]);
        b.json.zone.budget = budget.map(|(groups, steps, why)| Budget { groups, steps, why: why.into() });
        b.json.shaders = (0..count)
            .map(|i| ShaderModule {
                name: format!("s{i}"),
                wgsl: shading(&format!("s{i}")),
                hash: String::new(),
                nodes,
                textures: 0,
                max_offset: 0.0,
                uses_extra: vec![],
                kinds: None,
                animated: false,
            })
            .collect();
        let pack = Pack::read(&b.finish())?;
        let mut out = ShardParts::default();
        group_shaders(&pack, &mut out).map(|_| out.shader_groups.len())
    }

    #[test]
    fn a_mark_that_this_cook_does_not_know_is_no_silent_loss() {
        let says = |mark: &str| {
            let mut b = PackBuilder::new("test", [0.0; 6]);
            b.json.shaders = vec![ShaderModule {
                name: "sand".into(),
                wgsl: format!("{mark}\n{}", shading("sand")),
                hash: String::new(),
                nodes: 1,
                textures: 0,
                max_offset: 0.0,
                uses_extra: vec![],
                kinds: None,
                animated: false,
            }];
            group_shaders(&Pack::read(&b.finish())?, &mut ShardParts::default()).map(|_| ())
        };
        assert_eq!(says(""), Ok(()));
        assert_eq!(says("const ws_matt_sand = 31u;"), Ok(()));
        assert_eq!(says("const ws_matt_sand = 31u;\nconst ws_ends_sand = 1u;"), Ok(()));
        for (mark, named) in [("const ws_glint_sand = 3u;", "ws_glint_sand"), ("const ws_matt_sand = 40u;", "ws_matt_sand"), ("const ws_matt_rock = 3u;", "ws_matt_rock"), ("const ws_ends_rock = 1u;", "ws_ends_rock")] {
            assert!(says(mark).unwrap_err().contains(&format!("doesn't know its mark '{named}'")), "{mark}");
        }
    }

    #[test]
    fn half_a_mark_for_low_graphics_is_refused() {
        let says = |body: &str| {
            let mut b = PackBuilder::new("test", [0.0; 6]);
            b.json.shaders = vec![ShaderModule {
                name: "leaf".into(),
                wgsl: shading("leaf").replace("{ return", &format!("{{ {body} return")),
                hash: String::new(),
                nodes: 1,
                textures: 0,
                max_offset: 0.0,
                uses_extra: vec![],
                kinds: None,
                animated: false,
            }];
            group_shaders(&Pack::read(&b.finish())?, &mut ShardParts::default()).map(|_| ())
        };
        assert_eq!(says("/*ws_high*/let a = 1.0;/*ws_low */"), Ok(()));
        assert!(says("/*ws_high*/let a = 1.0;").unwrap_err().contains("shaders[0] (leaf): a mark of high() without its other half"));
    }

    #[test]
    fn a_zone_that_says_nothing_has_8_groups_of_1200_steps() {
        assert_eq!(cooked(8, 1_200, None), Ok(8));
        assert!(cooked(9, 1_200, None).unwrap_err().contains("at most 8"));
        assert!(cooked(1, 1_201, None).unwrap_err().contains("at most 1200"));
    }

    #[test]
    fn a_zone_may_ask_for_12_groups_and_1600_steps_with_a_reason() {
        assert_eq!(cooked(10, 1_200, Some((10, 1_200, "its ground"))), Ok(10));
        assert!(cooked(11, 1_200, Some((10, 1_200, "its ground"))).unwrap_err().contains("at most 10"));
        assert_eq!(cooked(12, 1_600, Some((12, 1_600, "its ground"))), Ok(12));
        for wrong in [(13, 1_200, "x"), (7, 1_200, "x"), (8, 1_601, "x"), (8, 900, "x"), (10, 1_200, " ")] {
            assert!(cooked(1, 10, Some(wrong)).unwrap_err().contains("budget"), "{wrong:?}");
        }
    }

    /// Heaviest first alone would put all six into one group, drawn in three ways.
    #[test]
    fn shaders_drawn_alike_stand_together() {
        let mut b = PackBuilder::new("test", [0.0; 6]);
        let plain = b.json.materials[0].clone();
        b.json.materials.clear();
        for i in 0..6usize {
            b.json.shaders.push(ShaderModule {
                name: format!("s{i}"),
                wgsl: shading(&format!("s{i}")),
                hash: String::new(),
                nodes: 100,
                textures: 0,
                max_offset: 0.0,
                uses_extra: vec![],
                kinds: None,
                animated: false,
            });
            let mut m = plain.clone();
            m.standard = None;
            m.surface = Some(SurfaceUse { shader: i, params: vec![], textures: vec![] });
            m.side = if i % 3 == 0 { Side::Front } else { Side::Double };
            m.alpha = if i % 3 == 2 { Alpha::Blend } else { Alpha::Opaque };
            b.json.materials.push(m);
        }
        let pack = Pack::read(&b.finish()).unwrap();
        assert_eq!(grouped(&pack.json.shaders, &ways(&pack), 8, 1_200), [[0, 3], [1, 4], [2, 5]]);
        // With no room for three groups they share, as before.
        assert_eq!(grouped(&pack.json.shaders, &ways(&pack), 2, 1_200).len(), 2);
    }
}
