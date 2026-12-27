//! The second round of hiders: near trunks, rocks and houses that are copies of models. `Cover` has drawn the land
//! into the small depth picture, and the cut has placed the copies by it. Of what stands there the large solid shapes
//! are drawn on top, each by the vertex shader the picture itself uses, and only then is each cluster asked for by
//! itself. So all of it is of the same frame, and nothing is late after a turn.

use std::cell::RefCell;
use std::collections::HashMap;

use js_sys::Object;
use wasm_bindgen::prelude::*;
use web_sys::{GpuBindGroup, GpuBuffer, GpuCommandEncoder, GpuIndexFormat, GpuPipelineLayout, GpuRenderPipeline};

use crate::cover::{Screen, world_group};
use crate::device::Gpu;
use crate::gently::{Later, Making, Order, When};
use crate::js::{list, obj};
use crate::pools::{COPY_DST, COPY_SRC, INDEX, INDIRECT, Pools, STORAGE, buffer};
use crate::rows::{HIDE_ROOM, HIDE_SLOTS, PoolSizes, SeenRow, WARM_CLUSTERS};
use crate::sun_picture::{SOLID, Shapes, code};
use crate::wgsl;

/// One for all that no shader moves, and one for each group whose shaders move solid things.
pub(crate) const SLOTS: usize = HIDE_SLOTS;
/// Clusters in each. What finds no room hides nothing, and that is all.
pub(crate) const ROOM: usize = HIDE_ROOM;
const INDICES: usize = 288;
const ARGS: usize = 5;
/// The words that are new in each frame: the draws, and how many each slot has taken.
const DRAWS: usize = SLOTS * 2;
const FRESH: usize = DRAWS * (ARGS + 1) + 1;
/// Where the card counts how many there were, in bytes.
pub(crate) const ASKED: u32 = (DRAWS * (ARGS + 1) * 4) as u32;
/// From this share of half the screen's height on a hider is a large one.
const LARGE: f32 = 0.15;
/// And up to so many metres. What stands further off would take the places of the near ones, which hide far more.
const FAR: f32 = 150.0;
const LIMITS: usize = FRESH.next_multiple_of(4);
const LISTS: usize = 256;

pub(crate) struct Trunks {
    pick: (Later, GpuBindGroup),
    /// As `Pools::world_plain`, with these rows for the seen ones.
    world: GpuBindGroup,
    rows: GpuBuffer,
    indices: GpuBuffer,
    pub(crate) args: GpuBuffer,
    fresh: GpuBuffer,
    pub(crate) shapes: Shapes,
    /// What the card has now: the limits' bits, and the slot of each list.
    told: RefCell<Vec<u32>>,
    /// By the name of a group: does any of its shaders move things?
    moves: HashMap<u64, bool>,
}

impl Trunks {
    pub(crate) const PIPELINES: usize = 1;

    /// Not on phones.
    pub(crate) fn fit(pools: &Pools) -> bool {
        pools.sizes.pages >= PoolSizes::LAPTOP.pages
    }

    pub(crate) async fn new(gpu: &Gpu, pools: &Pools, making: &mut Making, [before, all]: [usize; 2]) -> Result<Trunks, String> {
        let count = WARM_CLUSTERS as usize + DRAWS * ROOM;
        let rows = buffer(gpu, "trunks", (count * size_of::<SeenRow>()) as u64, STORAGE)?;
        let indices = buffer(gpu, "trunks' indices", (DRAWS * ROOM * INDICES * 4) as u64, STORAGE | INDEX)?;
        let bytes = ((LIMITS + 4 + LISTS) * 4) as u64;
        let args = buffer(gpu, "trunks' draws", bytes, STORAGE | INDIRECT | COPY_DST | COPY_SRC)?;
        let fresh = buffer(gpu, "fresh trunks' draws", (FRESH * 4) as u64, COPY_SRC | COPY_DST)?;
        let mut words = [0u32; FRESH];
        for (slot, draw) in words[..DRAWS * ARGS].chunks_mut(ARGS).enumerate() {
            draw.copy_from_slice(&[0, 1, (slot * ROOM * INDICES) as u32, 0, 0]);
        }
        pools.write(&fresh, 0, &words);
        let (ro, rw) = ("read-only-storage", "storage");
        let parts = [
            (&pools.placed, ro),
            (&pools.tables, ro),
            (&pools.instances, ro),
            (&pools.steps.clusters, ro),
            (&rows, rw),
            (&indices, rw),
            (&args, rw),
        ];
        let (layout, group) = world_group(gpu, pools, crate::cover::COMPUTE, &parts);
        let (device, in_two) = (gpu.device.clone(), gpu.in_two);
        let make = move || {
            let module = crate::device::world_module(&device, in_two, wgsl::trunks().into());
            let layout = device.create_pipeline_layout(obj(&[("bindGroupLayouts", list(&[&layout]))]).unchecked_ref());
            let step = obj(&[("module", (&module).into())]);
            let d = obj(&[("layout", layout.into()), ("compute", step.into())]);
            (device.create_compute_pipeline_async(d.unchecked_ref()).unchecked_into(), module)
        };
        let orders = vec![(When::Rest, Order::new("trunks", make))];
        let done = making.make(orders, before, all).await?;
        let pick = done.into_iter().next().expect_throw("one pipeline");
        let world = pools.world_with_rows(gpu, &rows);
        let told = RefCell::default();
        Ok(Trunks { pick: (pick, group), world, rows, indices, args, fresh, shapes: Shapes::of_the_screen(), told, moves: HashMap::new() })
    }

    /// Which list goes to which slot. `least`: a hider's radius as a share of half the screen's height.
    pub(crate) fn tell(&self, pools: &Pools, least: f32, slots: &[(usize, usize)]) {
        let mut words = vec![0u32; 4 + LISTS];
        words[0] = least.to_bits();
        words[1] = LARGE.to_bits();
        words[2] = FAR.to_bits();
        for &(list, slot) in slots {
            words[4 + list] = slot as u32 + 1;
        }
        let mut told = self.told.borrow_mut();
        if *told != words {
            pools.write(&self.args, LIMITS as u32, &words);
            *told = words;
        }
    }

    /// Only groups that move something need a slot: for all others the engine's own shape stands where they do.
    pub(crate) fn moves(&mut self, name: u64, code: &js_sys::JsString) -> bool {
        *self.moves.entry(name).or_insert_with(|| code.includes("offset = move_", 0))
    }

    /// Makes what it needs to draw things that stand still.
    pub(crate) fn ready(&mut self, gpu: &Gpu, layout: &GpuPipelineLayout) -> bool {
        self.shapes.look();
        self.shapes.want(gpu, layout, SOLID, || code(SOLID));
        self.shapes.get(SOLID).is_some() && self.pick.0.is_there()
    }

    pub(crate) fn draw(
        &self,
        encoder: &GpuCommandEncoder,
        pools: &Pools,
        screen: &Screen,
        size: [u32; 2],
        shapes: &[(usize, &GpuRenderPipeline)],
        pyramid: impl FnOnce(),
    ) {
        let bytes = (FRESH * 4) as u32;
        let _ = encoder.copy_buffer_to_buffer_with_u32_and_u32_and_u32(&self.fresh, 0, &self.args, 0, bytes);
        let pass = encoder.begin_compute_pass();
        let Some(pick) = self.pick.0.get() else { return pass.end() };
        pass.set_pipeline(pick);
        pass.set_bind_group(0, Some(&self.pick.1));
        pass.dispatch_workgroups_indirect_with_u32(&pools.steps.clusters, 0);
        pass.end();
        let load: &Object = &screen.more_pass;
        if let Ok(pass) = encoder.begin_render_pass(load.unchecked_ref()) {
            let half = size.map(|n| n.div_ceil(2) as f32);
            pass.set_viewport(0.0, 0.0, half[0], half[1], 0.0, 1.0);
            pass.set_bind_group(0, Some(&self.world));
            pass.set_index_buffer(&self.indices, GpuIndexFormat::Uint32);
            for (slot, shape) in shapes {
                pass.set_pipeline(shape);
                for draw in [slot * 2, slot * 2 + 1] {
                    pass.draw_indexed_indirect_with_u32(&self.args, (draw * ARGS * 4) as u32);
                }
            }
            pass.end();
        }
        pyramid();
    }

    pub(crate) fn destroy(&self) {
        for b in [&self.rows, &self.indices, &self.args, &self.fresh] {
            b.destroy();
        }
    }
}
