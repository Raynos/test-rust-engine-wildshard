//! Other shaders: every surface function gets steps of its own around it, in an order drawn
//! from the seed, so that it differs from its source in structure and not only in numbers.

use crate::{Fallible, Rng};
use format::{ShaderFunction, ShaderGroup, hash16};

pub fn name_of(f: &ShaderFunction) -> &str {
    let end = f.name.iter().position(|&b| b == 0).unwrap_or(f.name.len());
    std::str::from_utf8(&f.name[..end]).unwrap_or("")
}

fn number(r: &mut Rng, a: f64, b: f64) -> String {
    format!("{:.5}", r.range(a, b))
}

/// A pattern between 0 and 1.
fn leaf(r: &mut Rng, sky: bool) -> String {
    let q = if sky { "(p.nrm.xz + p.nrm.yy)" } else { "p.pos.xz" };
    let f = number(r, 0.03, 0.4);
    match r.below(9) {
        0 => format!("ws_noise2({q} * {f})"),
        1 => format!("ws_noise2({q}.yx * {f})"),
        2 => format!("(0.5 + 0.5 * sin({q}.x * {f}))"),
        3 => format!("(0.5 + 0.5 * cos({q}.y * {f}))"),
        4 => format!("(0.5 + 0.5 * sin(({q}.x + {q}.y) * {f}))"),
        5 => format!("ws_noise2(vec2f({q}.x - {q}.y, {q}.y) * {f})"),
        6 => format!("(0.5 + 0.5 * sin({q}.x * {f}) * cos({q}.y * {f}))"),
        7 => format!("ws_noise2({q} * {f} + vec2f(sin({q}.y * {f}), 0.0))"),
        _ => format!("abs(2.0 * ws_noise2({q} * {f}) - 1.0)"),
    }
}
fn pattern(r: &mut Rng, sky: bool) -> String {
    let (a, b) = (leaf(r, sky), leaf(r, sky));
    match r.below(6) {
        0 => format!("mix({a}, {b}, {})", number(r, 0.3, 0.7)),
        1 => format!("(({a} + {b}) * 0.5)"),
        2 => format!("abs({a} - {b})"),
        3 => format!("min({a}, {b})"),
        4 => format!("max({a}, {b})"),
        _ => format!("({a} * {b})"),
    }
}

fn wrapper(name: &str, r: &mut Rng, gain: [f64; 3]) -> String {
    let sky = name.contains("sky");
    let g = if sky { [1.0; 3] } else { gain };
    let mut out = format!(
        "fn surface_{name}(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {{\n  var s = {name}_core(p, m, z);\n"
    );
    for i in 0..3 {
        // Weak, and about 1 in the middle, so that the points' baked colours still fit.
        let (depth, p) = (number(r, 0.02, 0.07), pattern(r, sky));
        out += &format!("  let w{i} = 1.0 + ({p} - 0.5) * {depth};\n");
        out += match r.below(5) {
            0 => format!("  s.color = s.color * w{i};\n"),
            1 => format!("  s.rough = clamp(s.rough * w{i}, 0.03, 1.0);\n  s.color = s.color * vec3f(w{i}, 1.0, 1.0);\n"),
            2 => format!("  s.color = s.color * vec3f(1.0, w{i}, 1.0);\n"),
            3 => format!("  s.color = vec3f(s.color.xy, s.color.z * w{i});\n"),
            _ => format!("  s.color = s.color * vec3f(w{i}, w{i}, 1.0);\n"),
        }
        .as_str();
    }
    out + &format!(
        "  let g = vec3f({:.5}, {:.5}, {:.5});\n  s.color = s.color * g;\n  s.glow = s.glow * g;\n  return s;\n}}\n",
        g[0], g[1], g[2]
    )
}
/// Steps a wrapper adds, about, for the count that limits a group.
const NODES: u32 = 45;

pub struct Shaders {
    pub text: String,
    pub groups: Vec<ShaderGroup>,
    pub functions: Vec<ShaderFunction>,
}
pub fn vary(
    text: &str,
    groups: &[ShaderGroup],
    functions: &[ShaderFunction],
    r: &mut Rng,
    gain: [f64; 3],
) -> Fallible<Shaders> {
    let mut out = Shaders { text: String::new(), groups: groups.to_vec(), functions: functions.to_vec() };
    for g in &mut out.groups {
        let from = g.wgsl_offset as usize;
        let mut code = text[from..from + g.wgsl_len as usize].to_string();
        let own = g.first_function as usize..g.first_function as usize + g.function_count as usize;
        for f in &mut out.functions[own] {
            let name = name_of(f).to_string();
            let (old, new) = (format!("fn surface_{name}("), format!("fn {name}_core("));
            if code.matches(&old).count() != 1 {
                return Err(format!("shader {name} isn't there exactly once"));
            }
            code = code.replace(&old, &new);
            code += &format!("\n{}", wrapper(&name, r, gain));
            f.nodes += NODES;
            g.nodes += NODES;
        }
        g.wgsl_offset = out.text.len() as u32;
        g.wgsl_len = code.len() as u32;
        g.hash = hash16(code.as_bytes());
        out.text += &code;
    }
    Ok(out)
}
