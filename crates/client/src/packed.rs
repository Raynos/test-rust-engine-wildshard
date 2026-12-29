//! Lists on their way from one worker to another. They go straight between a worker's own memory and
//! the message. WebAssembly memory never shrinks, so a packed copy on the way, needed for a moment,
//! would cost its size until the page is closed.

use bytemuck::{Pod, cast_slice_mut};

/// Where packed lists are read from.
pub trait Source {
    /// Bytes still to come.
    fn left(&self) -> usize;
    /// Fills `out`, which is never longer than what is left.
    fn read(&mut self, out: &mut [u8]);
}

impl Source for &[u8] {
    fn left(&self) -> usize {
        self.len()
    }
    fn read(&mut self, out: &mut [u8]) {
        let (now, rest) = self.split_at(out.len());
        out.copy_from_slice(now);
        *self = rest;
    }
}

/// The next `bytes` bytes as a list, or nothing if there are fewer or they don't fill it exactly.
pub fn list<T: Pod>(from: &mut impl Source, bytes: usize) -> Option<Vec<T>> {
    if bytes > from.left() || !bytes.is_multiple_of(size_of::<T>()) {
        return None;
    }
    let mut out = vec![T::zeroed(); bytes / size_of::<T>()];
    from.read(cast_slice_mut(&mut out));
    Some(out)
}

pub fn number(from: &mut impl Source) -> Option<u32> {
    let mut n = [0; 4];
    (from.left() >= n.len()).then(|| from.read(&mut n))?;
    Some(u32::from_le_bytes(n))
}

#[cfg(any(target_arch = "wasm32", feature = "native"))]
pub use browser::{Message, message_of, to_message};

#[cfg(any(target_arch = "wasm32", feature = "native"))]
mod browser {
    use std::rc::Rc;

    use js_sys::Uint8Array;

    use super::Source;
    use crate::steps::let_go;
    use crate::zone::Body;

    /// What `pack` hands over, as bytes in the browser's memory. Calls it twice, first for the size.
    pub fn to_message(pack: impl Fn(&mut dyn FnMut(&[u8]))) -> Uint8Array {
        let mut size = 0;
        pack(&mut |bytes| size += bytes.len() as u32);
        message_of(size, pack)
    }

    /// The same for `size` bytes, no more and no less.
    pub fn message_of(size: u32, pack: impl FnOnce(&mut dyn FnMut(&[u8]))) -> Uint8Array {
        let out = Uint8Array::new_with_length(size);
        let mut at = 0;
        pack(&mut |bytes| {
            let to = at + bytes.len() as u32;
            out.subarray(at, to).copy_from(bytes);
            at = to;
        });
        out
    }

    /// A message to read from. Its bytes are given back at the end, so nobody else may use them.
    pub struct Message {
        bytes: Uint8Array,
        at: u32,
    }

    impl Message {
        pub fn new(bytes: Uint8Array) -> Message {
            Message { bytes, at: 0 }
        }

        /// To be read from its start, however often. It lives as long as somebody reads it.
        pub fn reader(self: &Rc<Self>) -> impl std::io::BufRead + use<> {
            std::io::BufReader::with_capacity(64 << 10, Reading { from: self.clone(), at: 0 })
        }
    }

    impl Body for Message {
        fn size(&self) -> u64 {
            self.bytes.length() as u64
        }
        fn read(&self, at: u64, out: &mut [u8]) -> Result<(), String> {
            let to = at + out.len() as u64;
            if to > self.size() {
                return Err("the message ends too early".into());
            }
            self.bytes.subarray(at as u32, to as u32).copy_to(out);
            Ok(())
        }
    }

    struct Reading {
        from: Rc<Message>,
        at: u32,
    }

    impl std::io::Read for Reading {
        fn read(&mut self, out: &mut [u8]) -> std::io::Result<usize> {
            let bytes = &self.from.bytes;
            let n = out.len().min((bytes.length() - self.at) as usize);
            bytes.subarray(self.at, self.at + n as u32).copy_to(&mut out[..n]);
            self.at += n as u32;
            Ok(n)
        }
    }

    impl Source for Message {
        fn left(&self) -> usize {
            (self.bytes.length() - self.at) as usize
        }
        fn read(&mut self, out: &mut [u8]) {
            let to = self.at + out.len() as u32;
            self.bytes.subarray(self.at, to).copy_to(out);
            self.at = to;
        }
    }

    impl Drop for Message {
        fn drop(&mut self) {
            let_go(&self.bytes);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_no_more_than_there_is() {
        let from = [1u8, 0, 0, 0, 7, 0, 0, 0, 9, 9];
        let b = &mut &from[..];
        assert_eq!(number(b), Some(1));
        assert_eq!(list::<u32>(b, 5), None, "not whole words");
        assert_eq!(list::<u32>(b, 4), Some(vec![7]));
        assert_eq!((list::<u8>(b, 3), number(b)), (None, None));
        assert_eq!((list::<u8>(b, 2), b.left()), (Some(vec![9, 9]), 0));
        assert_eq!(list::<u32>(b, 0), Some(vec![]));
    }
}
