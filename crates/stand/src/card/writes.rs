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

    /// The same for a texture.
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
            if layout.bytes_per_row.is_none_or(|n| n.is_multiple_of(COPY_BYTES_PER_ROW_ALIGNMENT)) {
                copies.copy_buffer_to_texture(TexelCopyBufferInfo { buffer, layout }, to, size);
                return;
            }
            let high = to.texture.format().block_dimensions().1;
            for ([y, z], offset) in single_rows(&layout, high, size) {
                let origin = Origin3d { y: to.origin.y + y, z: to.origin.z + z, ..to.origin };
                let layout = TexelCopyBufferLayout { offset, bytes_per_row: None, rows_per_image: None };
                let size = Extent3d { height: high.min(size.height - y), depth_or_array_layers: 1, ..size };
                let to = TexelCopyTextureInfo { origin, ..to };
                copies.copy_buffer_to_texture(TexelCopyBufferInfo { buffer, layout }, to, size);
            }
        }
    }
}

/// Copies want rows of whole 256 bytes, and only a row by itself needs no length. So a picture with shorter ones goes row by row: where each
/// lies in the texture, down and in depth, and its first byte. `high`: the lines in a row, 4 with formats made of blocks.
fn single_rows(layout: &TexelCopyBufferLayout, high: u32, size: Extent3d) -> impl Iterator<Item = ([u32; 2], u64)> {
    let row = u64::from(layout.bytes_per_row.unwrap_or(0));
    let rows = u64::from(layout.rows_per_image.unwrap_or(size.height.div_ceil(high)));
    let first = layout.offset;
    (0..size.depth_or_array_layers).flat_map(move |z| {
        (0..size.height.div_ceil(high)).map(move |y| ([y * high, z], first + (u64::from(z) * rows + u64::from(y)) * row))
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn short_rows_go_one_by_one() {
        let layout = TexelCopyBufferLayout { offset: 260, bytes_per_row: Some(128), rows_per_image: Some(128) };
        let size = |height, deep| Extent3d { width: 30, height, depth_or_array_layers: deep };
        let plain: Vec<_> = single_rows(&layout, 1, size(3, 1)).collect();
        assert_eq!(plain, [([0, 0], 260), ([1, 0], 388), ([2, 0], 516)]);
        let blocks: Vec<_> = single_rows(&layout, 4, size(8, 2)).collect();
        let second = 260 + 128 * 128;
        assert_eq!(blocks, [([0, 0], 260), ([4, 0], 388), ([0, 1], second), ([4, 1], second + 128)]);
    }
}
