//! The light that a point's baked numbers stand for, and the way back: which numbers give a certain light.
//! As `shade.wgsl` has it, without highlights.

use crate::point::{decode_channel, decode_glow, decode_normal, encode_channel, encode_glow};
use crate::types::{Light, LiveValue, Space};

type V3 = [f32; 3];

fn each(f: impl Fn(usize) -> f32) -> V3 {
    std::array::from_fn(f)
}
fn dot(a: V3, b: V3) -> f32 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}
fn rgb(v: [f32; 4]) -> V3 {
    [v[0], v[1], v[2]]
}

/// Lamps of `space` that stand still and reach a ball.
pub fn lamps_near(lights: &[Light], space: u8, ball: [f32; 4]) -> impl Iterator<Item = &Light> {
    lights.iter().filter(move |l| {
        let d = each(|k| l.pos[k] - ball[k]);
        l.mover < 0 && l.space == space as u32 && dot(d, d).sqrt() < l.range + ball[3]
    })
}

/// How many lamps the renderer adds up on one cluster: see `cull.wgsl`.
pub const SHOWN: usize = 8;
/// The lamps that the renderer adds up on a cluster with this ball, and their numbers: the first few of the file
/// that reach it, of whatever space. What a colour is worked back from must count these and no others.
pub fn lamps_shown(lights: &[Light], ball: [f32; 4]) -> impl Iterator<Item = (usize, &Light)> {
    let reach = move |l: &Light| {
        let d = each(|k| l.pos[k] - ball[k]);
        dot(d, d).sqrt() < l.range + ball[3]
    };
    lights.iter().enumerate().filter(move |(_, l)| l.mover < 0 && reach(l)).take(SHOWN)
}

/// `ws_lamp` without its highlight. One that pulses counts with its mean.
fn lamp(l: &Light, at: V3, n: V3, live: &[LiveValue]) -> V3 {
    let away = each(|k| l.pos[k] - at[k]);
    let d2 = dot(away, away);
    let near = d2 / (l.range * l.range);
    if near >= 1.0 {
        return [0.0; 3];
    }
    let d = d2.max(1e-6).sqrt();
    let to = each(|k| away[k] / d);
    let edge = 1.0 - near * near;
    let mut v = edge * edge / d2.max(0.01) * dot(n, to).max(0.0);
    if l.cone_outer > 0.0 {
        let (inner, outer) = (l.cone_inner.cos(), l.cone_outer.cos());
        let t = ((dot(each(|k| -to[k]), l.cone_dir) - outer) / (inner - outer).max(1e-4)).clamp(0.0, 1.0);
        v *= t * t * (3.0 - 2.0 * t);
    }
    if l.pulse_period > 0.0 {
        v *= 0.5 + 0.5 * l.pulse_min;
    }
    if let Some(value) = usize::try_from(l.live).ok().and_then(|i| live.get(i)) {
        v *= value.value;
    }
    l.color.map(|c| c * v)
}

/// What a matt surface of colour 1 sends back: sun, sky and lamps. `light` is its baked sun and sky.
pub fn falling<'a>(
    s: &Space,
    lamps: impl Iterator<Item = &'a Light>,
    live: &[LiveValue],
    at: V3,
    normal: [i8; 2],
    light: [u8; 2],
) -> V3 {
    let n = decode_normal(normal);
    let [sun, sky] = light.map(|v| v as f32 / 255.0);
    let up = n[1] * 0.5 + 0.5;
    let sun = dot(n, rgb(s.sun_dir)).max(0.0) * sun;
    let mut sum = each(|k| (s.amb_down[k] + (s.amb_up[k] - s.amb_down[k]) * up) * sky + s.sun_col[k] * sun);
    for l in lamps {
        let v = lamp(l, at, n, live);
        sum = each(|k| sum[k] + v[k]);
    }
    sum.map(|v| v / std::f32::consts::PI)
}

/// The light that leaves a surface, as `parts::LIT` keeps it: `sqrt(v / (1 + v))` in 63rds, with exposure.
pub fn finish(color: [u8; 4], falling: V3, metal: f32, exposure: f32) -> [u8; 3] {
    let glow = decode_glow(color[3]);
    std::array::from_fn(|k| {
        let v = decode_channel(color[k]) * (falling[k] * (1.0 - metal) + glow) * exposure.max(0.01);
        let v = v.max(0.0);
        ((v / (v + 1.0)).sqrt() * 63.0).round() as u8
    })
}
/// The way back from [`finish`]: a colour and glow that look like `lit` where so much light falls.
pub fn unfinish(lit: [u8; 3], falling: V3, metal: f32, exposure: f32) -> [u8; 4] {
    let v = lit.map(|l| {
        // The last step stands for everything from there on.
        let s = (l as f32).min(62.5) / 63.0;
        s * s / (1.0 - s * s) / exposure.max(0.01)
    });
    let falling = falling.map(|f| f.max(0.0) * (1.0 - metal));
    // No colour can be over 1. What is brighter than that has to glow.
    let glow = (0..3).map(|k| v[k] - falling[k]).fold(0.0, f32::max);
    let mut step = encode_glow(glow);
    if decode_glow(step) < glow && step < 255 {
        step += 1;
    }
    let glow = decode_glow(step);
    let c = |k: usize| encode_channel(v[k] / (falling[k] + glow).max(1e-9));
    [c(0), c(1), c(2), step]
}
