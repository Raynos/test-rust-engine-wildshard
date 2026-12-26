//! Makes random zone shaders, each built differently, to test compiling honestly.
//!
//! Chrome and macOS both remember compiled code, so only a shader nobody has seen before
//! shows the real cost. This is a port of
//! `docs/research/experiments/shader-compile/bench/gen.mjs`, whose mix of operations
//! follows a count of the live zones' shaders. It writes the functions of
//! `docs/architecture.md` section 5.

use std::fmt::Write;

use gpu::wgsl::ZoneShader;

/// The same small random number generator as `gen.mjs` (mulberry32).
#[derive(Clone)]
pub struct Rng(u32);

impl Rng {
    pub fn new(seed: u32) -> Self {
        Rng(seed)
    }

    /// 0 up to, but not including, 1.
    pub fn unit(&mut self) -> f64 {
        self.0 = self.0.wrapping_add(0x6D2B_79F5);
        let s = self.0;
        let mut t = (s ^ (s >> 15)).wrapping_mul(1 | s);
        t = t.wrapping_add((t ^ (t >> 7)).wrapping_mul(61 | t)) ^ t;
        (t ^ (t >> 14)) as f64 / 4_294_967_296.0
    }

    pub fn below(&mut self, n: usize) -> usize {
        (self.unit() * n as f64) as usize
    }

    pub fn range(&mut self, from: f32, to: f32) -> f32 {
        from + (to - from) * self.unit() as f32
    }
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Kind {
    F,
    V2,
    V3,
}
use Kind::*;

#[derive(Clone, Copy, PartialEq, Eq)]
enum Stage {
    Move,
    Surface,
}

struct Value {
    text: String,
    used: bool,
}

struct Body<'a> {
    r: &'a mut Rng,
    name: &'a str,
    pools: [Vec<Value>; 3],
    out: String,
    made: usize,
}

impl Body<'_> {
    fn number(&mut self) -> String {
        format!("{:.3}", self.r.unit() * 4.0 + 0.05)
    }

    /// An earlier value, usually a recent or unused one.
    fn pick(&mut self, kind: Kind) -> String {
        let waiting = self.pools[kind as usize].iter().filter(|v| !v.used).count();
        let index = if waiting > 0 && self.r.unit() < 0.65 {
            let n = self.r.below(waiting);
            let pool = self.pools[kind as usize].iter().enumerate();
            pool.filter(|(_, v)| !v.used).nth(n).map_or(0, |(i, _)| i)
        } else {
            let n = self.pools[kind as usize].len();
            let back = (self.r.unit() * self.r.unit() * n as f64) as usize;
            (n - 1).saturating_sub(back)
        };
        let v = &mut self.pools[kind as usize][index];
        v.used = true;
        v.text.clone()
    }

    fn put(&mut self, kind: Kind, value: String) {
        let id = format!("x{}", self.made);
        self.made += 1;
        writeln!(self.out, "  let {id} = {value};").unwrap();
        self.pools[kind as usize].push(Value {
            text: id,
            used: false,
        });
    }

    fn any(&mut self) -> Kind {
        match self.r.unit() {
            x if x < 0.5 => F,
            x if x < 0.68 => V2,
            _ => V3,
        }
    }

    fn vector(&mut self) -> Kind {
        if self.r.unit() < 0.5 { V3 } else { V2 }
    }

    fn chance(&mut self, p: f64) -> bool {
        self.r.unit() < p
    }

    fn step(&mut self, stage: Stage, textures: &mut u32, noises: &mut usize, ops: usize) {
        let x = self.r.unit();
        let k = self.any();
        if x < 0.28 {
            let a = self.pick(k);
            let b = if self.chance(0.35) {
                self.number()
            } else {
                self.pick(k)
            };
            self.put(k, format!("{a} * {b}"));
        } else if x < 0.42 {
            let a = self.pick(k);
            let b = if self.chance(0.4) {
                self.number()
            } else {
                self.pick(k)
            };
            self.put(k, format!("{a} + {b}"));
        } else if x < 0.50 {
            let (a, b) = (self.pick(k), self.pick(k));
            self.put(k, format!("{a} - {b}"));
        } else if x < 0.53 {
            let (a, b, n) = (self.pick(F), self.pick(F), self.number());
            self.put(F, format!("{}_div({a}, {b} + {n})", self.name));
        } else if x < 0.58 {
            let (a, n) = (self.pick(k), self.number());
            self.put(k, format!("fract({a} * {n})"));
        } else if x < 0.63 {
            let (a, b, t) = (self.pick(k), self.pick(k), self.pick(F));
            self.put(k, format!("mix({a}, {b}, clamp({t}, 0.0, 1.0))"));
        } else if x < 0.67 {
            let f = if self.chance(0.6) { "max" } else { "min" };
            let (a, b) = (self.pick(k), self.pick(k));
            self.put(k, format!("{f}({a}, {b})"));
        } else if x < 0.71 {
            let v = if self.chance(0.6) { V3 } else { V2 };
            let (a, b) = (self.pick(v), self.pick(v));
            self.put(F, format!("dot({a}, {b})"));
        } else if x < 0.74 {
            let (a, b, c, n) = (self.pick(k), self.pick(k), self.pick(F), self.number());
            let sign = if self.chance(0.5) { "<" } else { ">" };
            self.put(k, format!("select({a}, {b}, {c} {sign} {n})"));
        } else if x < 0.775 {
            let (lo, hi) = (self.r.unit() * 0.5, self.r.unit() * 0.5 + 0.6);
            let a = self.pick(F);
            self.put(F, format!("smoothstep({lo:.3}, {hi:.3}, {a})"));
        } else if x < 0.81 {
            let v = self.vector();
            let a = self.pick(v);
            let part = ["x", "y"][self.r.below(2)];
            self.put(F, format!("{a}.{part}"));
        } else if x < 0.84 {
            let v = self.vector();
            let parts: Vec<_> = (0..if v == V3 { 3 } else { 2 })
                .map(|_| self.pick(F))
                .collect();
            self.put(v, format!("vec{}f({})", parts.len(), parts.join(", ")));
        } else if x < 0.87 {
            let f = if self.chance(0.6) { "sin" } else { "cos" };
            let (a, n) = (self.pick(k), self.number());
            self.put(k, format!("{f}({a} * {n})"));
        } else if x < 0.90 {
            let f = ["floor", "abs"][self.r.below(2)];
            let (a, n) = (self.pick(k), self.number());
            self.put(k, format!("{f}({a} * {n})"));
        } else if x < 0.92 {
            let (a, n) = (self.pick(F), self.number());
            self.put(F, format!("pow(clamp({a}, 0.0, 1.0), {n})"));
        } else if x < 0.93 {
            let a = self.pick(F);
            self.put(F, format!("exp(-abs({a}))"));
        } else if x < 0.945 {
            let a = self.pick(V3);
            self.put(V3, format!("normalize({a} + vec3f(0.01, 0.02, 0.03))"));
        } else if x < 0.955 {
            let v = self.vector();
            let a = self.pick(v);
            self.put(F, format!("length({a})"));
        } else if x < 0.965 && stage == Stage::Surface {
            if *textures < 4 {
                let (uv, n) = (self.pick(V2), self.number());
                self.put(
                    V3,
                    format!(
                        "ws_tex(m, {textures}u, {uv} * {n}, p.ddx_uv * {n}, p.ddy_uv * {n}).rgb"
                    ),
                );
                *textures += 1;
            }
        } else if x < 0.98 {
            if *noises < 1 + ops / 40 {
                *noises += 1;
                let (f, v) = if self.chance(0.7) {
                    ("ws_noise2", V2)
                } else {
                    ("ws_noise3", V3)
                };
                let (a, n) = (self.pick(v), self.number());
                self.put(F, format!("{f}({a} * {n})"));
            }
        } else {
            self.branch();
        }
    }

    /// A real branch with work of its own inside.
    fn branch(&mut self) {
        let (y, p, q, z) = (self.pick(F), self.pick(V2), self.pick(V3), self.pick(V3));
        let id = format!("x{}", self.made);
        self.made += 1;
        let n = self.number();
        writeln!(self.out, "  var {id} = {z};\n  if ({y} > {n}) {{").unwrap();
        let mut last = q;
        for i in 0..2 + self.r.below(5) {
            let n = self.number();
            let value = match self.r.below(5) {
                0 => format!("fract({last} * {n})"),
                1 => format!("{last} * ws_noise2({p} * {n})"),
                2 => format!("cross({last}, {z}) + {n}"),
                3 => format!("mix({last}, {z}, {n} * 0.2)"),
                _ => format!("abs(sin({last} + {n}))"),
            };
            last = format!("b{id}_{i}");
            writeln!(self.out, "    let {last} = {value};").unwrap();
        }
        writeln!(self.out, "    {id} = {last};\n  }}").unwrap();
        self.pools[V3 as usize].push(Value {
            text: id,
            used: false,
        });
    }

    /// Everything not used yet, so that no compiler can throw work away.
    fn leftovers(&self) -> (Vec<String>, Vec<String>) {
        let left = |k: Kind| {
            self.pools[k as usize]
                .iter()
                .filter(|v| !v.used)
                .map(|v| &v.text)
        };
        let mut ones: Vec<_> = left(F).map(|x| format!("fract({x})")).collect();
        ones.extend(left(V2).map(|x| format!("fract(dot({x}, vec2f(0.3, 0.7)))")));
        (ones, left(V3).map(|x| format!("fract({x})")).collect())
    }
}

fn function(r: &mut Rng, ops: usize, name: &str, stage: Stage) -> String {
    let given: Vec<(Kind, String)> = match stage {
        Stage::Move => [
            (F, "v.pos.x"),
            (F, "v.pos.y"),
            (F, "v.pos.z"),
            (V2, "v.pos.xz"),
            (V3, "v.pos"),
            (V3, "v.nrm"),
            (F, "v.time"),
        ]
        .map(|(k, s)| (k, s.to_string()))
        .into(),
        Stage::Surface => {
            let row = |r: &mut Rng, part: &str| format!("m.p[{}].{part}", r.below(8));
            vec![
                (F, "p.pos.y".into()),
                (V2, "p.uv".into()),
                (V2, "p.pos.xz".into()),
                (V3, "p.pos".into()),
                (V3, "p.nrm".into()),
                (V3, "p.col.rgb".into()),
                (F, "p.col.a".into()),
                (F, "p.time".into()),
                (V3, "p.view".into()),
                (F, row(r, "x")),
                (V3, row(r, "yzw")),
                (V2, row(r, "zw")),
            ]
        }
    };
    let mut pools = [Vec::new(), Vec::new(), Vec::new()];
    for (k, text) in given {
        pools[k as usize].push(Value { text, used: true });
    }
    let mut b = Body {
        r,
        name,
        pools,
        out: String::new(),
        made: 0,
    };
    let (mut textures, mut noises) = (0, 0);
    while b.made < ops {
        b.step(stage, &mut textures, &mut noises, ops);
    }
    let (ones, threes) = b.leftovers();
    let body = b.out;
    let sum = |list: &[String], third: usize, end: &str| {
        let part = list
            .iter()
            .enumerate()
            .filter(|(i, _)| i % 3 == third)
            .map(|(_, s)| s.as_str());
        part.chain([end]).collect::<Vec<_>>().join(" + ")
    };
    match stage {
        Stage::Move => {
            let all = |list: &[String], end: &str| {
                list.iter()
                    .map(String::as_str)
                    .chain([end])
                    .collect::<Vec<_>>()
                    .join(" + ")
            };
            format!(
                "fn move_{name}(v: VertexIn, m: MaterialRow, z: ZoneRow) -> vec3f {{\n{body}  \
                 let q = {};\n  let k = {};\n  \
                 return clamp(q * k * 0.05, vec3f(-0.5), vec3f(0.5));\n}}\n",
                all(&threes, "v.nrm * 0.1"),
                all(&ones, "0.1"),
            )
        }
        // The point colour stays the strongest part, so the picture can still be read.
        Stage::Surface => format!(
            "fn surface_{name}(p: PixelIn, m: MaterialRow, z: ZoneRow) -> Surface {{\n{body}  \
             var s: Surface;\n  \
             s.color = p.col.rgb * clamp(({}) * 0.35 + 0.35, vec3f(0.0), vec3f(1.6));\n  \
             s.rough = clamp({}, 0.2, 1.0);\n  \
             s.nrm = normalize(p.nrm + clamp(({}) * 0.15, vec3f(0.0), vec3f(0.4)));\n  \
             s.alpha = clamp({}, 0.0, 1.0);\n  \
             s.glow = clamp(({}) * 0.02, vec3f(0.0), vec3f(0.1)) * p.col.rgb;\n  \
             s.metal = clamp(({}) * 0.02, 0.0, 0.2);\n  s.lit = 0.0;\n  return s;\n}}\n",
            sum(&threes, 0, "vec3f(0.1)"),
            sum(&ones, 0, "0.2"),
            sum(&threes, 1, "vec3f(0.0)"),
            sum(&ones, 2, "0.9"),
            sum(&threes, 2, "vec3f(0.0)"),
            sum(&ones, 1, "0.0"),
        ),
    }
}

/// Which places in a group hold a shader that moves points: three of eight, close to the
/// 38% in the real zones. It is fixed, so one group can take another's place on screen.
pub fn moves(place: usize) -> bool {
    place < 3
}

/// `count` shaders of about `ops` operations each. The same seed gives the same group.
pub fn group(seed: u32, count: usize, ops: usize) -> Vec<ZoneShader> {
    let mut r = Rng::new(seed);
    (0..count)
        .map(|i| {
            let name = format!("g{seed:x}_{i}");
            let ops = ((ops as f64 * (0.6 + r.unit() * 0.8)).round() as usize).max(12);
            let mut wgsl = format!(
                "fn {name}_div(a: f32, b: f32) -> f32 {{ \
                 return a / select(b, 1e-4, abs(b) < 1e-4); }}\n"
            );
            wgsl += &function(&mut r, ops, &name, Stage::Surface);
            let moves = moves(i);
            if moves {
                wgsl += &function(&mut r, (ops / 4).max(8), &name, Stage::Move);
            }
            ZoneShader { name, wgsl, moves, far: false }
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use gpu::wgsl::{self, Alpha};
    use std::collections::HashSet;

    #[test]
    fn random_numbers_match_the_original() {
        // From `rng(7)` in gen.mjs.
        let mut r = Rng::new(7);
        let got: Vec<f64> = (0..3).map(|_| r.unit()).collect();
        assert_eq!(got, RNG_7);
    }
    const RNG_7: [f64; 3] = [0.011704753153026104, 0.06195825757458806, 0.97690763277933];

    #[test]
    fn every_group_is_valid() {
        for seed in 0..60 {
            let code = wgsl::group(&group(seed * 7919, 8, 150), Alpha::Solid);
            let module = naga::front::wgsl::parse_str(&code)
                .unwrap_or_else(|e| panic!("seed {seed}: {}", e.emit_to_string(&code)));
            naga::valid::Validator::new(
                naga::valid::ValidationFlags::all(),
                naga::valid::Capabilities::all(),
            )
            .validate(&module)
            .unwrap_or_else(|e| panic!("seed {seed}: {}", e.emit_to_string(&code)));
        }
    }

    /// Swaps every number and name for a mark, leaving only the structure.
    fn structure(code: &str) -> String {
        let mut out = String::new();
        let mut in_word = false;
        for c in code.chars() {
            let digit = c.is_ascii_digit() || (in_word && c == '.');
            if !digit {
                out.push(c);
            } else if !in_word {
                out.push('#');
            }
            in_word = digit;
        }
        out
    }

    #[test]
    fn every_shader_is_built_differently() {
        let mut seen = HashSet::new();
        for seed in 0..100 {
            for s in group(seed, 8, 150) {
                let body = s.wgsl.replace(&s.name, "NAME");
                assert!(
                    seen.insert(structure(&body)),
                    "seed {seed} repeats another shader"
                );
            }
        }
        assert_eq!(seen.len(), 800);
    }

    #[test]
    fn same_seed_same_shaders_and_a_realistic_size() {
        let a = wgsl::group(&group(5, 8, 150), Alpha::Solid);
        assert_eq!(a, wgsl::group(&group(5, 8, 150), Alpha::Solid));
        assert!((30_000..90_000).contains(&a.len()), "{} bytes", a.len());
    }
}
