//! Values as a browser has them: numbers, texts, objects with named fields, lists and functions.
//!
//! They live on one thread, like in a browser. What goes to another one becomes a `thread::Parcel`.

use std::any::Any;
use std::cell::RefCell;
use std::fmt;
use std::marker::PhantomData;
use std::ops::Deref;
use std::rc::Rc;
use std::sync::Arc;

#[derive(Clone, Default)]
pub struct JsValue(pub(crate) V);

#[derive(Clone, Default)]
pub(crate) enum V {
    #[default]
    Undefined,
    Null,
    Bool(bool),
    Num(f64),
    Str(Arc<str>),
    Obj(Rc<Obj>),
}

/// An object: its fields in the order in which they came, and what it is besides.
pub(crate) struct Obj {
    fields: RefCell<Vec<(Arc<str>, JsValue)>>,
    pub kind: Kind,
}

/// Objects have few fields, so a list is quicker than a map.
pub(crate) enum Kind {
    Plain,
    List(RefCell<Vec<JsValue>>),
    Call(Call),
    /// Something of this crate's own, such as a buffer or a promise.
    Host(Box<dyn Any>),
}

type Said = Result<JsValue, JsValue>;
/// `this`, and what it is called with.
pub(crate) type Call = Box<dyn Fn(&JsValue, &[JsValue]) -> Said>;

impl JsValue {
    pub const UNDEFINED: JsValue = JsValue(V::Undefined);
    pub const NULL: JsValue = JsValue(V::Null);

    /// Named like the browser's.
    #[allow(clippy::should_implement_trait)]
    pub fn from_str(s: &str) -> JsValue {
        JsValue(V::Str(s.into()))
    }

    pub(crate) fn object(kind: Kind) -> JsValue {
        let fields = RefCell::default();
        JsValue(V::Obj(Rc::new(Obj { fields, kind })))
    }
    pub(crate) fn host(what: impl Any) -> JsValue {
        Self::object(Kind::Host(Box::new(what)))
    }
    pub(crate) fn call(f: impl Fn(&JsValue, &[JsValue]) -> Said + 'static) -> JsValue {
        Self::object(Kind::Call(Box::new(f)))
    }

    pub(crate) fn obj(&self) -> Option<&Rc<Obj>> {
        match &self.0 {
            V::Obj(o) => Some(o),
            _ => None,
        }
    }
    /// What it is of this crate's own, if it is that.
    pub(crate) fn as_host<T: 'static>(&self) -> Option<&T> {
        match &self.obj()?.kind {
            Kind::Host(h) => h.downcast_ref(),
            _ => None,
        }
    }
    pub(crate) fn as_list(&self) -> Option<&RefCell<Vec<JsValue>>> {
        match &self.obj()?.kind {
            Kind::List(l) => Some(l),
            _ => None,
        }
    }
    pub(crate) fn text(&self) -> Option<&Arc<str>> {
        match &self.0 {
            V::Str(s) => Some(s),
            _ => None,
        }
    }

    pub(crate) fn field(&self, name: &str) -> JsValue {
        let own = self.obj().and_then(|o| {
            let fields = o.fields.borrow();
            fields.iter().find(|f| *f.0 == *name).map(|f| f.1.clone())
        });
        own.or_else(|| crate::bytes::field(self, name))
            .or_else(|| crate::promise::field(self, name))
            .unwrap_or_default()
    }
    pub(crate) fn set_field(&self, name: Arc<str>, value: JsValue) -> bool {
        let Some(o) = self.obj() else { return false };
        let mut fields = o.fields.borrow_mut();
        match fields.iter_mut().find(|f| f.0 == name) {
            Some(f) => f.1 = value,
            None => fields.push((name, value)),
        }
        true
    }
    pub(crate) fn with(self, name: &str, value: impl Into<JsValue>) -> JsValue {
        self.set_field(name.into(), value.into());
        self
    }
    /// All of its own fields.
    pub(crate) fn fields(&self) -> Vec<(Arc<str>, JsValue)> {
        self.obj().map_or(Vec::new(), |o| o.fields.borrow().clone())
    }

    pub fn as_f64(&self) -> Option<f64> {
        match self.0 {
            V::Num(n) => Some(n),
            _ => None,
        }
    }
    pub fn as_bool(&self) -> Option<bool> {
        match self.0 {
            V::Bool(b) => Some(b),
            _ => None,
        }
    }
    pub fn as_string(&self) -> Option<String> {
        self.text().map(|s| s.to_string())
    }
    pub fn is_undefined(&self) -> bool {
        matches!(self.0, V::Undefined)
    }
    pub fn is_null(&self) -> bool {
        matches!(self.0, V::Null)
    }
    pub fn is_object(&self) -> bool {
        self.obj().is_some() && !self.is_function()
    }
    pub fn is_string(&self) -> bool {
        self.text().is_some()
    }
    pub fn is_function(&self) -> bool {
        self.obj().is_some_and(|o| matches!(o.kind, Kind::Call(_)))
    }
    pub fn is_truthy(&self) -> bool {
        match &self.0 {
            V::Undefined | V::Null => false,
            V::Bool(b) => *b,
            V::Num(n) => *n != 0.0 && !n.is_nan(),
            V::Str(s) => !s.is_empty(),
            V::Obj(_) => true,
        }
    }
    pub fn is_falsy(&self) -> bool {
        !self.is_truthy()
    }
}

impl fmt::Debug for JsValue {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match &self.0 {
            V::Undefined => f.write_str("undefined"),
            V::Null => f.write_str("null"),
            V::Bool(b) => write!(f, "{b}"),
            V::Num(n) => write!(f, "{n}"),
            V::Str(s) => write!(f, "{s:?}"),
            V::Obj(o) => match &o.kind {
                Kind::List(l) => f.debug_list().entries(l.borrow().iter()).finish(),
                Kind::Call(_) => f.write_str("function"),
                _ => {
                    let fields = o.fields.borrow();
                    let all = fields.iter().map(|(k, v)| (k, v));
                    f.debug_map().entries(all).finish()
                }
            },
        }
    }
}

impl PartialEq for JsValue {
    fn eq(&self, other: &JsValue) -> bool {
        match (&self.0, &other.0) {
            (V::Undefined, V::Undefined) | (V::Null, V::Null) => true,
            (V::Bool(a), V::Bool(b)) => a == b,
            (V::Num(a), V::Num(b)) => a == b,
            (V::Str(a), V::Str(b)) => a == b,
            (V::Obj(a), V::Obj(b)) => Rc::ptr_eq(a, b),
            _ => false,
        }
    }
}
impl PartialEq<str> for JsValue {
    fn eq(&self, other: &str) -> bool {
        self.text().is_some_and(|s| **s == *other)
    }
}
impl PartialEq<&str> for JsValue {
    fn eq(&self, other: &&str) -> bool {
        *self == **other
    }
}
impl PartialEq<String> for JsValue {
    fn eq(&self, other: &String) -> bool {
        *self == **other
    }
}
impl PartialEq<f64> for JsValue {
    fn eq(&self, other: &f64) -> bool {
        self.as_f64() == Some(*other)
    }
}
impl PartialEq<bool> for JsValue {
    fn eq(&self, other: &bool) -> bool {
        self.as_bool() == Some(*other)
    }
}

macro_rules! numbers {
    ($($t:ty)*) => {$(
        impl From<$t> for JsValue {
            fn from(n: $t) -> JsValue {
                JsValue(V::Num(n as f64))
            }
        }
    )*};
}
numbers!(i8 u8 i16 u16 i32 u32 i64 u64 usize isize f32 f64);

impl From<bool> for JsValue {
    fn from(b: bool) -> JsValue {
        JsValue(V::Bool(b))
    }
}
impl From<&str> for JsValue {
    fn from(s: &str) -> JsValue {
        JsValue::from_str(s)
    }
}
impl From<String> for JsValue {
    fn from(s: String) -> JsValue {
        JsValue(V::Str(s.into()))
    }
}
impl From<&String> for JsValue {
    fn from(s: &String) -> JsValue {
        JsValue::from_str(s)
    }
}
impl From<Arc<str>> for JsValue {
    fn from(s: Arc<str>) -> JsValue {
        JsValue(V::Str(s))
    }
}
impl<T: Into<JsValue>> From<Option<T>> for JsValue {
    fn from(v: Option<T>) -> JsValue {
        v.map_or(JsValue::UNDEFINED, Into::into)
    }
}
impl From<&JsValue> for JsValue {
    fn from(v: &JsValue) -> JsValue {
        v.clone()
    }
}
impl AsRef<JsValue> for JsValue {
    fn as_ref(&self) -> &JsValue {
        self
    }
}

/// A value taken for one of a certain sort.
pub trait JsCast: AsRef<JsValue> + Into<JsValue> {
    fn instanceof(v: &JsValue) -> bool;
    fn unchecked_from_js(v: JsValue) -> Self;
    fn unchecked_from_js_ref(v: &JsValue) -> &Self;

    fn dyn_into<T: JsCast>(self) -> Result<T, Self> {
        if T::instanceof(self.as_ref()) {
            Ok(T::unchecked_from_js(self.into()))
        } else {
            Err(self)
        }
    }
    fn dyn_ref<T: JsCast>(&self) -> Option<&T> {
        let v = self.as_ref();
        T::instanceof(v).then(|| T::unchecked_from_js_ref(v))
    }
    fn unchecked_into<T: JsCast>(self) -> T {
        T::unchecked_from_js(self.into())
    }
    fn unchecked_ref<T: JsCast>(&self) -> &T {
        T::unchecked_from_js_ref(self.as_ref())
    }
}
impl JsCast for JsValue {
    fn instanceof(_: &JsValue) -> bool {
        true
    }
    fn unchecked_from_js(v: JsValue) -> Self {
        v
    }
    fn unchecked_from_js_ref(v: &JsValue) -> &Self {
        v
    }
}

/// A sort of object: what it goes for too, and how one knows it.
macro_rules! sort {
    ($(#[$m:meta])* $name:ident: $parent:ident, $is:expr) => {
        $(#[$m])*
        #[derive(Clone, PartialEq)]
        #[repr(transparent)]
        pub struct $name($crate::JsValue);

        impl std::ops::Deref for $name {
            type Target = $parent;
            fn deref(&self) -> &$parent {
                $crate::JsCast::unchecked_from_js_ref(&self.0)
            }
        }
        impl std::fmt::Debug for $name {
            fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
                write!(f, "{} {:?}", stringify!($name), self.0)
            }
        }
        impl AsRef<$crate::JsValue> for $name {
            fn as_ref(&self) -> &$crate::JsValue {
                &self.0
            }
        }
        impl From<$name> for $crate::JsValue {
            fn from(v: $name) -> $crate::JsValue {
                v.0
            }
        }
        impl From<&$name> for $crate::JsValue {
            fn from(v: &$name) -> $crate::JsValue {
                v.0.clone()
            }
        }
        impl From<$crate::JsValue> for $name {
            fn from(v: $crate::JsValue) -> $name {
                $name(v)
            }
        }
        impl $crate::JsCast for $name {
            fn instanceof(v: &$crate::JsValue) -> bool {
                let is: fn(&$crate::JsValue) -> bool = $is;
                is(v)
            }
            fn unchecked_from_js(v: $crate::JsValue) -> Self {
                $name(v)
            }
            fn unchecked_from_js_ref(v: &$crate::JsValue) -> &Self {
                // SAFETY: it is `repr(transparent)` over a `JsValue`.
                unsafe { &*std::ptr::from_ref(v).cast() }
            }
        }
    };
}
pub(crate) use sort;

sort!(
    /// Any object.
    Object: JsValue, |v| v.obj().is_some()
);
sort!(Array: Object, |v| v.as_list().is_some());
sort!(Function: Object, JsValue::is_function);
sort!(JsString: Object, JsValue::is_string);

impl Object {
    #[allow(clippy::new_without_default)]
    pub fn new() -> Object {
        Object(JsValue::object(Kind::Plain))
    }
}

pub struct Reflect;
impl Reflect {
    pub fn get(target: &JsValue, name: &JsValue) -> Said {
        if target.obj().is_none() {
            return Err("only objects have fields".into());
        }
        Ok(name.text().map_or(JsValue::UNDEFINED, |n| target.field(n)))
    }
    pub fn set(target: &JsValue, name: &JsValue, value: &JsValue) -> Result<bool, JsValue> {
        match name.text() {
            Some(n) if target.set_field(n.clone(), value.clone()) => Ok(true),
            _ => Err("only objects have fields".into()),
        }
    }
    /// `new f(...)`
    pub fn construct(f: &Function, with: &Array) -> Said {
        f.run(&JsValue::UNDEFINED, &with.to_vec())
    }
}

impl Array {
    #[allow(clippy::new_without_default)]
    pub fn new() -> Array {
        Array::over(Vec::new())
    }
    fn over(all: Vec<JsValue>) -> Array {
        Array(JsValue::object(Kind::List(RefCell::new(all))))
    }
    pub fn of1(a: &JsValue) -> Array {
        Array::over(vec![a.clone()])
    }
    pub fn of2(a: &JsValue, b: &JsValue) -> Array {
        Array::over(vec![a.clone(), b.clone()])
    }
    pub fn of3(a: &JsValue, b: &JsValue, c: &JsValue) -> Array {
        Array::over([a, b, c].map(Clone::clone).into())
    }
    pub fn of4(a: &JsValue, b: &JsValue, c: &JsValue, d: &JsValue) -> Array {
        Array::over([a, b, c, d].map(Clone::clone).into())
    }
    pub fn of5(a: &JsValue, b: &JsValue, c: &JsValue, d: &JsValue, e: &JsValue) -> Array {
        Array::over([a, b, c, d, e].map(Clone::clone).into())
    }
    pub fn is_array(v: &JsValue) -> bool {
        v.as_list().is_some()
    }

    fn all(&self) -> &RefCell<Vec<JsValue>> {
        self.0.as_list().expect("a list")
    }
    pub fn length(&self) -> u32 {
        self.all().borrow().len() as u32
    }
    pub fn get(&self, i: u32) -> JsValue {
        let all = self.all().borrow();
        all.get(i as usize).cloned().unwrap_or_default()
    }
    pub fn set(&self, i: u32, v: JsValue) {
        let mut all = self.all().borrow_mut();
        let i = i as usize;
        if all.len() <= i {
            all.resize(i + 1, JsValue::UNDEFINED);
        }
        all[i] = v;
    }
    pub fn push(&self, v: &JsValue) -> u32 {
        let mut all = self.all().borrow_mut();
        all.push(v.clone());
        all.len() as u32
    }
    pub fn unshift(&self, v: &JsValue) -> u32 {
        let mut all = self.all().borrow_mut();
        all.insert(0, v.clone());
        all.len() as u32
    }
    pub fn shift(&self) -> JsValue {
        let mut all = self.all().borrow_mut();
        if all.is_empty() {
            return JsValue::UNDEFINED;
        }
        all.remove(0)
    }
    pub fn to_vec(&self) -> Vec<JsValue> {
        self.all().borrow().clone()
    }
    pub fn iter(&self) -> std::vec::IntoIter<JsValue> {
        self.to_vec().into_iter()
    }
}
impl<T: AsRef<JsValue>> FromIterator<T> for Array {
    fn from_iter<I: IntoIterator<Item = T>>(all: I) -> Array {
        Array::over(all.into_iter().map(|v| v.as_ref().clone()).collect())
    }
}

impl Function {
    /// A program of its own reads no scripts. Whoever calls this is told so: only the page may ask for `makers` and `fresh`.
    pub fn new_with_args(_: &str, _: &str) -> Function {
        Function(JsValue::call(|_, _| Err("this program can't run a script".into())))
    }
    pub(crate) fn run(&self, this: &JsValue, with: &[JsValue]) -> Said {
        match self.0.obj().map(|o| &o.kind) {
            Some(Kind::Call(f)) => f(this, with),
            _ => Err("not a function".into()),
        }
    }
    pub fn call0(&self, this: &JsValue) -> Said {
        self.run(this, &[])
    }
    pub fn call1(&self, this: &JsValue, a: &JsValue) -> Said {
        self.run(this, std::slice::from_ref(a))
    }
    pub fn call2(&self, this: &JsValue, a: &JsValue, b: &JsValue) -> Said {
        self.run(this, &[a.clone(), b.clone()])
    }
    pub fn call3(&self, this: &JsValue, a: &JsValue, b: &JsValue, c: &JsValue) -> Said {
        self.run(this, &[a.clone(), b.clone(), c.clone()])
    }
}

impl JsString {
    /// In the browser's units of 16 bits.
    pub fn length(&self) -> u32 {
        self.0.text().map_or(0, |s| s.encode_utf16().count() as u32)
    }
    /// From its beginning on: nobody asks for more.
    pub fn includes(&self, part: &str, from: i32) -> bool {
        assert_eq!(from, 0);
        self.0.text().is_some_and(|s| s.contains(part))
    }

    /// The first place alone, as in the browser. There `$` in `to` would mean something, so nobody may write one.
    pub fn replace(&self, from: &str, to: &str) -> JsString {
        debug_assert!(!to.contains('$'));
        self.0.text().map_or_else(|| self.clone(), |s| s.replacen(from, to, 1).into())
    }

    /// In units of 16 bits, as everywhere in the browser. -1: nowhere from there on.
    pub fn index_of(&self, part: &str, from: i32) -> i32 {
        let Some(s) = self.0.text() else { return -1 };
        let begin = byte_of(s, from as usize);
        s[begin..].find(part).map_or(-1, |i| from + s[begin..begin + i].encode_utf16().count() as i32)
    }
    pub fn slice(&self, from: u32, to: u32) -> JsString {
        let s = self.0.text().map_or("", |s| &**s);
        JsString::from(&s[byte_of(s, from as usize)..byte_of(s, to as usize)])
    }

    pub fn concat(&self, more: &JsValue) -> JsString {
        [self, more].map(|s: &JsValue| s.as_string().unwrap_or_default()).concat().into()
    }
}
/// Where unit `n` of 16 bits begins in a text, or its end.
fn byte_of(s: &str, n: usize) -> usize {
    let mut units = 0;
    let mut letters = s.char_indices();
    let there = letters.find(|(_, c)| {
        let here = units >= n;
        units += c.len_utf16();
        here
    });
    there.map_or(s.len(), |(i, _)| i)
}
impl From<&str> for JsString {
    fn from(s: &str) -> JsString {
        JsString(s.into())
    }
}
impl From<String> for JsString {
    fn from(s: String) -> JsString {
        JsString(s.into())
    }
}
impl From<&JsString> for String {
    fn from(s: &JsString) -> String {
        s.as_string().unwrap_or_default()
    }
}

/// What a closure may be called with.
pub trait FromJs {
    fn from_js(v: JsValue) -> Self;
}
impl<T: JsCast> FromJs for T {
    fn from_js(v: JsValue) -> T {
        T::unchecked_from_js(v)
    }
}
impl FromJs for f64 {
    fn from_js(v: JsValue) -> f64 {
        v.as_f64().unwrap_or(f64::NAN)
    }
}

/// A Rust closure that the browser can call. Those that take themselves into the browser's hands,
/// and those that are dropped, are both freed when nobody holds them any more.
pub struct Closure<T: ?Sized> {
    js: JsValue,
    of: PhantomData<T>,
}

pub trait IntoCall<T: ?Sized> {
    fn into_call(self) -> JsValue;
}
impl<F: FnMut() + 'static> IntoCall<dyn FnMut()> for F {
    fn into_call(self) -> JsValue {
        let f = RefCell::new(self);
        JsValue::call(move |_, _| {
            (f.borrow_mut())();
            Ok(JsValue::UNDEFINED)
        })
    }
}
impl<A: FromJs + 'static, F: FnMut(A) + 'static> IntoCall<dyn FnMut(A)> for F {
    fn into_call(self) -> JsValue {
        let f = RefCell::new(self);
        JsValue::call(move |_, with| {
            (f.borrow_mut())(A::from_js(with.first().cloned().unwrap_or_default()));
            Ok(JsValue::UNDEFINED)
        })
    }
}

impl<T: ?Sized> Closure<T> {
    pub fn new<F: IntoCall<T>>(f: F) -> Closure<T> {
        Closure {
            js: f.into_call(),
            of: PhantomData,
        }
    }
    pub fn into_js_value(self) -> JsValue {
        self.js
    }
    /// Whoever was given it has it.
    pub fn forget(self) {}
}
impl Closure<dyn FnOnce()> {
    pub fn once_into_js(f: impl FnOnce(JsValue) + 'static) -> JsValue {
        let f = RefCell::new(Some(f));
        JsValue::call(move |_, with| {
            if let Some(f) = f.take() {
                f(with.first().cloned().unwrap_or_default());
            }
            Ok(JsValue::UNDEFINED)
        })
    }
}
impl<T: ?Sized> AsRef<JsValue> for Closure<T> {
    fn as_ref(&self) -> &JsValue {
        &self.js
    }
}
impl<T: ?Sized> fmt::Debug for Closure<T> {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str("Closure")
    }
}

/// `expect` as wasm-bindgen has it.
pub trait UnwrapThrowExt<T>: Sized {
    fn expect_throw(self, why: &str) -> T;
    fn unwrap_throw(self) -> T {
        self.expect_throw("nothing there")
    }
}
impl<T> UnwrapThrowExt<T> for Option<T> {
    #[track_caller]
    fn expect_throw(self, why: &str) -> T {
        self.expect(why)
    }
}
impl<T, E: fmt::Debug> UnwrapThrowExt<T> for Result<T, E> {
    #[track_caller]
    fn expect_throw(self, why: &str) -> T {
        self.expect(why)
    }
}

/// An error that nobody here can answer.
#[track_caller]
pub fn throw_val(what: JsValue) -> ! {
    panic!("{what:?}")
}

/// For the few places that go through a parent of theirs.
pub(crate) fn inner<T: Deref<Target = Object>>(v: &T) -> &JsValue {
    v
}
