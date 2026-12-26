//! Memory the page and its workers share, so neither waits for the other.

use js_sys::{Atomics, Float64Array, Int32Array, SharedArrayBuffer};
use net::{MOST_LETTERS, Name};
use wasm_bindgen::prelude::*;

use crate::camera::Input;
use crate::report::{FrameRow, Frames, Jobs, Now, frame, job};
use crate::table::{Cells, Table};

/// Places in the input array.
#[derive(Clone, Copy)]
pub enum In {
    Keys,
    LookX,
    LookY,
    /// Hundredths of a wheel step.
    Wheel,
    Width,
    Height,
    /// Goes up by one to ask for the autopilot.
    Autopilot,
    /// Goes up by one to start measuring again.
    Reset,
    /// Each goes up by one with a press of N, F and Space.
    Noclip,
    Walk,
    Jump,
    /// How fast the mouse turns the camera, in hundredths. 0 counts as 100.
    MouseSpeed,
    /// A thumb's push to the right and ahead, in thousandths.
    PushRight,
    PushAhead,
    /// Whom to show on foot: 1 nobody, 2 the spirit, 3 Rook, 4 whom the zone says. 0: as the address says.
    Hero,
    /// Goes up by one with a press of B.
    Board,
    /// And of H.
    Horse,
    /// And of V.
    Wave,
    /// Goes up by one when one has a new name, whose letters are in `Name` and after it, each a number, 0 for none.
    Called,
    /// Hundredths of a real pixel to a point of the screen.
    Ratio,
    Name,
    Count = In::Name as isize + MOST_LETTERS as isize,
}

#[derive(Clone)]
pub struct Shared {
    pub input: Int32Array,
    pub now: Float64Array,
    pub frames: Frames<Float64Array>,
    pub jobs: Jobs<Float64Array>,
}

impl Cells for Float64Array {
    fn count(&self) -> usize {
        self.length() as usize
    }
    fn put(&self, at: usize, v: f64) {
        self.set_index(at as u32, v);
    }
    fn read(&self, at: usize, out: &mut [f64]) {
        self.subarray(at as u32, (at + out.len()) as u32)
            .copy_to(out);
    }
}

fn floats(n: usize) -> Float64Array {
    Float64Array::new(&SharedArrayBuffer::new(n as u32 * 8))
}

impl Shared {
    /// With room for the last `rows` frames.
    pub fn new(rows: usize) -> Shared {
        let frames = Table(floats(rows * frame::COLUMNS));
        frames.touch();
        Shared {
            input: Int32Array::new(&SharedArrayBuffer::new(In::Count as u32 * 4)),
            now: floats(Now::Count as usize),
            frames,
            jobs: Table(floats(job::ROWS * job::COLUMNS)),
        }
    }

    pub fn to_js(&self) -> JsValue {
        js_sys::Array::of4(&self.input, &self.now, &self.frames.0, &self.jobs.0).into()
    }

    pub fn from_js(v: &JsValue) -> Shared {
        let a: &js_sys::Array = v.unchecked_ref();
        Shared {
            input: a.get(0).unchecked_into(),
            now: a.get(1).unchecked_into(),
            frames: Table(a.get(2).unchecked_into()),
            jobs: Table(a.get(3).unchecked_into()),
        }
    }

    pub fn get(&self, n: Now) -> f64 {
        self.now.get_index(n as u32)
    }

    pub fn put(&self, n: Now, v: f64) {
        self.now.set_index(n as u32, v);
    }

    // The atomic calls below only fail for a wrong type or place, and ours are fixed.

    pub fn add(&self, place: In, v: i32) {
        let _ = Atomics::add(&self.input, place as u32, v);
    }

    pub fn store(&self, place: In, v: i32) {
        let _ = Atomics::store(&self.input, place as u32, v);
    }

    pub fn load(&self, place: In) -> i32 {
        Atomics::load(&self.input, place as u32).unwrap_or(0)
    }

    /// What one is called from now on.
    pub fn call(&self, name: &Name) {
        let mut letters = name.as_str().chars();
        for i in 0..MOST_LETTERS as u32 {
            let c = letters.next().map_or(0, |c| c as i32);
            let _ = Atomics::store(&self.input, In::Name as u32 + i, c);
        }
        self.add(In::Called, 1);
    }

    /// The name, if it is another than the one that `known` counts.
    pub fn called(&self, known: &mut i32) -> Option<Name> {
        let new = self.load(In::Called);
        if new == *known {
            return None;
        }
        let letter = |i| Atomics::load(&self.input, In::Name as u32 + i).unwrap_or(0);
        let letters = (0..MOST_LETTERS as u32).filter_map(|i| char::from_u32(letter(i) as u32));
        let name: String = letters.filter(|c| *c != '\0').collect();
        // Written over meanwhile: the next frame has it.
        if self.load(In::Called) != new {
            return None;
        }
        *known = new;
        Name::of(&name)
    }

    fn take(&self, place: In) -> i32 {
        Atomics::exchange(&self.input, place as u32, 0).unwrap_or(0)
    }

    /// Everything the player did since the last call.
    pub fn take_input(&self) -> Input {
        let speed = match self.load(In::MouseSpeed) {
            0 => 1.0,
            n => n as f32 / 100.0,
        };
        Input {
            keys: self.load(In::Keys),
            push: [In::PushRight, In::PushAhead].map(|i| self.load(i) as f32 / 1000.0),
            look: [In::LookX, In::LookY].map(|i| self.take(i) as f32 * speed),
            wheel: self.take(In::Wheel) as f32 / 100.0,
        }
    }

    /// The last so many frames.
    pub fn last(&self, frames: usize) -> Vec<FrameRow> {
        let (to, mut out) = (self.get(Now::Frames) as usize, Vec::new());
        self.frames
            .read(to.saturating_sub(frames), to, to, &mut out);
        out
    }
}
