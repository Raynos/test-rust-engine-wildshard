//! Which pictures a zone's shaders read as numbers. Blocks round a picture by a few steps of 255, more so once `renew` has
//! packed it. In a colour nobody sees that. Where a shader takes a texel times 512 for a height, one step is 2 m, and
//! what it decides by it goes wrong: a street had dark bands from that. Such a picture has to be marked with
//! `exact()`, and whoever forgot it hears of it here.
//!
//! Every texel is followed through the shader, with how far the result moves while the texel goes from 0 to 1. That is
//! 512 there, and 0.4 for a noise that shifts an edge a little. Where the shader then decides, it is compared with how wide
//! the edge is: `smoothstep(1.0, 3.0, x)` is 2 wide, `step` and `<` have no width.

use crate::wspack::{Pack, Result, ShaderModule, Wrap};
use format::zone::half;
use gpu::wgsl::{self, ZoneShader};
use naga::{
    BinaryOperator as Bin, Block, Expression as E, Function, Handle, Literal, MathFunction as M,
    Module, ScalarKind, Statement as S, TypeInner,
};
use std::collections::{BTreeMap, BTreeSet, HashMap};

/// A picture of numbers is made this much larger at least: its steps are metres, turns or places in a list. Colours, normals
/// and masks stay below, however sharp the edge is that a shader cuts out of them.
const LARGE: f64 = 3.0;
/// And 4 steps of 255 move the edge by a quarter of its width.
const STEEP: f64 = 16.0;

/// Slot of the material and channel, and how far this value moves with it.
type From = BTreeMap<(u32, u8), f64>;
/// One channel of a value.
#[derive(Clone, Debug, Default, PartialEq)]
struct Part {
    is: Option<f64>,
    from: From,
}
/// A number has one part, a vector two to four. Anything larger is taken as its rows laid over each other.
type Value = Vec<Part>;

/// A place where a shader decides by a texel.
#[derive(Clone, Debug, PartialEq)]
pub struct Found {
    pub slot: u32,
    pub channel: u8,
    /// How far it moves with the texel, and the width of the edge: 0 is a hard one.
    pub moves: f64,
    pub width: f64,
    /// Line of the shader's own text, from 1 on, and what it says.
    pub line: usize,
    pub text: String,
}
impl Found {
    fn counts(&self) -> bool {
        self.moves >= LARGE && self.moves >= STEEP * self.width
    }
}

fn known(v: f64) -> Value {
    vec![Part {
        is: Some(v),
        from: From::new(),
    }]
}
fn most(to: &mut From, from: &From, by: f64) {
    for (k, v) in from {
        let has = to.entry(*k).or_default();
        *has = has.max(v * by);
    }
}
/// Both at once, channel by channel. One number goes with every channel.
fn pair(a: &Value, b: &Value, f: impl Fn(&Part, &Part) -> Part) -> Value {
    let at = |v: &Value, i: usize| v.get(i).or(v.first()).cloned().unwrap_or_default();
    (0..a.len().max(b.len()))
        .map(|i| f(&at(a, i), &at(b, i)))
        .collect()
}
/// Either of them.
fn either(a: &Part, b: &Part) -> Part {
    let mut from = a.from.clone();
    most(&mut from, &b.from, 1.0);
    Part {
        is: a.is.filter(|v| b.is == Some(*v)),
        from,
    }
}
fn plus(a: &Part, b: &Part, sign: f64) -> Part {
    let mut from = a.from.clone();
    b.from
        .iter()
        .for_each(|(k, v)| *from.entry(*k).or_default() += v);
    Part {
        is: a.is.zip(b.is).map(|(a, b)| a + sign * b),
        from,
    }
}
/// What isn't known counts as 1: weights and light are.
fn times(a: &Part, b: &Part) -> Part {
    let mut from = From::new();
    most(&mut from, &a.from, b.is.unwrap_or(1.0).abs());
    most(&mut from, &b.from, a.is.unwrap_or(1.0).abs());
    Part {
        is: a.is.zip(b.is).map(|(a, b)| a * b),
        from,
    }
}
fn all(v: &Value) -> Part {
    v.iter()
        .skip(1)
        .fold(v.first().cloned().unwrap_or_default(), |a, b| either(&a, b))
}
fn sum(v: &Value) -> Part {
    v.iter()
        .skip(1)
        .fold(v.first().cloned().unwrap_or_default(), |a, b| {
            plus(&a, b, 1.0)
        })
}
/// The value itself isn't known any more.
fn lost(v: Value) -> Value {
    v.into_iter().map(|p| Part { is: None, ..p }).collect()
}

struct Reader<'a> {
    module: &'a Module,
    code: &'a str,
    /// Where the shader's own text lies in `code`.
    own: std::ops::Range<usize>,
    /// What a function gave back for these arguments.
    done: HashMap<(Handle<Function>, String), Value>,
    found: Vec<Found>,
}

/// One call of a function.
struct Call<'f> {
    f: &'f Function,
    args: Vec<Value>,
    values: Vec<Option<Value>>,
    locals: HashMap<Handle<naga::LocalVariable>, Value>,
    gives: Option<Value>,
}

impl<'a> Reader<'a> {
    fn call(&mut self, which: Handle<Function>, args: Vec<Value>) -> Value {
        let module = self.module;
        let f = &module.functions[which];
        let name = f.name.as_deref().unwrap_or_default();
        if matches!(name, "ws_tex" | "ws_near" | "ws_wide" | "ws_long") {
            let slot = args.get((name == "ws_tex") as usize).and_then(|s| s.first()?.is);
            let part = |c: u8| Part {
                is: None,
                from: slot.map(|s| ((s as u32, c), 1.0)).into_iter().collect(),
            };
            return (0..4).map(part).collect();
        }
        // The same in parts: the first says which picture, the others hand it on. What a shader keeps in a variable in between is
        // lost here, as all numbers in variables are. `ws_spot_sure` is for pictures of numbers, like `ws_sure`: nothing to say.
        match name {
            "ws_once" => return vec![args.get(1).and_then(|s| s.first().cloned()).unwrap_or_default()],
            "ws_other" | "ws_spot" => return args.first().cloned().unwrap_or_default(),
            _ => {}
        }
        // The engine's own functions: noise, light and fog.
        if name.starts_with("ws_") {
            return vec![Part::default(); 4];
        }
        let key = (which, format!("{args:?}"));
        if let Some(v) = self.done.get(&key) {
            return v.clone();
        }
        let mut c = Call {
            f,
            args,
            values: vec![None; f.expressions.len()],
            locals: HashMap::new(),
            gives: None,
        };
        for (h, v) in f.local_variables.iter() {
            if let Some(init) = v.init {
                let v = self.value(&mut c, init);
                c.locals.insert(h, v);
            }
        }
        // Twice, so that what a loop's end wrote is known at its start.
        for _ in 0..2 {
            c.values.fill(None);
            self.block(&mut c, &f.body);
        }
        let v = c.gives.unwrap_or_default();
        self.done.insert(key, v.clone());
        v
    }

    fn block(&mut self, c: &mut Call<'a>, b: &Block) {
        for s in b {
            match s {
                S::Emit(range) => range.clone().for_each(|h| drop(self.value(c, h))),
                S::Block(b) => self.block(c, b),
                S::If { accept, reject, .. } => {
                    self.block(c, accept);
                    self.block(c, reject);
                }
                S::Switch { cases, .. } => cases.iter().for_each(|k| self.block(c, &k.body)),
                S::Loop {
                    body, continuing, ..
                } => {
                    self.block(c, body);
                    self.block(c, continuing);
                }
                S::Return { value: Some(v) } => {
                    let v = self.value(c, *v);
                    c.gives = Some(match c.gives.take() {
                        Some(old) => pair(&old, &v, either),
                        None => v,
                    });
                }
                S::Store { pointer, value } => {
                    let v = self.value(c, *value);
                    self.store(c, *pointer, v);
                }
                S::Call {
                    function,
                    arguments,
                    result,
                } => {
                    let args = arguments.iter().map(|a| self.value(c, *a)).collect();
                    let v = self.call(*function, args);
                    if let Some(r) = result {
                        c.values[r.index()] = Some(v);
                    }
                }
                _ => {}
            }
        }
    }

    /// A variable keeps what any store gave it, since a branch may not have been taken.
    fn store(&mut self, c: &mut Call<'a>, to: Handle<naga::Expression>, v: Value) {
        let (var, part) = match c.f.expressions[to] {
            E::LocalVariable(var) => (var, None),
            E::AccessIndex { base, index } => match c.f.expressions[base] {
                E::LocalVariable(var) if self.is_vector(c.f.local_variables[var].ty) => {
                    (var, Some(index as usize))
                }
                E::LocalVariable(var) => (var, None),
                _ => return,
            },
            E::Access { base, .. } => match c.f.expressions[base] {
                E::LocalVariable(var) => (var, None),
                _ => return,
            },
            _ => return,
        };
        let v = lost(v);
        let has = c.locals.entry(var).or_default();
        if let Some(i) = part {
            has.resize(has.len().max(i + 1), Part::default());
            let new = either(&has[i], &all(&v));
            has[i] = Part { is: None, ..new };
        } else {
            *has = if has.is_empty() {
                v
            } else {
                lost(pair(has, &v, either))
            };
        }
    }

    fn is_vector(&self, ty: Handle<naga::Type>) -> bool {
        matches!(self.module.types[ty].inner, TypeInner::Vector { .. })
    }

    fn constant(&self, h: Handle<naga::Expression>) -> Value {
        match &self.module.global_expressions[h] {
            E::Literal(l) => literal(l),
            E::Constant(k) => self.constant(self.module.constants[*k].init),
            E::Compose { components, .. } => components
                .iter()
                .flat_map(|c| self.constant(*c))
                .take(4)
                .collect(),
            E::Splat { size, value } => vec![all(&self.constant(*value)); *size as usize],
            _ => vec![Part::default()],
        }
    }

    fn value(&mut self, c: &mut Call<'a>, h: Handle<naga::Expression>) -> Value {
        if let Some(v) = &c.values[h.index()] {
            return v.clone();
        }
        let v = self.work_out(c, h);
        c.values[h.index()] = Some(v.clone());
        v
    }

    fn work_out(&mut self, c: &mut Call<'a>, h: Handle<naga::Expression>) -> Value {
        let f = c.f;
        match &f.expressions[h] {
            E::Literal(l) => literal(l),
            E::Constant(k) => self.constant(self.module.constants[*k].init),
            E::ZeroValue(_) => known(0.0),
            E::FunctionArgument(i) => c.args.get(*i as usize).cloned().unwrap_or_default(),
            E::Compose { ty, components } => {
                let parts: Vec<Value> = components.iter().map(|k| self.value(c, *k)).collect();
                if self.is_vector(*ty) {
                    // Each brings as many channels as it has.
                    parts.into_iter().flatten().collect()
                } else {
                    lost(
                        parts
                            .into_iter()
                            .reduce(|a, b| pair(&a, &b, either))
                            .unwrap_or_default(),
                    )
                }
            }
            E::Splat { size, value } => vec![all(&self.value(c, *value)); *size as usize],
            E::Swizzle {
                size,
                vector,
                pattern,
            } => {
                let v = self.value(c, *vector);
                pattern[..*size as usize]
                    .iter()
                    .map(|p| {
                        v.get(*p as usize)
                            .or(v.first())
                            .cloned()
                            .unwrap_or_default()
                    })
                    .collect()
            }
            E::Access { base, .. } => {
                let v = self.value(c, *base);
                if v.len() > 1 {
                    lost(vec![all(&v); 4])
                } else {
                    lost(v)
                }
            }
            E::AccessIndex { base, index } => {
                let v = self.value(c, *base);
                if self.holds_vector(f, *base) {
                    vec![
                        v.get(*index as usize)
                            .or(v.first())
                            .cloned()
                            .unwrap_or_default(),
                    ]
                } else {
                    v
                }
            }
            E::LocalVariable(v) => c.locals.get(v).cloned().unwrap_or_default(),
            E::Load { pointer } => self.value(c, *pointer),
            E::Unary { expr, .. } => self
                .value(c, *expr)
                .into_iter()
                .map(|p| Part {
                    is: p.is.map(|v| -v),
                    ..p
                })
                .collect(),
            E::Binary { op, left, right } => {
                let (a, b) = (self.value(c, *left), self.value(c, *right));
                match op {
                    Bin::Add => pair(&a, &b, |a, b| plus(a, b, 1.0)),
                    Bin::Subtract => pair(&a, &b, |a, b| plus(a, b, -1.0)),
                    Bin::Multiply => pair(&a, &b, times),
                    Bin::Divide => pair(&a, &b, |a, b| {
                        let turned = b.is.filter(|v| *v != 0.0).map(|v| 1.0 / v);
                        times(
                            a,
                            &Part {
                                is: turned,
                                from: b.from.clone(),
                            },
                        )
                    }),
                    Bin::Equal
                    | Bin::NotEqual
                    | Bin::Less
                    | Bin::LessEqual
                    | Bin::Greater
                    | Bin::GreaterEqual => {
                        // `if (wet > 0.0)` only asks whether there is any, and saves the work if not.
                        let nothing =
                            |v: &Value| v.iter().all(|p| p.is.is_some_and(|v| v.abs() < 0.02));
                        if !nothing(&a) && !nothing(&b) {
                            self.edge(f, h, &pair(&a, &b, |a, b| plus(a, b, -1.0)), 0.0);
                        }
                        vec![Part::default(); a.len().max(b.len())]
                    }
                    _ => lost(pair(&a, &b, either)),
                }
            }
            E::Select { accept, reject, .. } => {
                let (a, b) = (self.value(c, *accept), self.value(c, *reject));
                pair(&a, &b, either)
            }
            E::Math {
                fun,
                arg,
                arg1,
                arg2,
                ..
            } => {
                let a = self.value(c, *arg);
                let b = arg1.map(|x| self.value(c, x)).unwrap_or_default();
                let d = arg2.map(|x| self.value(c, x)).unwrap_or_default();
                self.math(f, h, *fun, a, b, d)
            }
            E::As { expr, target } => {
                let v = self.value(c, *expr);
                if matches!(target.kind, ScalarKind::Uint | ScalarKind::Sint) {
                    self.edge(f, h, &v, 0.0);
                }
                v
            }
            E::Derivative { expr, .. } | E::Relational { argument: expr, .. } => {
                lost(self.value(c, *expr))
            }
            // What a call gave is put there by `block`.
            _ => vec![Part::default(); 4],
        }
    }

    fn math(
        &mut self,
        f: &Function,
        h: Handle<naga::Expression>,
        fun: M,
        a: Value,
        b: Value,
        d: Value,
    ) -> Value {
        match fun {
            M::Step => {
                self.edge(f, h, &pair(&a, &b, |a, b| plus(a, b, -1.0)), 0.0);
                vec![Part::default(); a.len().max(b.len())]
            }
            M::SmoothStep => {
                let width = |i: usize| {
                    Some((b.get(i).or(b.first())?.is? - a.get(i).or(a.first())?.is?).abs())
                };
                for (i, x) in d.iter().enumerate() {
                    // Between edges that aren't known it is as if they were 1 apart.
                    self.edge(f, h, &vec![x.clone()], width(i).unwrap_or(1.0));
                }
                let soft = |(i, x): (usize, &Part)| {
                    let by = 1.5 / width(i).unwrap_or(1.0).max(1e-9);
                    // It ends at 0 and 1, however steep it is.
                    Part {
                        is: None,
                        from: x
                            .from
                            .iter()
                            .map(|(k, v)| (*k, (v * by).min(1.0)))
                            .collect(),
                    }
                };
                d.iter().enumerate().map(soft).collect()
            }
            M::Floor | M::Ceil | M::Round | M::Trunc | M::Fract => {
                self.edge(f, h, &a, 0.0);
                if fun == M::Fract {
                    a.into_iter()
                        .map(|p| Part {
                            is: None,
                            from: p.from.into_iter().map(|(k, v)| (k, v.min(1.0))).collect(),
                        })
                        .collect()
                } else {
                    lost(a)
                }
            }
            M::Mix => {
                let apart = pair(&b, &a, |b, a| Part {
                    is: b.is.zip(a.is).map(|(b, a)| b - a),
                    from: From::new(),
                });
                pair(&pair(&a, &b, either), &pair(&d, &apart, times), |x, y| {
                    Part {
                        is: None,
                        ..plus(x, y, 1.0)
                    }
                })
            }
            M::Dot => vec![sum(&pair(&a, &b, times))],
            M::Length | M::Distance => vec![Part {
                is: None,
                ..sum(&if b.is_empty() {
                    a
                } else {
                    pair(&a, &b, |a, b| plus(a, b, -1.0))
                })
            }],
            M::Abs => a
                .into_iter()
                .map(|p| Part {
                    is: p.is.map(f64::abs),
                    ..p
                })
                .collect(),
            M::Min => pair(&a, &b, |a, b| Part {
                is: a.is.zip(b.is).map(|(a, b)| a.min(b)),
                ..either(a, b)
            }),
            M::Max => pair(&a, &b, |a, b| Part {
                is: a.is.zip(b.is).map(|(a, b)| a.max(b)),
                ..either(a, b)
            }),
            M::Fma => pair(&pair(&a, &b, times), &d, |a, b| plus(a, b, 1.0)),
            // At most 1 long, or 1 high.
            M::Normalize | M::Sin | M::Cos | M::Saturate => a
                .into_iter()
                .map(|p| Part {
                    is: None,
                    from: p.from.into_iter().map(|(k, v)| (k, v.min(1.0))).collect(),
                })
                .collect(),
            _ => {
                let v = if b.is_empty() {
                    a
                } else {
                    pair(&a, &b, either)
                };
                lost(if d.is_empty() {
                    v
                } else {
                    pair(&v, &d, either)
                })
            }
        }
    }

    /// Does this give a vector, or a place that holds one?
    fn holds_vector(&self, f: &Function, h: Handle<naga::Expression>) -> bool {
        match &f.expressions[h] {
            E::LocalVariable(v) => self.is_vector(f.local_variables[*v].ty),
            E::FunctionArgument(i) => self.is_vector(f.arguments[*i as usize].ty),
            E::Load { pointer } => self.holds_vector(f, *pointer),
            E::Compose { ty, .. } | E::ZeroValue(ty) => self.is_vector(*ty),
            E::CallResult(k) => self.module.functions[*k]
                .result
                .as_ref()
                .is_some_and(|r| self.is_vector(r.ty)),
            // A field of a struct, or a row of an array.
            E::AccessIndex { .. } | E::Access { .. } => false,
            _ => true,
        }
    }

    fn edge(&mut self, f: &Function, h: Handle<naga::Expression>, v: &Value, width: f64) {
        for (&(slot, channel), &moves) in v.iter().flat_map(|p| &p.from) {
            let at = f
                .expressions
                .get_span(h)
                .to_range()
                .filter(|r| self.own.contains(&r.start));
            let before = at.map_or(0, |r| r.start - self.own.start);
            let text = &self.code[self.own.clone()];
            let line = text[..before].matches('\n').count();
            let found = Found {
                slot,
                channel,
                moves,
                width,
                line: line + 1,
                text: text.lines().nth(line).unwrap_or_default().trim().into(),
            };
            if !self.found.contains(&found) {
                self.found.push(found);
            }
        }
    }
}

fn literal(l: &Literal) -> Value {
    known(match *l {
        Literal::F64(v) | Literal::AbstractFloat(v) => v,
        Literal::F32(v) => v.into(),
        Literal::U32(v) => v.into(),
        Literal::I32(v) => v.into(),
        Literal::AbstractInt(v) => v as f64,
        Literal::Bool(v) => v.into(),
        _ => return vec![Part::default()],
    })
}

/// Every place where this shader decides by a texel. None if its text can't be read.
pub fn read(s: &ShaderModule) -> Option<Vec<Found>> {
    let own = ZoneShader {
        name: s.name.clone(),
        wgsl: s.wgsl.clone(),
        moves: s.wgsl.contains(&format!("fn move_{}(", s.name)),
    };
    let code = wgsl::group(std::slice::from_ref(&own), wgsl::Alpha::Solid);
    let code = wgsl::Uses::from_bits(0).code(&code);
    let module = naga::front::wgsl::parse_str(&code).ok()?;
    let begins = code.find(&s.wgsl)?;
    let mut r = Reader {
        module: &module,
        code: &code,
        own: begins..begins + s.wgsl.len(),
        done: HashMap::new(),
        found: Vec::new(),
    };
    for start in ["surface", "far", "move"] {
        let name = format!("{start}_{}", s.name);
        if let Some((h, f)) = module
            .functions
            .iter()
            .find(|(_, f)| f.name.as_deref() == Some(&name))
        {
            r.call(h, vec![vec![Part::default(); 4]; f.arguments.len()]);
        }
    }
    Some(r.found)
}

/// A picture that isn't marked, and the steepest place where a shader takes its texels as numbers.
pub struct Unmarked {
    pub texture: usize,
    pub channel: u8,
    pub shader: String,
    pub found: Found,
}

/// Pictures that have to be marked with `exact()`, each channel once.
pub fn unmarked(pack: &Pack) -> Vec<Unmarked> {
    let j = &pack.json;
    let mut out: BTreeMap<(usize, u8), Unmarked> = BTreeMap::new();
    for (i, s) in j.shaders.iter().enumerate() {
        let found: Vec<Found> = read(s)
            .unwrap_or_default()
            .into_iter()
            .filter(Found::counts)
            .collect();
        for m in j
            .materials
            .iter()
            .filter_map(|m| m.surface.as_ref())
            .filter(|m| m.shader == i)
        {
            for f in &found {
                let Some(&texture) = m.textures.get(f.slot as usize) else {
                    continue;
                };
                // One that repeats is a grain, and nobody knows where that should be.
                if j.textures
                    .get(texture)
                    .is_none_or(|t| t.exact || t.wrap == Wrap::Repeat || t.w.max(t.h) <= 4)
                {
                    continue;
                }
                let steep = |f: &Found| {
                    if f.width > 0.0 {
                        f.moves / f.width
                    } else {
                        f.moves * STEEP
                    }
                };
                let has = out.get(&(texture, f.channel));
                if has.is_none_or(|h| steep(&h.found) < steep(f)) {
                    out.insert(
                        (texture, f.channel),
                        Unmarked {
                            texture,
                            channel: f.channel,
                            shader: s.name.clone(),
                            found: f.clone(),
                        },
                    );
                }
            }
        }
    }
    out.into_values().collect()
}

/// A line for the cook's report for each picture that `unmarked` finds.
pub fn told(pack: &Pack) -> Vec<String> {
    let mut by: BTreeMap<usize, Vec<Unmarked>> = BTreeMap::new();
    unmarked(pack)
        .into_iter()
        .for_each(|u| by.entry(u.texture).or_default().push(u));
    let line = |(texture, list): (usize, Vec<Unmarked>)| {
        let u = list
            .iter()
            .max_by(|a, b| a.found.moves.total_cmp(&b.found.moves))?;
        let f = &u.found;
        let channels: String = list
            .iter()
            .map(|u| char::from(b"rgba"[usize::from(u.channel & 3)]))
            .collect();
        Some(format!(
            "shader '{}' takes '{}' ({channels}) for numbers: from black to white is {:.1} there, and it decides by it. A picture loses \
             some steps of 255 in the file. Give each such channel a picture of its own with exact().\n  line {} of its WGSL: {}",
            u.shader, pack.json.textures[texture].name, f.moves, f.line, f.text
        ))
    };
    by.into_iter().filter_map(line).collect()
}

/// A value of the points that is a whole number everywhere and doesn't fit the file.
struct Large<'a> {
    material: usize,
    name: &'a str,
    part: usize,
    lost: usize,
    points: usize,
    /// One of the lost, and what becomes of it.
    one: [f32; 2],
}

/// A line for each such value, by material and name. The file holds them as 16-bit floats, which take every whole number up
/// to 2,048, and above that only each second, fourth and so on.
pub fn too_large(pack: &Pack) -> Result<Vec<String>> {
    let j = &pack.json;
    let mut worn: Vec<BTreeSet<usize>> = vec![BTreeSet::new(); j.meshes.len()];
    for i in &j.instances {
        worn[i.mesh].insert(i.material);
    }
    for f in &j.fields {
        for &m in &f.meshes {
            worn[m].insert(f.material);
        }
    }
    let kept = |v: f32| half::decode(half::encode(v));
    let mut found: Vec<Large> = Vec::new();
    for (m, worn) in j.meshes.iter().zip(&worn) {
        let own = m.extra.iter().flatten().map(|e| (e.name.as_str(), e.size as usize, e.data));
        for (name, size, data) in own.chain(m.col.map(|c| ("color", 4, c))) {
            let list = pack.floats(data, size, name)?;
            for part in 0..size {
                let values = || list.iter().skip(part).step_by(size).copied();
                let mut off = values().filter(|v| kept(*v) != *v);
                let Some(one) = off.next().filter(|_| values().all(|v| v.fract() == 0.0)) else { continue };
                let (lost, points) = (1 + off.count(), values().len());
                for &material in worn {
                    match found.iter_mut().find(|f| (f.material, f.name, f.part) == (material, name, part)) {
                        Some(f) => (f.lost, f.points) = (f.lost + lost, f.points + points),
                        None => found.push(Large { material, name, part, lost, points, one: [one, kept(one)] }),
                    }
                }
            }
        }
    }
    let line = |f: &Large| {
        format!(
            "zone '{}', material '{}': '{}'[{}] is a whole number everywhere, and {} of {} points lose theirs, {} becomes {}: the \
             file holds whole numbers up to 2,048. Pack less into one value",
            j.zone.slug, j.materials[f.material].name, f.name, f.part, f.lost, f.points, f.one[0], f.one[1]
        )
    };
    Ok(found.iter().map(line).collect())
}
