//! `writeBuffer` and `writeTexture`.
//!
//! What is written goes through a few buffers that are used again and again, as browsers do it. wgpu's
//! own way makes a new one for each write, and in fast flight hundreds of small ones took more of a
//! frame than all the rest.

use wgpu::*;

use super::{Opened, extent, place, rows};
use crate::value::JsValue;

/// Bytes in one of those buffers. A frame of fast flight writes a few times that.
const BELT: u64 = 4 << 20;
/// No format has larger blocks.
const BLOCK: BufferSize = BufferSize::new(16).unwrap();

pub(super) struct Writes {
    belt: util::StagingBelt,
    /// Copies that go before whatever is submitted next.
    copies: Option<CommandEncoder>,
}
impl Writes {
    pub fn new(device: &Device) -> Writes {
        Writes {
            belt: util::StagingBelt::new(device.clone(), BELT),
            copies: None,
        }
    }
}

impl Opened {
    /// The commands that bring what was written.
    fn written(&self) -> Option<CommandBuffer> {
        let w = &mut *self.writes.borrow_mut();
        let copies = w.copies.take()?;
        w.belt.finish_and_recall_on_submit(&copies);
        Some(copies.finish())
    }
    pub(super) fn submit(&self, buffers: impl Iterator<Item = CommandBuffer>) {
        let all: Vec<_> = self.written().into_iter().chain(buffers).collect();
        self.queue.submit(all);
    }
    /// Sends what was put off, where something else must not come before it.
    pub(super) fn flush(&self) {
        if let Some(w) = self.written() {
            self.queue.submit([w]);
        }
    }

    /// Puts the bytes where the card finds them, and has them copied from there by `copy`.
    fn put(&self, bytes: &[u8], copy: impl FnOnce(&mut CommandEncoder, &Buffer, u64)) {
        let Some(size) = BufferSize::new(bytes.len() as u64) else {
            return;
        };
        let w = &mut *self.writes.borrow_mut();
        let slice = w.belt.allocate(size, BLOCK);
        match slice.get_mapped_range_mut() {
            Ok(mut to) => to.copy_from_slice(bytes),
            Err(e) => return eprintln!("error: nothing was written: {e}"),
        }
        let new = || self.device.create_command_encoder(&Default::default());
        let copies = w.copies.get_or_insert_with(new);
        copy(copies, slice.buffer(), slice.offset());
    }

    pub(super) fn write_buffer(&self, to: &Buffer, at: u64, bytes: &[u8]) {
        let len = bytes.len() as u64;
        if !len.is_multiple_of(4) || !at.is_multiple_of(4) || at + len > to.size() {
            // wgpu says what is wrong with it. Among the copies it would spoil all others.
            self.flush();
            return self.queue.write_buffer(to, at, bytes);
        }
        self.put(bytes, |e, from, first| {
            e.copy_buffer_to_buffer(from, first, to, at, len);
        });
    }

    pub(super) fn write_texture(
        &self,
        to: &JsValue,
        bytes: &[u8],
        layout: &JsValue,
        size: &JsValue,
    ) {
        let (layout, size) = (rows(layout), extent(size));
        // Copies want whole rows of 256 bytes, and writes don't.
        let is_even = layout.bytes_per_row.is_some_and(|n| n.is_multiple_of(256));
        place(to, |to| {
            if !is_even || !bytes.len().is_multiple_of(4) {
                self.flush();
                return self.queue.write_texture(to, bytes, layout, size);
            }
            self.put(bytes, |e, buffer, first| {
                let offset = first + layout.offset;
                let layout = TexelCopyBufferLayout { offset, ..layout };
                e.copy_buffer_to_texture(TexelCopyBufferInfo { buffer, layout }, to, size);
            });
        });
    }
}
