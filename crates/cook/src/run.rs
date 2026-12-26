//! Runs a function of a zone's shader without a graphics card: naga reads the text that the page compiles, and this works
//! it out number by number, in 32 bits. For proofs about single points. It knows what a `move_NAME` needs and no more, and
//! says so by name when a text asks for something else.

use naga::{
    BinaryOperator as Op, Block, Expression as E, Function, Handle, Literal, MathFunction as M, Module, RelationalFunction,
    ScalarKind, Statement as S, Type, TypeInner, UnaryOperator,
};

pub type Result<T> = std::result::Result<T, String>;

#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Num {
    F(f32),
    I(i32),
    U(u32),
    B(bool),
}
use Num::{B, F, I, U};

#[derive(Clone, Debug, PartialEq)]
pub enum Value {
    One(Num),
    Row(Vec<Num>),
    /// A struct, an array or a matrix by columns.
    Many(Vec<Value>),
    /// A place in a local variable: which one, and the way into it.
    At(usize, Vec<usize>),
}
use Value::{At, Many, One, Row};

impl Value {
    pub fn row(v: &[f32]) -> Self {
        Row(v.iter().map(|v| F(*v)).collect())
    }
    pub fn floats(&self) -> Result<Vec<f32>> {
        let float = |n: &Num| if let F(v) = n { Ok(*v) } else { Err(format!("{n:?} isn't a float")) };
        match self {
            One(n) => Ok(vec![float(n)?]),
            Row(r) => r.iter().map(float).collect(),
            v => Err(format!("{v:?} isn't a row")),
        }
    }
    fn part(&self, i: usize) -> Result<Value> {
        match self {
            Row(r) => r.get(i).map(|n| One(*n)),
            Many(m) => m.get(i).cloned(),
            _ => None,
        }
        .ok_or_else(|| format!("no part {i}"))
    }
    fn put(&mut self, way: &[usize], v: Value) -> Result<()> {
        let Some((&i, rest)) = way.split_first() else {
            *self = v;
            return Ok(());
        };
        match self {
            Many(m) => m.get_mut(i).ok_or("no such part")?.put(rest, v),
            Row(r) => {
                let One(n) = v else { return Err("a row in a row".into()) };
                *r.get_mut(i).ok_or("no such part")? = n;
                Ok(())
            }
            _ => Err("nothing to store in".into()),
        }
    }
    fn yes(&self) -> Result<bool> {
        if let One(B(b)) = self { Ok(*b) } else { Err("a condition that is none".into()) }
    }
}

/// `f` for each number, and a single number beside a row counts for all of it.
fn each(list: &[&Value], f: &dyn Fn(&[Num]) -> Result<Num>) -> Result<Value> {
    if list.iter().any(|v| matches!(v, Many(_) | At(..))) {
        return Err("arithmetic with something that isn't a number or a row".into());
    }
    let Some(n) = list.iter().filter_map(|v| if let Row(r) = v { Some(r.len()) } else { None }).max() else {
        let all: Vec<Num> = list.iter().filter_map(|v| if let One(n) = v { Some(*n) } else { None }).collect();
        return f(&all).map(One);
    };
    let at = |k: usize| -> Result<Num> {
        let all: Result<Vec<Num>> = list
            .iter()
            .map(|v| match v {
                One(n) => Ok(*n),
                Row(r) => r.get(k).copied().ok_or("rows of two lengths".to_string()),
                _ => Err("no row".into()),
            })
            .collect();
        f(&all?)
    };
    (0..n).map(at).collect::<Result<_>>().map(Row)
}

fn binary(op: Op, a: Num, b: Num) -> Result<Num> {
    Ok(match (op, a, b) {
        (Op::Equal, a, b) => B(a == b),
        (Op::NotEqual, a, b) => B(a != b),
        (Op::Add, F(a), F(b)) => F(a + b),
        (Op::Subtract, F(a), F(b)) => F(a - b),
        (Op::Multiply, F(a), F(b)) => F(a * b),
        (Op::Divide, F(a), F(b)) => F(a / b),
        (Op::Modulo, F(a), F(b)) => F(a % b),
        (Op::Less, F(a), F(b)) => B(a < b),
        (Op::LessEqual, F(a), F(b)) => B(a <= b),
        (Op::Greater, F(a), F(b)) => B(a > b),
        (Op::GreaterEqual, F(a), F(b)) => B(a >= b),
        (Op::Add, U(a), U(b)) => U(a.wrapping_add(b)),
        (Op::Subtract, U(a), U(b)) => U(a.wrapping_sub(b)),
        (Op::Multiply, U(a), U(b)) => U(a.wrapping_mul(b)),
        (Op::Divide, U(a), U(b)) => U(a.checked_div(b).unwrap_or(a)),
        (Op::Modulo, U(a), U(b)) => U(a.checked_rem(b).unwrap_or(0)),
        (Op::Less, U(a), U(b)) => B(a < b),
        (Op::LessEqual, U(a), U(b)) => B(a <= b),
        (Op::Greater, U(a), U(b)) => B(a > b),
        (Op::GreaterEqual, U(a), U(b)) => B(a >= b),
        (Op::And, U(a), U(b)) => U(a & b),
        (Op::ExclusiveOr, U(a), U(b)) => U(a ^ b),
        (Op::InclusiveOr, U(a), U(b)) => U(a | b),
        (Op::ShiftLeft, U(a), U(b)) => U(a << (b & 31)),
        (Op::ShiftRight, U(a), U(b)) => U(a >> (b & 31)),
        (Op::Add, I(a), I(b)) => I(a.wrapping_add(b)),
        (Op::Subtract, I(a), I(b)) => I(a.wrapping_sub(b)),
        (Op::Multiply, I(a), I(b)) => I(a.wrapping_mul(b)),
        (Op::Less, I(a), I(b)) => B(a < b),
        (Op::LessEqual, I(a), I(b)) => B(a <= b),
        (Op::Greater, I(a), I(b)) => B(a > b),
        (Op::GreaterEqual, I(a), I(b)) => B(a >= b),
        (Op::And, I(a), I(b)) => I(a & b),
        (Op::LogicalAnd | Op::And, B(a), B(b)) => B(a && b),
        (Op::LogicalOr | Op::InclusiveOr, B(a), B(b)) => B(a || b),
        _ => return Err(format!("{op:?} of {a:?} and {b:?}")),
    })
}

fn math(fun: M, list: &[&Value]) -> Result<Value> {
    let floats = |i: usize| list.get(i).ok_or("an argument is missing")?.floats();
    let dot = |a: &[f32], b: &[f32]| a.iter().zip(b).map(|(a, b)| a * b).sum::<f32>();
    let one = |v: f32| Ok(One(F(v)));
    match fun {
        M::Dot => return one(dot(&floats(0)?, &floats(1)?)),
        M::Length => return one(floats(0).map(|a| dot(&a, &a).sqrt())?),
        M::Distance => {
            let d: Vec<f32> = floats(0)?.iter().zip(floats(1)?).map(|(a, b)| a - b).collect();
            return one(dot(&d, &d).sqrt());
        }
        M::Normalize => {
            let a = floats(0)?;
            let l = dot(&a, &a).sqrt();
            return Ok(Value::row(&a.iter().map(|v| v / l).collect::<Vec<_>>()));
        }
        M::Cross => {
            let (a, b) = (floats(0)?, floats(1)?);
            let c = |i: usize, k: usize| a[i] * b[k] - a[k] * b[i];
            return Ok(Value::row(&[c(1, 2), c(2, 0), c(0, 1)]));
        }
        _ => {}
    }
    each(list, &|n| {
        Ok(match (fun, n) {
            (M::Abs, [F(a)]) => F(a.abs()),
            (M::Abs, [I(a)]) => I(a.wrapping_abs()),
            (M::Min, [F(a), F(b)]) => F(a.min(*b)),
            (M::Max, [F(a), F(b)]) => F(a.max(*b)),
            (M::Clamp, [F(a), F(lo), F(hi)]) => F(a.max(*lo).min(*hi)),
            (M::Min, [U(a), U(b)]) => U(*a.min(b)),
            (M::Max, [U(a), U(b)]) => U(*a.max(b)),
            (M::Min, [I(a), I(b)]) => I(*a.min(b)),
            (M::Max, [I(a), I(b)]) => I(*a.max(b)),
            (M::Saturate, [F(a)]) => F(a.clamp(0.0, 1.0)),
            (M::Cos, [F(a)]) => F(a.cos()),
            (M::Sin, [F(a)]) => F(a.sin()),
            (M::Tan, [F(a)]) => F(a.tan()),
            (M::Atan2, [F(a), F(b)]) => F(a.atan2(*b)),
            (M::Ceil, [F(a)]) => F(a.ceil()),
            (M::Floor, [F(a)]) => F(a.floor()),
            (M::Round, [F(a)]) => F(a.round_ties_even()),
            (M::Fract, [F(a)]) => F(a - a.floor()),
            (M::Trunc, [F(a)]) => F(a.trunc()),
            (M::Exp, [F(a)]) => F(a.exp()),
            (M::Exp2, [F(a)]) => F(a.exp2()),
            (M::Log, [F(a)]) => F(a.ln()),
            (M::Log2, [F(a)]) => F(a.log2()),
            (M::Pow, [F(a), F(b)]) => F(a.powf(*b)),
            (M::Sign, [F(a)]) => F(if *a > 0.0 { 1.0 } else if *a < 0.0 { -1.0 } else { 0.0 }),
            (M::Fma, [F(a), F(b), F(c)]) => F(a * b + c),
            (M::Mix, [F(a), F(b), F(k)]) => F(a * (1.0 - k) + b * k),
            (M::Step, [F(e), F(v)]) => F(if v >= e { 1.0 } else { 0.0 }),
            (M::SmoothStep, [F(lo), F(hi), F(v)]) => {
                let t = ((v - lo) / (hi - lo)).clamp(0.0, 1.0);
                F(t * t * (3.0 - 2.0 * t))
            }
            (M::Sqrt, [F(a)]) => F(a.sqrt()),
            (M::InverseSqrt, [F(a)]) => F(1.0 / a.sqrt()),
            _ => return Err(format!("{fun:?} of {n:?}")),
        })
    })
}

fn turned(n: Num, kind: ScalarKind) -> Result<Num> {
    Ok(match (n, kind) {
        (F(v), ScalarKind::Float) => F(v),
        (I(v), ScalarKind::Float) => F(v as f32),
        (U(v), ScalarKind::Float) => F(v as f32),
        (B(v), ScalarKind::Float) => F(v as u8 as f32),
        (F(v), ScalarKind::Sint) => I(v as i32),
        (F(v), ScalarKind::Uint) => U(v as u32),
        (I(v), ScalarKind::Uint) => U(v as u32),
        (U(v), ScalarKind::Sint) => I(v as i32),
        (I(v), ScalarKind::Sint) => I(v),
        (U(v), ScalarKind::Uint) => U(v),
        (B(v), ScalarKind::Uint) => U(v as u32),
        (B(v), ScalarKind::Sint) => I(v as i32),
        _ => return Err(format!("{n:?} as {kind:?}")),
    })
}
fn bits(n: Num, kind: ScalarKind) -> Result<Num> {
    let raw = match n {
        F(v) => v.to_bits(),
        I(v) => v as u32,
        U(v) => v,
        B(_) => return Err("the bits of a yes or no".into()),
    };
    Ok(match kind {
        ScalarKind::Float => F(f32::from_bits(raw)),
        ScalarKind::Sint => I(raw as i32),
        ScalarKind::Uint => U(raw),
        _ => return Err(format!("bits as {kind:?}")),
    })
}

/// What the engine answers instead of its own function of that name.
pub type Asked<'a> = &'a dyn Fn(&str, &[Value]) -> Option<Result<Value>>;

pub struct Text {
    module: Module,
}

enum Then {
    On,
    Break,
    Continue,
    Back(Option<Value>),
}

struct Call<'a> {
    m: &'a Module,
    f: &'a Function,
    asked: Asked<'a>,
    args: Vec<Value>,
    locals: Vec<Value>,
    known: Vec<Option<Value>>,
    steps: u32,
}

impl Text {
    pub fn read(code: &str) -> Result<Self> {
        let module = naga::front::wgsl::parse_str(code).map_err(|e| e.message().to_string())?;
        Ok(Self { module })
    }
    pub fn call(&self, name: &str, args: Vec<Value>, asked: Asked) -> Result<Value> {
        let f = self.module.functions.iter().find(|(_, f)| f.name.as_deref() == Some(name));
        let (_, f) = f.ok_or_else(|| format!("no function {name}"))?;
        call(&self.module, f, args, asked).map_err(|e| format!("{name}: {e}"))
    }
}

fn call(m: &Module, f: &Function, args: Vec<Value>, asked: Asked) -> Result<Value> {
    if let Some(v) = f.name.as_deref().and_then(|n| asked(n, &args)) {
        return v;
    }
    let mut c = Call { m, f, asked, args, locals: vec![], known: vec![None; f.expressions.len()], steps: 0 };
    for (_, l) in f.local_variables.iter() {
        let v = match l.init {
            Some(e) => c.value(e)?,
            None => zero(m, l.ty)?,
        };
        c.locals.push(v);
    }
    match c.block(&f.body)? {
        Then::Back(Some(v)) => Ok(v),
        _ => Err("it gives nothing back".into()),
    }
}

fn zero(m: &Module, ty: Handle<Type>) -> Result<Value> {
    let none = |k: ScalarKind| match k {
        ScalarKind::Float | ScalarKind::AbstractFloat => F(0.0),
        ScalarKind::Sint | ScalarKind::AbstractInt => I(0),
        ScalarKind::Uint => U(0),
        ScalarKind::Bool => B(false),
    };
    Ok(match &m.types[ty].inner {
        TypeInner::Scalar(s) => One(none(s.kind)),
        TypeInner::Vector { size, scalar } => Row(vec![none(scalar.kind); *size as usize]),
        TypeInner::Matrix { columns, rows, scalar } => Many(vec![Row(vec![none(scalar.kind); *rows as usize]); *columns as usize]),
        TypeInner::Struct { members, .. } => Many(members.iter().map(|p| zero(m, p.ty)).collect::<Result<_>>()?),
        TypeInner::Array { base, size: naga::ArraySize::Constant(n), .. } => Many(vec![zero(m, *base)?; n.get() as usize]),
        t => return Err(format!("an empty {t:?}")),
    })
}

fn literal(l: Literal) -> Result<Value> {
    Ok(One(match l {
        Literal::F32(v) => F(v),
        Literal::AbstractFloat(v) => F(v as f32),
        Literal::U32(v) => U(v),
        Literal::I32(v) => I(v),
        Literal::AbstractInt(v) => I(v as i32),
        Literal::Bool(v) => B(v),
        l => return Err(format!("the number {l:?}")),
    }))
}

/// The value of a constant, from the module's own expressions.
fn fixed(m: &Module, e: Handle<E>) -> Result<Value> {
    match &m.global_expressions[e] {
        E::Literal(l) => literal(*l),
        E::Constant(c) => fixed(m, m.constants[*c].init),
        E::ZeroValue(t) => zero(m, *t),
        E::Compose { ty, components } => compose(m, *ty, components.iter().map(|c| fixed(m, *c)).collect::<Result<_>>()?),
        E::Splat { size, value } => splat(*size as usize, &fixed(m, *value)?),
        e => Err(format!("a constant from {e:?}")),
    }
}

fn splat(n: usize, v: &Value) -> Result<Value> {
    if let One(v) = v { Ok(Row(vec![*v; n])) } else { Err("a row of rows".into()) }
}

fn compose(m: &Module, ty: Handle<Type>, parts: Vec<Value>) -> Result<Value> {
    if !matches!(m.types[ty].inner, TypeInner::Vector { .. }) {
        return Ok(Many(parts));
    }
    let mut row = vec![];
    for p in parts {
        match p {
            One(n) => row.push(n),
            Row(r) => row.extend(r),
            _ => return Err("a row of something else".into()),
        }
    }
    Ok(Row(row))
}

impl Call<'_> {
    fn load(&self, v: Value) -> Result<Value> {
        let At(local, way) = v else { return Ok(v) };
        way.iter().try_fold(self.locals[local].clone(), |v, i| v.part(*i))
    }
    fn step(&self, base: Value, i: usize) -> Result<Value> {
        if let At(local, mut way) = base {
            way.push(i);
            return Ok(At(local, way));
        }
        base.part(i)
    }

    /// Worked out when its `Emit` comes, and what needs none when it is asked for.
    fn value(&mut self, h: Handle<E>) -> Result<Value> {
        if let Some(v) = &self.known[h.index()] {
            return Ok(v.clone());
        }
        let f = self.f;
        let v = match &f.expressions[h] {
            E::Literal(l) => literal(*l)?,
            E::Constant(c) => fixed(self.m, self.m.constants[*c].init)?,
            E::ZeroValue(t) => zero(self.m, *t)?,
            E::Compose { ty, components } => {
                let parts = components.iter().map(|c| self.value(*c)).collect::<Result<_>>()?;
                compose(self.m, *ty, parts)?
            }
            E::Access { base, index } => {
                let i = match self.value(*index)? {
                    One(U(i)) => i as usize,
                    One(I(i)) if i >= 0 => i as usize,
                    i => return Err(format!("part number {i:?}")),
                };
                let base = self.value(*base)?;
                self.step(base, i)?
            }
            E::AccessIndex { base, index } => {
                let base = self.value(*base)?;
                self.step(base, *index as usize)?
            }
            E::Splat { size, value } => splat(*size as usize, &self.value(*value)?)?,
            E::Swizzle { size, vector, pattern } => {
                let v = self.value(*vector)?;
                let part = |c: &naga::SwizzleComponent| match v.part(*c as usize)? {
                    One(n) => Ok(n),
                    _ => Err("parts of something that isn't a row".to_string()),
                };
                Row(pattern[..*size as usize].iter().map(part).collect::<Result<_>>()?)
            }
            E::FunctionArgument(i) => self.args[*i as usize].clone(),
            E::LocalVariable(l) => At(l.index(), vec![]),
            E::Load { pointer } => {
                let p = self.value(*pointer)?;
                self.load(p)?
            }
            E::Unary { op, expr } => {
                let v = self.value(*expr)?;
                each(&[&v], &|n| match (op, n) {
                    (UnaryOperator::Negate, [F(v)]) => Ok(F(-v)),
                    (UnaryOperator::Negate, [I(v)]) => Ok(I(v.wrapping_neg())),
                    (UnaryOperator::LogicalNot, [B(v)]) => Ok(B(!v)),
                    (UnaryOperator::BitwiseNot, [U(v)]) => Ok(U(!v)),
                    _ => Err(format!("{op:?} of {n:?}")),
                })?
            }
            E::Binary { op, left, right } => {
                let (a, b) = (self.value(*left)?, self.value(*right)?);
                match (op, &a, &b) {
                    // A matrix times a row: its columns, each as often as the row says.
                    (Op::Multiply, Many(columns), Row(r)) => {
                        let mut sum = Value::row(&vec![0.0; columns.first().map_or(Ok(0), |c| c.floats().map(|c| c.len()))?]);
                        for (c, k) in columns.iter().zip(r) {
                            let part = each(&[c, &One(*k)], &|n| binary(Op::Multiply, n[0], n[1]))?;
                            sum = each(&[&sum, &part], &|n| binary(Op::Add, n[0], n[1]))?;
                        }
                        sum
                    }
                    _ => each(&[&a, &b], &|n| binary(*op, n[0], n[1]))?,
                }
            }
            E::Select { condition, accept, reject } => {
                let (c, a, r) = (self.value(*condition)?, self.value(*accept)?, self.value(*reject)?);
                if let One(B(c)) = c { if c { a } else { r } } else { each(&[&c, &a, &r], &|n| Ok(if n[0] == B(true) { n[1] } else { n[2] }))? }
            }
            E::Relational { fun, argument } => match (fun, self.value(*argument)?) {
                (RelationalFunction::All, Row(r)) => One(B(r.iter().all(|v| *v == B(true)))),
                (RelationalFunction::Any, Row(r)) => One(B(r.contains(&B(true)))),
                (_, One(v)) => One(v),
                (f, _) => return Err(format!("{f:?}")),
            },
            E::Math { fun, arg, arg1, arg2, arg3 } => {
                let list = [Some(*arg), *arg1, *arg2, *arg3].into_iter().flatten();
                let list = list.map(|e| self.value(e)).collect::<Result<Vec<_>>>()?;
                math(*fun, &list.iter().collect::<Vec<_>>())?
            }
            E::As { expr, target } => each(&[&self.value(*expr)?], &|n| turned(n[0], target.kind))?,
            E::Bitcast { expr, ty } => {
                let kind = match &self.m.types[*ty].inner {
                    TypeInner::Scalar(s) | TypeInner::Vector { scalar: s, .. } => s.kind,
                    t => return Err(format!("bits as {t:?}")),
                };
                each(&[&self.value(*expr)?], &|n| bits(n[0], kind))?
            }
            e => return Err(format!("it asks for {e:?}")),
        };
        if f.expressions[h].needs_pre_emit() {
            self.known[h.index()] = Some(v.clone());
        }
        Ok(v)
    }

    fn block(&mut self, b: &Block) -> Result<Then> {
        for s in b.iter() {
            self.steps += 1;
            if self.steps > 100_000 {
                return Err("it doesn't end".into());
            }
            match s {
                S::Emit(range) => {
                    for h in range.clone() {
                        self.known[h.index()] = None;
                        self.known[h.index()] = Some(self.value(h)?);
                    }
                }
                S::Block(b) => match self.block(b)? {
                    Then::On => {}
                    t => return Ok(t),
                },
                S::If { condition, accept, reject } => match if self.value(*condition)?.yes()? { self.block(accept)? } else { self.block(reject)? } {
                    Then::On => {}
                    t => return Ok(t),
                },
                S::Loop { body, continuing, break_if } => loop {
                    match self.block(body)? {
                        Then::Break => break,
                        Then::Back(v) => return Ok(Then::Back(v)),
                        Then::On | Then::Continue => {}
                    }
                    self.block(continuing)?;
                    if let Some(e) = break_if
                        && self.value(*e)?.yes()?
                    {
                        break;
                    }
                },
                S::Break => return Ok(Then::Break),
                S::Continue => return Ok(Then::Continue),
                S::Return { value } => return Ok(Then::Back(value.map(|v| self.value(v)).transpose()?)),
                S::Store { pointer, value } => {
                    let v = self.value(*value)?;
                    let At(local, way) = self.value(*pointer)? else { return Err("it stores outside of itself".into()) };
                    self.locals[local].put(&way, v)?;
                }
                S::Call { function, arguments, result } => {
                    let args = arguments.iter().map(|a| self.value(*a)).collect::<Result<_>>()?;
                    let v = call(self.m, &self.m.functions[*function], args, self.asked)?;
                    if let Some(r) = result {
                        self.known[r.index()] = Some(v);
                    }
                }
                s => return Err(format!("it asks for {s:?}")),
            }
        }
        Ok(Then::On)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn says(body: &str) -> Vec<f32> {
        let none = |_: &str, _: &[Value]| None;
        Text::read(body).unwrap().call("f", vec![Value::row(&[1.5, -2.0, 0.25])], &none).unwrap().floats().unwrap()
    }
    #[test]
    fn a_text_is_worked_out_as_the_card_does_it() {
        assert_eq!(says("fn f(p: vec3f) -> vec3f { return p * 2.0 + vec3f(1.0, p.xy); }"), [4.0, -2.5, -1.5]);
        assert_eq!(says("fn f(p: vec3f) -> vec2f { var a = p.xz; a.x += 1.0; if (p.y < 0.0) { a.y = -a.y; } return a; }"), [2.5, -0.25]);
        assert_eq!(says("fn f(p: vec3f) -> f32 { var s = 0.0; for (var i = 0u; i < 4u; i++) { if (i == 2u) { continue; } s += f32(i) * p.x; } return s; }"), [6.0]);
        assert_eq!(says("fn g(a: f32) -> f32 { return smoothstep(0.0, 1.0, a); } fn f(p: vec3f) -> f32 { return g(p.z) + select(1.0, 2.0, p.x > 1.0); }"), [2.15625]);
        assert_eq!(says("const K = vec2f(3.0, 4.0); fn f(p: vec3f) -> f32 { return length(K) + f32(bitcast<u32>(1.0) >> 23u) + fract(p.y + .25); }"), [132.25]);
        assert_eq!(says("fn f(p: vec3f) -> vec2f { let m = mat2x2f(1.0, 2.0, 3.0, 4.0); return m * vec2f(p.x, 1.0); }"), [4.5, 7.0]);
    }
    #[test]
    fn what_it_does_not_know_it_names() {
        let t = Text::read("@group(0) @binding(0) var<storage, read> a: array<f32>; fn f(p: vec3f) -> f32 { return a[0]; }").unwrap();
        assert!(t.call("f", vec![Value::row(&[0.0; 3])], &|_, _| None).unwrap_err().contains("GlobalVariable"));
    }
}
