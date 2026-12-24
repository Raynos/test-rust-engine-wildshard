//! `writeBuffer` and `writeTexture`.
//!
//! What is written goes through a few buffers that are used again and again, as browsers do it. wgpu's
//! own way makes a new one for each write, and in fast flight hundreds of small ones took more of a
//! frame than all the rest. What other threads have laid ready is only copied: see `dock`.

use std::ops::Range;

use wgpu::*;

use super::{Load, Opened, Place};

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
        // All copies from these are among the ones here, or went before.
        let done_with = self.dock.done_with();
        if !done_with.is_empty() {
            w.copies.get_or_insert_with(|| self.encoder());
        }
        let copies = w.copies.take()?;
        self.dock.recall(&copies, done_with);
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

    pub(super) fn encoder(&self) -> CommandEncoder {
        self.device.create_command_encoder(&Default::default())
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
        let copies = w.copies.get_or_insert_with(|| self.encoder());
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
        to: TexelCopyTextureInfo<'_>,
        bytes: &[u8],
        layout: TexelCopyBufferLayout,
        size: Extent3d,
    ) {
        // Copies want whole rows of 256 bytes, and writes don't.
        let row = layout.bytes_per_row;
        let is_even = row.is_some_and(|n| n.is_multiple_of(COPY_BYTES_PER_ROW_ALIGNMENT));
        if !is_even || !bytes.len().is_multiple_of(4) {
            self.flush();
            return self.queue.write_texture(to, bytes, layout, size);
        }
        self.put(bytes, |e, buffer, first| {
            let offset = first + layout.offset;
            let layout = TexelCopyBufferLayout { offset, ..layout };
            e.copy_buffer_to_texture(TexelCopyBufferInfo { buffer, layout }, to, size);
        });
    }

    /// Has bytes copied that another thread has laid ready. Those that lie with a card that is gone go
    /// nowhere: whoever wanted them has asked for them again.
    pub(super) fn copy_load(&self, to: &Buffer, at: u64, from: &Load, part: Range<usize>) {
        assert!(part.end <= from.length() as usize, "past the end of it");
        let docked = match &from.at {
            Place::Here(bytes) => return self.write_buffer(to, at, &bytes[part]),
            Place::Docked(d) => d.buffer(self.id),
        };
        let Some(buffer) = docked else { return };
        let (first, len) = (part.start as u64, part.len() as u64);
        let copy = |e: &mut CommandEncoder| e.copy_buffer_to_buffer(buffer, first, to, at, len);
        let is_even = [first, len, at].iter().all(|n| n.is_multiple_of(4));
        if !is_even || at + len > to.size() {
            // The card says what is wrong with it. Among the copies it would spoil all others.
            self.flush();
            let mut alone = self.encoder();
            copy(&mut alone);
            self.queue.submit([alone.finish()]);
            return;
        }
        let w = &mut *self.writes.borrow_mut();
        copy(w.copies.get_or_insert_with(|| self.encoder()));
    }

    /// The same for a texture. Whoever lays a picture ready sees to it that its rows are even.
    pub(super) fn load_texture(
        &self,
        to: TexelCopyTextureInfo<'_>,
        from: &Load,
        layout: TexelCopyBufferLayout,
        size: Extent3d,
    ) {
        let docked = match &from.at {
            Place::Here(bytes) => return self.write_texture(to, bytes, layout, size),
            Place::Docked(d) => d.buffer(self.id),
        };
        if let Some(buffer) = docked {
            let w = &mut *self.writes.borrow_mut();
            let copies = w.copies.get_or_insert_with(|| self.encoder());
            copies.copy_buffer_to_texture(TexelCopyBufferInfo { buffer, layout }, to, size);
        }
    }
}
