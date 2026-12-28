//! Bytes: buffers of one thread's own, memory that threads share, and lists of numbers over both.

use std::cell::RefCell;
use std::collections::HashMap;
use std::sync::atomic::{AtomicI32, AtomicU8, AtomicU64, Ordering};
use std::sync::{Arc, LazyLock, Mutex};

use crate::promise::{Promise, Teller};
use crate::value::{JsCast, JsValue, Object, sort};

/// Words of 8 bytes, so that every sort of number lies right in them.
pub(crate) type Words = Arc<[AtomicU64]>;

pub(crate) struct Buffer(pub RefCell<Vec<u8>>);

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub(crate) enum Of {
    U8,
    I32,
    U32,
    F32,
    F64,
}
impl Of {
    fn size(self) -> usize {
        match self {
            Of::U8 => 1,
            Of::F64 => 8,
            _ => 4,
        }
    }
}

/// A part of a buffer, in bytes.
pub(crate) struct View {
    pub of: Of,
    pub buffer: JsValue,
    pub at: usize,
    pub len: usize,
}

sort!(ArrayBuffer: Object, |v| v.as_host::<Buffer>().is_some());
sort!(SharedArrayBuffer: Object, |v| v.as_host::<Words>().is_some());

pub(crate) fn buffer_of(bytes: Vec<u8>) -> JsValue {
    JsValue::host(Buffer(RefCell::new(bytes)))
}

impl ArrayBuffer {
    pub fn new(bytes: u32) -> ArrayBuffer {
        buffer_of(vec![0; bytes as usize]).into()
    }
}

impl SharedArrayBuffer {
    pub fn new(bytes: u32) -> SharedArrayBuffer {
        let words: Words = (0..bytes.div_ceil(8)).map(|_| AtomicU64::new(0)).collect();
        JsValue::host(words).into()
    }
}

/// What the browser has by name: here only what somebody asks for.
pub(crate) fn field(v: &JsValue, name: &str) -> Option<JsValue> {
    v.as_host::<Buffer>()?;
    // Gives the memory back at once: see `let_go` in client/src/steps.rs.
    (name == "transfer").then(|| {
        JsValue::call(|this, _| {
            let old = this.as_host::<Buffer>().map(|b| b.0.take());
            Ok(buffer_of(old.unwrap_or_default().split_off(0)))
        })
    })
}

/// The bytes `at..at + len` of shared memory, one by one.
fn shared(words: &Words, at: usize, len: usize) -> &[AtomicU8] {
    assert!(at + len <= words.len() * 8, "past the end of shared memory");
    // SAFETY: within the words, and an `AtomicU8` lies right anywhere. Whoever writes there from
    // elsewhere does it with atomics too.
    unsafe { std::slice::from_raw_parts(words.as_ptr().cast::<AtomicU8>().add(at), len) }
}

impl View {
    /// Its length in bytes. A buffer that was given away has none.
    fn len(&self) -> usize {
        match self.buffer.as_host::<Buffer>() {
            Some(b) => self.len.min(b.0.borrow().len().saturating_sub(self.at)),
            None => self.len,
        }
    }
    fn read(&self, from: usize, out: &mut [u8]) {
        if let Some(b) = self.buffer.as_host::<Buffer>() {
            let at = self.at + from;
            out.copy_from_slice(&b.0.borrow()[at..at + out.len()]);
        } else if let Some(w) = self.buffer.as_host::<Words>() {
            let at = self.at + from;
            if at.is_multiple_of(8) && out.len().is_multiple_of(8) {
                // Whole, so that nobody sees half of a number that is being written.
                for (o, w) in out.as_chunks_mut::<8>().0.iter_mut().zip(&w[at / 8..]) {
                    *o = w.load(Ordering::Relaxed).to_ne_bytes();
                }
                return;
            }
            let all = shared(w, at, out.len());
            for (o, b) in out.iter_mut().zip(all) {
                *o = b.load(Ordering::Relaxed);
            }
        }
    }
    fn write(&self, to: usize, bytes: &[u8]) {
        if let Some(b) = self.buffer.as_host::<Buffer>() {
            let at = self.at + to;
            b.0.borrow_mut()[at..at + bytes.len()].copy_from_slice(bytes);
        } else if let Some(w) = self.buffer.as_host::<Words>() {
            let at = self.at + to;
            if at.is_multiple_of(8) && bytes.len().is_multiple_of(8) {
                for (b, w) in bytes.as_chunks::<8>().0.iter().zip(&w[at / 8..]) {
                    w.store(u64::from_ne_bytes(*b), Ordering::Relaxed);
                }
                return;
            }
            let all = shared(w, at, bytes.len());
            for (b, o) in bytes.iter().zip(all) {
                o.store(*b, Ordering::Relaxed);
            }
        }
    }
    /// Its bytes, without a copy where that can be.
    pub fn with<R>(&self, part: std::ops::Range<usize>, f: impl FnOnce(&[u8]) -> R) -> R {
        if let Some(b) = self.buffer.as_host::<Buffer>() {
            return f(&b.0.borrow()[self.at + part.start..self.at + part.end]);
        }
        let mut copy = vec![0; part.len()];
        self.read(part.start, &mut copy);
        f(&copy)
    }
}

macro_rules! lists {
    ($($name:ident $t:ty, $of:ident;)*) => {$(
        sort!($name: Object, |v| v.as_host::<View>().is_some_and(|v| v.of == Of::$of));

        impl $name {
            fn over(buffer: JsValue, at: usize, len: usize) -> $name {
                JsValue::host(View { of: Of::$of, buffer, at, len }).into()
            }
            pub(crate) fn view(&self) -> &View {
                crate::value::inner(self).as_host().expect("a list of numbers")
            }
            /// Over all of a buffer, or a copy of another list of numbers.
            pub fn new(from: &JsValue) -> $name {
                if let Some(b) = from.as_host::<Buffer>() {
                    let len = b.0.borrow().len();
                    Self::over(from.clone(), 0, len)
                } else if let Some(w) = from.as_host::<Words>() {
                    Self::over(from.clone(), 0, w.len() * 8)
                } else {
                    let v: &$name = from.unchecked_ref();
                    Self::from(&v.to_vec()[..])
                }
            }
            /// Over `n` numbers of a buffer, from byte `at` on.
            #[track_caller]
            pub fn new_with_byte_offset_and_length(buffer: &JsValue, at: u32, n: u32) -> $name {
                let (at, len) = (at as usize, n as usize * size_of::<$t>());
                assert!(at.is_multiple_of(size_of::<$t>()), "it begins between two numbers");
                Self::over(buffer.clone(), at, len)
            }
            pub fn new_with_length(n: u32) -> $name {
                let len = n as usize * size_of::<$t>();
                Self::over(buffer_of(vec![0; len]), 0, len)
            }
            pub fn length(&self) -> u32 {
                let v = self.view();
                (v.len() / v.of.size()) as u32
            }
            pub fn byte_length(&self) -> u32 {
                self.view().len() as u32
            }
            pub fn byte_offset(&self) -> u32 {
                self.view().at as u32
            }
            pub fn buffer(&self) -> ArrayBuffer {
                self.view().buffer.clone().into()
            }
            pub fn subarray(&self, from: u32, to: u32) -> $name {
                let (v, size) = (self.view(), size_of::<$t>());
                let to = (to as usize * size).min(v.len());
                let from = (from as usize * size).min(to);
                Self::over(v.buffer.clone(), v.at + from, to - from)
            }
            pub fn slice(&self, from: u32, to: u32) -> $name {
                Self::from(&self.subarray(from, to).to_vec()[..])
            }
            pub fn to_vec(&self) -> Vec<$t> {
                let mut out = vec![<$t>::default(); self.length() as usize];
                self.view().read(0, bytemuck::cast_slice_mut(&mut out));
                out
            }
            #[track_caller]
            pub fn copy_to(&self, out: &mut [$t]) {
                assert_eq!(self.length() as usize, out.len());
                self.view().read(0, bytemuck::cast_slice_mut(out));
            }
            #[track_caller]
            pub fn copy_from(&self, from: &[$t]) {
                assert_eq!(self.length() as usize, from.len());
                self.view().write(0, bytemuck::cast_slice(from));
            }
            pub fn get_index(&self, i: u32) -> $t {
                let mut out = [<$t>::default()];
                if i < self.length() {
                    let at = i as usize * size_of::<$t>();
                    self.view().read(at, bytemuck::cast_slice_mut(&mut out));
                }
                out[0]
            }
            pub fn set_index(&self, i: u32, v: $t) {
                if i < self.length() {
                    let at = i as usize * size_of::<$t>();
                    self.view().write(at, bytemuck::bytes_of(&v));
                }
            }
        }
        impl From<&[$t]> for $name {
            fn from(from: &[$t]) -> $name {
                let bytes: &[u8] = bytemuck::cast_slice(from);
                Self::over(buffer_of(bytes.to_vec()), 0, bytes.len())
            }
        }
    )*};
}
lists! {
    Uint8Array u8, U8;
    Int32Array i32, I32;
    Uint32Array u32, U32;
    Float32Array f32, F32;
    Float64Array f64, F64;
}

impl Uint8Array {
    /// Writes another list of bytes into this one, from number `at` on.
    #[track_caller]
    pub fn set(&self, from: &JsValue, at: u32) {
        let from: &Uint8Array = from.unchecked_ref();
        assert!(at + from.length() <= self.length(), "it fits in");
        self.view().write(at as usize, &from.to_vec());
    }
    /// Its buffer is `bytes` itself.
    pub(crate) fn owning(bytes: Vec<u8>) -> Uint8Array {
        let len = bytes.len();
        Self::over(buffer_of(bytes), 0, len)
    }
}

/// Who waits for a word: its address, and how each is told.
type Waiting = HashMap<usize, Vec<Teller>>;
static WAITING: LazyLock<Mutex<Waiting>> = LazyLock::new(Mutex::default);

pub struct Atomics;

impl Atomics {
    fn word(a: &Int32Array, i: u32) -> Result<&AtomicI32, JsValue> {
        let v = a.view();
        let words = v.buffer.as_host::<Words>();
        let words = words.ok_or("only shared memory has atomics here")?;
        let at = v.at + i as usize * 4;
        if i as usize * 4 + 4 > v.len || at + 4 > words.len() * 8 {
            return Err("past the end of shared memory".into());
        }
        // SAFETY: within the words, and `Int32Array`s begin at whole words of 4 bytes.
        Ok(unsafe { &*words.as_ptr().cast::<AtomicI32>().add(at / 4) })
    }
    pub fn load(a: &Int32Array, i: u32) -> Result<i32, JsValue> {
        Ok(Self::word(a, i)?.load(Ordering::SeqCst))
    }
    pub fn store(a: &Int32Array, i: u32, v: i32) -> Result<i32, JsValue> {
        Self::word(a, i)?.store(v, Ordering::SeqCst);
        Ok(v)
    }
    pub fn add(a: &Int32Array, i: u32, v: i32) -> Result<i32, JsValue> {
        Ok(Self::word(a, i)?.fetch_add(v, Ordering::SeqCst))
    }
    pub fn exchange(a: &Int32Array, i: u32, v: i32) -> Result<i32, JsValue> {
        Ok(Self::word(a, i)?.swap(v, Ordering::SeqCst))
    }
    pub fn compare_exchange(a: &Int32Array, i: u32, from: i32, to: i32) -> Result<i32, JsValue> {
        let w = Self::word(a, i)?;
        let was = w.compare_exchange(from, to, Ordering::SeqCst, Ordering::SeqCst);
        Ok(was.unwrap_or_else(|other| other))
    }

    /// Wakes all who wait for this word.
    pub fn notify(a: &Int32Array, i: u32) -> Result<u32, JsValue> {
        let place = std::ptr::from_ref(Self::word(a, i)?).addr();
        let all = WAITING.lock().unwrap().remove(&place).unwrap_or_default();
        let n = all.len() as u32;
        all.into_iter()
            .for_each(|t| t.tell(|| Ok(JsValue::from_str("ok"))));
        Ok(n)
    }
    /// An object whose `value` is a promise if the word still has this value, or else a text.
    pub fn wait_async(a: &Int32Array, i: u32, value: i32) -> Result<JsValue, JsValue> {
        let word = Self::word(a, i)?;
        // Whoever changes the word tells it afterwards, and can't between these two lines.
        let mut waiting = WAITING.lock().unwrap();
        let until = if word.load(Ordering::SeqCst) != value {
            JsValue::from_str("not-equal")
        } else {
            let (promise, teller) = Promise::from_elsewhere();
            let place = std::ptr::from_ref(word).addr();
            waiting.entry(place).or_default().push(teller);
            promise.into()
        };
        Ok(JsValue::from(Object::new()).with("value", until))
    }
}
