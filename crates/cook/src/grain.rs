//! How a zone's grounds look from close by, for cards that can't draw them with the zone's own shader: one small tile for each
//! ground material, with only what is finer than a metre. [`crate::floor`] has all that is coarser.
//!
//! A tile says how much brighter or darker than its surroundings a spot is, not its colour, so it goes over every colour that
//! the ground has. It is cut out where the ground is flattest and most like the rest of itself, and its edges fit each other.

use crate::floor::{Hit, Plan, look_down};
use crate::ground::spot_on;
use crate::look::{Look, Looks, Spot};
use crate::scene::{Set, Source, sets, sources};
use crate::texture::Pictures;
use crate::wspack::{Alpha, Pack, Result};
use glam::{Vec2, Vec3};
use rayon::prelude::*;

pub use format::coder::grain::{METRES, SIDE};
/// What is asked beyond each edge, to blend it with the other one.
const SEAM: usize = SIDE / 4;
/// Looks for each texel, each way.
const FINE: usize = 2;
/// Metres to the eye.
const DIST: f32 = 3.0;
const COARSE: f32 = 0.5;
const ACROSS: usize = 1125;
/// Places that are tried for each material.
const TRIES: usize = 24;
/// The least floor, in square metres, that gets a tile.
const LEAST: f32 = 60.0;

#[derive(Clone, Debug)]
pub struct Tile {
    pub material: usize,
    pub name: String,
    /// Square metres of it.
    pub area: f32,
    /// How bright against the surroundings: 1 is the same.
    pub grain: Vec<f32>,
    /// How strong it is: the mean distance from 1.
    pub strength: f32,
    /// The colours as they are, for whoever wants to look.
    pub seen: Vec<Vec3>,
}

fn bright(l: &Look) -> f32 {
    Vec3::from(l.color).dot(Vec3::new(0.2126, 0.7152, 0.0722)) * if l.glow > 1.0 { l.glow } else { 1.0 }
}

/// The colours of a square of ground that begins at `from`, or None where something else shows, or a slope.
fn square(looks: &Looks, src: &[Source], sets: &[Set], m: usize, from: Vec2, side: usize, step: f32) -> Result<Option<Vec<Look>>> {
    let plan = Plan { from, step: Vec2::splat(step), size: [side; 2] };
    let hits = look_down(plan, src, sets, &[m]);
    let spots: Vec<Option<(u32, Spot)>> = hits
        .par_iter()
        .enumerate()
        .map(|(i, h)| {
            let set = sets.get(h.set as usize).filter(|_| h.y.is_finite())?;
            spot_on(&src[set.mesh], set, h.place as usize, h.tri as usize, plan.at(i % side, i / side), step)
        })
        .collect();
    let list: Vec<(u32, Spot)> = spots.into_iter().flatten().collect();
    if list.len() < side * side {
        return Ok(None);
    }
    looks.seen_from(&list, DIST).map(Some)
}

/// The mean of the texels within `r` round each, where the picture goes on at its other side.
fn soft(of: &[f32], side: usize, r: usize) -> Vec<f32> {
    let along = |of: &[f32], next: usize, line: usize| -> Vec<f32> {
        let at = |i: usize| of[i / side * line + i % side * next];
        let mut out = vec![0.0; side * side];
        for i in 0..side * side {
            let (row, x) = (i / side, i % side);
            let sum: f32 = (0..=2 * r).map(|k| at(row * side + (x + side * 4 + k - r) % side)).sum();
            out[row * line + x * next] = sum / (2 * r + 1) as f32;
        }
        out
    };
    let once = along(&along(of, 1, side), side, 1);
    along(&along(&once, 1, side), side, 1)
}

/// `big` has a seam more each way, and what lies in it is blended with the other edge. Noise that is mixed with noise gets
/// paler, so the shares' squares add up to 1 and not the shares.
fn fitting(big: &[f32], side: usize, seam: usize) -> Vec<f32> {
    let all = side + seam;
    let share = |i: usize| if i < seam { ((i as f32 + 0.5) / seam as f32 * std::f32::consts::FRAC_PI_2).sin_cos() } else { (1.0, 0.0) };
    let rows: Vec<f32> = (0..all)
        .flat_map(|z| (0..side).map(move |x| (z, x)))
        .map(|(z, x)| { let (a, b) = share(x); a * big[z * all + x] + if b > 0.0 { b * big[z * all + x + side] } else { 0.0 } })
        .collect();
    (0..side * side)
        .map(|i| { let (z, x) = (i / side, i % side); let (a, b) = share(z); a * rows[z * side + x] + if b > 0.0 { b * rows[(z + side) * side + x] } else { 0.0 } })
        .collect()
}

/// How far each texel is from its surroundings, as a logarithm.
fn finer(seen: &[Look], side: usize) -> Vec<f32> {
    let logs: Vec<f32> = seen.iter().map(|l| bright(l).max(1e-3).ln()).collect();
    let around = soft(&logs, side, side * 7 / 100);
    logs.iter().zip(&around).map(|(a, b)| a - b).collect()
}

fn mean(of: impl Iterator<Item = f32>) -> f32 {
    let (n, sum) = of.fold((0, 0.0), |(n, s), v| (n + 1, s + v));
    sum / n.max(1) as f32
}

/// Stronger than this it isn't grain: shapes as large as the tile, and one sees it come again and again.
const COARSEST: f32 = 0.25;
/// Weaker than this nobody sees it.
const FAINTEST: f32 = 0.008;
/// The largest grounds of a zone get one.
const EACH: usize = 2;

/// `world.grain` for these zones: the pack of each, the file that was cooked from it, and its `.traits`.
pub fn grain(zones: &[(Vec<u8>, Vec<u8>, String)]) -> Result<Vec<u8>> {
    use format::coder::grain::{EVEN, MOST, Row, write};
    let (mut rows, mut all) = (Vec::new(), Vec::new());
    // Zones that one generator makes have the same floor, with the same numbers. They share its tile, for the card has room for few.
    let mut made: Vec<(String, u32)> = Vec::new();
    for (pack, zone, traits) in zones {
        let pack = Pack::read(pack)?;
        let shader = |m: usize| pack.json.materials[m].surface.as_ref().map(|s| s.shader);
        // A picture is this zone's own, so a ground that reads one is like no other.
        let same = |m: usize| pack.json.materials[m].surface.as_ref().filter(|s| s.textures.is_empty()).map(|s| format!("{:?} {}", s.params, pack.json.shaders[s.shader].wgsl));
        let mut tiles = tiles(&pack, &crate::floor::underfoot(traits))?;
        tiles.retain(|t| (FAINTEST..COARSEST).contains(&t.strength));
        tiles.sort_by(|a, b| b.area.total_cmp(&a.area));
        let of = crate::floor::sum_of(&pack, &tiles.iter().map(|t| t.material).collect::<Vec<_>>(), zone)?;
        // Roads through a wood wear the wood's shader with other numbers: from close by they are the same.
        let mut own: Vec<(Option<usize>, u32)> = Vec::new();
        for t in &tiles {
            let known = own.iter().find(|o| o.0 == shader(t.material)).map(|o| o.1);
            let like = same(t.material);
            let there = made.iter().find(|m| Some(&m.0) == like.as_ref()).map(|m| m.1);
            let Some(tile) = known.or_else(|| (own.len() < EACH).then_some(there.unwrap_or(all.len() as u32))) else { continue };
            if known.is_none() {
                own.push((shader(t.material), tile));
            }
            if known.is_none() && there.is_none() {
                made.extend(like.map(|l| (l, tile)));
                all.push(t.grain.iter().map(|g| (g * EVEN).round().clamp(0.0, 255.0) as u8).collect());
            }
            eprintln!("cook: {:13} {:40} {:7.0} m2, strength {:.3}, tile {tile}", pack.json.zone.slug, t.name, t.area, t.strength);
            rows.push(Row { of, material: t.material as u32, tile });
        }
    }
    if all.len() > MOST {
        return Err(format!("{} tiles, and the card has room for {MOST}", all.len()));
    }
    Ok(write(&rows, &all))
}

/// One tile for each ground material that has room for it. `underfoot`: see [`crate::floor::underfoot`].
pub fn tiles(pack: &Pack, underfoot: &[&str]) -> Result<Vec<Tile>> {
    let pictures = Pictures::new(pack)?;
    let looks = Looks::new(pack, &pictures)?;
    let (src, sets) = (sources(pack)?, sets(pack)?);
    let json = &pack.json;
    let coarse = Plan { from: Vec2::splat(-COARSE * ACROSS as f32 / 2.0), step: Vec2::splat(COARSE), size: [ACROSS; 2] };
    let mut out = Vec::new();
    for (m, material) in json.materials.iter().enumerate() {
        let Some(s) = material.surface.as_ref().filter(|s| material.alpha == Alpha::Opaque && underfoot.contains(&&json.shaders[s.shader].name[..])) else { continue };
        let _ = s;
        let hits = look_down(coarse, &src, &sets, &[m]);
        let area = hits.iter().filter(|h| h.y.is_finite()).count() as f32 * COARSE * COARSE;
        if area < LEAST {
            continue;
        }
        let all = METRES * (SIDE + SEAM) as f32 / SIDE as f32;
        let cells = (all / COARSE).ceil() as usize + 1;
        // Flat enough: no more than one in six from edge to edge, so nothing is drawn out.
        let is_flat = |i: usize| {
            let (x, z) = (i % ACROSS, i / ACROSS);
            if x + cells > ACROSS || z + cells > ACROSS { return false; }
            let own = (0..cells * cells).map(|k| &hits[(z + k / cells) * ACROSS + x + k % cells]);
            let (low, high) = own.fold((f32::MAX, f32::MIN), |r, h: &Hit| (r.0.min(h.y), r.1.max(h.y)));
            low.is_finite() && high - low < all / 6.0
        };
        let good: Vec<usize> = (0..hits.len()).into_par_iter().filter(|i| i % 7 == 0 && is_flat(*i)).collect();
        // The first, quick look at some of them: which has a grain like most?
        let mut tried: Vec<(f32, Vec2)> = Vec::new();
        for k in 0..TRIES.min(good.len()) {
            let i = good[(k * 2 + 1) * good.len() / (2 * TRIES.min(good.len()))];
            let from = coarse.at(i % ACROSS, i / ACROSS);
            let Some(seen) = square(&looks, &src, &sets, m, from, SIDE / 2, METRES * 2.0 / SIDE as f32)? else { continue };
            tried.push((mean(finer(&seen, SIDE / 2).iter().map(|v| v.abs())), from));
        }
        tried.sort_by(|a, b| a.0.total_cmp(&b.0));
        let step = METRES / (SIDE * FINE) as f32;
        let side = (SIDE + SEAM) * FINE;
        let nearest_the_middle = (0..tried.len()).map(|k| if k % 2 == 0 { tried.len() / 2 + k / 2 } else { tried.len() / 2 - k.div_ceil(2) }).filter(|k| *k < tried.len());
        for k in nearest_the_middle {
            let Some(seen) = square(&looks, &src, &sets, m, tried[k].1, side, step)? else { continue };
            let small = |f: &dyn Fn(&Look) -> Vec3| -> Vec<Vec3> {
                (0..(SIDE + SEAM) * (SIDE + SEAM))
                    .map(|t| {
                        let first = t / (SIDE + SEAM) * FINE * side + t % (SIDE + SEAM) * FINE;
                        (0..FINE * FINE).map(|k| f(&seen[first + k / FINE * side + k % FINE])).sum::<Vec3>() / (FINE * FINE) as f32
                    })
                    .collect()
            };
            let colours = small(&|l| Vec3::from(l.color));
            let logs = finer(&small(&|l| Vec3::splat(bright(l))).iter().map(|v| Look { color: v.to_array(), glow: 0.0 }).collect::<Vec<_>>(), SIDE + SEAM);
            let flat = fitting(&logs, SIDE, SEAM);
            let middle = mean(flat.iter().copied());
            let grain: Vec<f32> = flat.iter().map(|v| (v - middle).clamp(-1.0, 1.0).exp()).collect();
            let strength = mean(grain.iter().map(|v| (v - 1.0).abs()));
            let seen = (0..SIDE * SIDE).map(|i| colours[i / SIDE * (SIDE + SEAM) + i % SIDE]).collect();
            out.push(Tile { material: m, name: format!("{} ({})", material.name, json.shaders[s.shader].name), area, grain, strength, seen });
            break;
        }
    }
    Ok(out)
}
