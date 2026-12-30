//! WebGPU as the browser has it, over wgpu. Descriptors are plain objects here too, with the names and
//! the defaults of the WebGPU specification.

use std::borrow::Cow;
use std::cell::{Cell, RefCell};
use std::ops::Range;
use std::rc::Rc;
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::mpsc::{Receiver, Sender, channel};
use std::sync::{Arc, LazyLock, Mutex, PoisonError};
use std::time::{Duration, Instant};

use wgpu::*;

use crate::aside;
use crate::brush::{self, Brush};
use crate::bytes::{ArrayBuffer, Uint8Array, View, buffer_of};
use crate::files::Blob;
use crate::paper::Paper;
use crate::promise::{Promise, Teller};
use crate::thread::{Inbox, Mail, inbox};
use crate::value::{Array, Function, JsCast, JsValue, Object, sort};

mod dock;
mod writes;
pub use dock::Load;
use dock::{Dock, Place};
use writes::Writes;

type Done<T = ()> = Result<T, JsValue>;

/// Between two pictures where no screen says otherwise.
pub(crate) const PERIOD: Duration = Duration::from_nanos(1_000_000_000 / 60);
/// So often a card is asked what it has finished, while somebody waits for it.
const LOOK: Duration = Duration::from_micros(250);
/// A card that was given back is still asked for so long, so that everybody hears of it.
const LAST_LOOKS: Duration = Duration::from_secs(1);

/// The one way to the system's graphics cards.
pub fn instance() -> &'static Instance {
    static ALL: LazyLock<Instance> = LazyLock::new(|| {
        let mut d = InstanceDescriptor::new_without_display_handle();
        d.backends = Backends::METAL;
        // The browser's page checks every change. This would look at each draw on the card once more.
        d.flags = InstanceFlags::empty();
        Instance::new(d)
    });
    &ALL
}

fn wrong(e: &dyn std::fmt::Display) -> JsValue {
    JsValue::from(Object::new()).with("message", e.to_string())
}

// Reading descriptors.

fn own<T: Clone + 'static>(of: &JsValue, name: &str) -> Option<T> {
    of.field(name).as_host::<T>().cloned()
}
fn need<T: Clone + 'static>(of: &JsValue, name: &str) -> T {
    own(of, name).unwrap_or_else(|| panic!("{name} is missing in {of:?}"))
}
fn number(of: &JsValue, name: &str) -> Option<f64> {
    of.field(name).as_f64()
}
fn count(of: &JsValue, name: &str) -> Option<u32> {
    number(of, name).map(|n| n as u32)
}
fn yes(of: &JsValue, name: &str) -> bool {
    of.field(name).is_truthy()
}
fn text(of: &JsValue, name: &str) -> Option<Arc<str>> {
    of.field(name).text().cloned()
}
fn all(of: &JsValue, name: &str) -> Vec<JsValue> {
    let v = of.field(name);
    v.dyn_ref::<Array>().map_or(Vec::new(), Array::to_vec)
}
/// The field, if it is an object.
fn part(of: &JsValue, name: &str) -> Option<JsValue> {
    Some(of.field(name)).filter(|v| v.obj().is_some())
}
/// One of a few words, or `other` where nothing is said.
fn word<T: Copy>(of: &JsValue, name: &str, words: &[(&str, T)], other: T) -> T {
    let Some(said) = text(of, name) else {
        return other;
    };
    let found = words.iter().find(|w| *w.0 == *said);
    found.unwrap_or_else(|| panic!("{name} can't be {said}")).1
}

/// Three numbers, as a list or by name.
fn three(v: &JsValue, names: [&str; 3], other: [u32; 3]) -> [u32; 3] {
    let list = v.dyn_ref::<Array>();
    std::array::from_fn(|i| {
        let n = match list {
            Some(l) => l.get(i as u32).as_f64(),
            None => number(v, names[i]),
        };
        n.map_or(other[i], |n| n as u32)
    })
}
fn extent(v: &JsValue) -> Extent3d {
    let names = ["width", "height", "depthOrArrayLayers"];
    let [width, height, depth_or_array_layers] = three(v, names, [1; 3]);
    Extent3d {
        width,
        height,
        depth_or_array_layers,
    }
}

// wgpu keeps the bits of WebGPU in the first word, and its own in the second.
fn buffer_usages(web: u32) -> BufferUsages {
    let mut bits = BufferUsages::empty().bits();
    bits.0[0] = web;
    BufferUsages::from_bits_truncate(bits)
}
fn stages(web: u32) -> ShaderStages {
    let mut bits = ShaderStages::empty().bits();
    bits.0[0] = web;
    ShaderStages::from_bits_truncate(bits)
}

const FORMATS: [(&str, TextureFormat); 17] = [
    ("r8unorm", TextureFormat::R8Unorm),
    ("rg8unorm", TextureFormat::Rg8Unorm),
    ("rgba8unorm", TextureFormat::Rgba8Unorm),
    ("rgba8unorm-srgb", TextureFormat::Rgba8UnormSrgb),
    ("bgra8unorm", TextureFormat::Bgra8Unorm),
    ("bgra8unorm-srgb", TextureFormat::Bgra8UnormSrgb),
    ("r32float", TextureFormat::R32Float),
    ("r16float", TextureFormat::R16Float),
    ("rg16float", TextureFormat::Rg16Float),
    ("rgba16float", TextureFormat::Rgba16Float),
    ("rg11b10ufloat", TextureFormat::Rg11b10Ufloat),
    ("depth32float", TextureFormat::Depth32Float),
    ("depth16unorm", TextureFormat::Depth16Unorm),
    ("bc7-rgba-unorm", TextureFormat::Bc7RgbaUnorm),
    ("bc7-rgba-unorm-srgb", TextureFormat::Bc7RgbaUnormSrgb),
    (
        "astc-4x4-unorm",
        TextureFormat::Astc {
            block: AstcBlock::B4x4,
            channel: AstcChannel::Unorm,
        },
    ),
    (
        "astc-4x4-unorm-srgb",
        TextureFormat::Astc {
            block: AstcBlock::B4x4,
            channel: AstcChannel::UnormSrgb,
        },
    ),
];
fn format_named(name: &str) -> TextureFormat {
    let found = FORMATS.iter().find(|f| f.0 == name);
    found.unwrap_or_else(|| panic!("no format {name}")).1
}
fn format(of: &JsValue) -> Option<TextureFormat> {
    text(of, "format").map(|f| format_named(&f))
}

const DIMENSIONS: [(&str, TextureViewDimension); 6] = [
    ("1d", TextureViewDimension::D1),
    ("2d", TextureViewDimension::D2),
    ("2d-array", TextureViewDimension::D2Array),
    ("cube", TextureViewDimension::Cube),
    ("cube-array", TextureViewDimension::CubeArray),
    ("3d", TextureViewDimension::D3),
];
const COMPARES: [(&str, CompareFunction); 8] = [
    ("never", CompareFunction::Never),
    ("less", CompareFunction::Less),
    ("equal", CompareFunction::Equal),
    ("less-equal", CompareFunction::LessEqual),
    ("greater", CompareFunction::Greater),
    ("not-equal", CompareFunction::NotEqual),
    ("greater-equal", CompareFunction::GreaterEqual),
    ("always", CompareFunction::Always),
];
fn dimension(of: &JsValue, name: &str) -> TextureViewDimension {
    word(of, name, &DIMENSIONS, TextureViewDimension::D2)
}

// Cards in use on this thread.

struct Card {
    id: u64,
    js: JsValue,
    device: Device,
    /// Says why it went.
    lose: Function,
    /// How many wait for something that it has to finish.
    open: Rc<Cell<u32>>,
    /// Until when it is still asked after it was given back.
    until: Cell<Option<Instant>>,
}
thread_local! {
    static CARDS: RefCell<Vec<Rc<Card>>> = const { RefCell::new(Vec::new()) };
    static LOOKED: Cell<Option<Instant>> = const { Cell::new(None) };
}

/// Lets those know that wait for a card.
pub(crate) fn look() {
    let now = Instant::now();
    if LOOKED.get().is_some_and(|at| now < at + LOOK) {
        return;
    }
    let cards = CARDS.with(|c| c.borrow().clone());
    for c in &cards {
        if c.open.get() > 0 || c.until.get().is_some() {
            LOOKED.set(Some(now));
            let _ = c.device.poll(PollType::Poll);
        }
        if c.until.get().is_some_and(|t| t < now) {
            CARDS.with(|all| all.borrow_mut().retain(|o| o.id != c.id));
        }
    }
}
pub(crate) fn next_look() -> Option<Instant> {
    let waits = CARDS.with(|all| {
        let all = all.borrow();
        all.iter()
            .any(|c| c.open.get() > 0 || c.until.get().is_some())
    });
    waits.then(|| LOOKED.get().map_or_else(Instant::now, |at| at + LOOK))
}

fn with_card(id: u64, f: impl FnOnce(&Card)) {
    let card = CARDS.with(|all| all.borrow().iter().find(|c| c.id == id).cloned());
    if let Some(c) = card {
        f(&c);
    }
}

/// Everything that belongs to one device.
#[derive(Clone)]
struct Opened {
    id: u64,
    device: Device,
    queue: Queue,
    open: Rc<Cell<u32>>,
    scopes: Rc<RefCell<Vec<ErrorScopeGuard>>>,
    writes: Rc<RefCell<Writes>>,
    dock: Arc<Dock>,
}
impl Opened {
    /// A promise that the card settles. Until then it is asked again and again.
    fn promise(&self) -> (Promise, Teller) {
        let (promise, teller) = Promise::from_elsewhere();
        self.open.set(self.open.get() + 1);
        let open = self.open.clone();
        promise.when(move |_| open.set(open.get() - 1));
        (promise, teller)
    }
}

// Opening one.

struct Way;
pub(crate) fn gpu() -> JsValue {
    let preferred = JsValue::call(|_, _| Ok("bgra8unorm".into()));
    JsValue::host(Way).with("getPreferredCanvasFormat", preferred)
}

macro_rules! descriptors {
    ($($name:ident)*) => {$(sort!($name: Object, JsValue::is_object);)*};
}
descriptors!(GpuTexelCopyTextureInfo GpuTexelCopyBufferLayout GpuExtent3dDict);

sort!(Gpu: Object, |v| v.as_host::<Way>().is_some());
sort!(GpuAdapter: Object, |v| v.as_host::<Adapter>().is_some());
sort!(GpuDevice: Object, |v| v.as_host::<Opened>().is_some());
sort!(GpuQueue: Object, |v| v.as_host::<Opened>().is_some());
sort!(GpuBuffer: Object, |v| v.as_host::<Memory>().is_some());
sort!(GpuTexture: Object, |v| v.as_host::<Texture>().is_some());
sort!(GpuTextureView: Object, |v| v.as_host::<TextureView>().is_some());
sort!(GpuSampler: Object, |v| v.as_host::<Sampler>().is_some());
sort!(GpuQuerySet: Object, |v| v.as_host::<QuerySet>().is_some());
sort!(GpuBindGroup: Object, |v| v.as_host::<BindGroup>().is_some());
sort!(GpuBindGroupLayout: Object, |v| v.as_host::<BindGroupLayout>().is_some());
sort!(GpuPipelineLayout: Object, |v| v.as_host::<PipelineLayout>().is_some());
sort!(GpuRenderPipeline: Object, |v| v.as_host::<RenderPipeline>().is_some());
sort!(GpuComputePipeline: Object, |v| v.as_host::<ComputePipeline>().is_some());
sort!(GpuShaderModule: Object, |v| v.as_host::<Arc<Module>>().is_some());
sort!(GpuCommandEncoder: Object, |v| v.as_host::<Encoder>().is_some());
sort!(GpuCommandBuffer: Object, |v| v.as_host::<Finished>().is_some());
sort!(GpuRenderPassEncoder: Object, |v| v.as_host::<Drawing>().is_some());
sort!(GpuComputePassEncoder: Object, |v| v.as_host::<Working>().is_some());
sort!(GpuCanvasContext: Object, |v| v.as_host::<Arc<Canvas>>().is_some());
sort!(OffscreenCanvas: Object, |v| v.as_host::<Arc<Canvas>>().is_some()
    || v.as_host::<Paper>().is_some());

type Encoder = RefCell<Option<CommandEncoder>>;
type Finished = RefCell<Option<CommandBuffer>>;
type Drawing = RefCell<Option<RenderPass<'static>>>;
type Working = RefCell<Option<ComputePass<'static>>>;

fn it<T: 'static>(v: &impl AsRef<JsValue>) -> &T {
    let v: &JsValue = v.as_ref();
    v.as_host()
        .unwrap_or_else(|| panic!("{v:?} is no {}", std::any::type_name::<T>()))
}

impl Gpu {
    pub fn request_adapter_with_options(&self, _: &Object) -> Promise {
        let ask = RequestAdapterOptions {
            power_preference: PowerPreference::HighPerformance,
            ..Default::default()
        };
        let found = pollster::block_on(instance().request_adapter(&ask));
        Promise::done(Ok(found.map_or(JsValue::NULL, JsValue::host)))
    }
}

/// Features by the names that WebGPU has for them.
const FEATURES: [(&str, Features); 6] = [
    (
        "texture-compression-astc",
        Features::TEXTURE_COMPRESSION_ASTC,
    ),
    ("texture-compression-bc", Features::TEXTURE_COMPRESSION_BC),
    ("timestamp-query", Features::TIMESTAMP_QUERY),
    (
        "rg11b10ufloat-renderable",
        Features::RG11B10UFLOAT_RENDERABLE,
    ),
    ("shader-f16", Features::SHADER_F16),
    ("subgroups", Features::SUBGROUP),
];

pub struct GpuSupportedFeatures(Features);
impl GpuSupportedFeatures {
    pub fn has(&self, name: &str) -> bool {
        let found = FEATURES.iter().find(|f| f.0 == name);
        found.is_some_and(|f| self.0.contains(f.1))
    }
}
/// The card's name: whose it is and which one.
pub struct GpuAdapterInfo(JsValue, String);
impl AsRef<JsValue> for GpuAdapterInfo {
    fn as_ref(&self) -> &JsValue {
        &self.0
    }
}
impl std::ops::Deref for GpuAdapterInfo {
    type Target = JsValue;
    fn deref(&self) -> &JsValue {
        &self.0
    }
}
impl GpuAdapterInfo {
    pub fn vendor(&self) -> String {
        let first = self.1.split(' ').next();
        first.unwrap_or_default().to_lowercase()
    }
    pub fn architecture(&self) -> String {
        let rest = self.1.split_once(' ').map(|n| n.1);
        rest.unwrap_or_default().to_lowercase()
    }
    pub fn device(&self) -> String {
        String::new()
    }
    pub fn description(&self) -> String {
        "through wgpu".into()
    }
}

impl GpuAdapter {
    pub fn features(&self) -> GpuSupportedFeatures {
        GpuSupportedFeatures(it::<Adapter>(self).features())
    }
    pub fn info(&self) -> GpuAdapterInfo {
        let info = it::<Adapter>(self).get_info();
        GpuAdapterInfo(Object::new().into(), info.name)
    }
    pub fn limits(&self) -> JsValue {
        let l = it::<Adapter>(self).limits();
        let all = [
            ("maxBufferSize", l.max_buffer_size as f64),
            (
                "maxStorageBufferBindingSize",
                l.max_storage_buffer_binding_size as f64,
            ),
            (
                "maxStorageBuffersPerShaderStage",
                l.max_storage_buffers_per_shader_stage as f64,
            ),
            ("maxTextureArrayLayers", l.max_texture_array_layers as f64),
            ("maxTextureDimension2D", l.max_texture_dimension_2d as f64),
            (
                "maxComputeWorkgroupsPerDimension",
                l.max_compute_workgroups_per_dimension as f64,
            ),
            (
                "maxComputeInvocationsPerWorkgroup",
                l.max_compute_invocations_per_workgroup as f64,
            ),
        ];
        let to = JsValue::from(Object::new());
        all.into_iter().fold(to, |to, (n, v)| to.with(n, v))
    }

    pub fn request_device_with_descriptor(&self, d: &Object) -> Promise {
        let (features, limits) = match wishes(d) {
            Ok(both) => both,
            Err(why) => return Promise::done(Err(wrong(&why))),
        };
        let ask = DeviceDescriptor {
            label: None,
            required_features: features,
            required_limits: limits,
            memory_hints: MemoryHints::Performance,
            ..Default::default()
        };
        let asked = pollster::block_on(it::<Adapter>(self).request_device(&ask));
        Promise::done(match asked {
            Ok((device, queue)) => Ok(opened(device, queue)),
            Err(e) => Err(wrong(&e)),
        })
    }
}

/// What the engine wants of the card beyond what every card has. A wish that nobody here knows is an error, as in a browser:
/// without a word the engine would go on with less than it asked for, and end at the first step that needs it.
fn wishes(d: &JsValue) -> Result<(Features, Limits), String> {
    let mut features = Features::empty();
    for name in all(d, "requiredFeatures") {
        let found = FEATURES.iter().find(|f| name == f.0);
        let found = found.ok_or_else(|| format!("the app doesn't know the feature {name:?}"))?;
        features |= found.1;
    }
    let mut limits = Limits::default();
    for (name, n) in d.field("requiredLimits").fields() {
        let n = n.as_f64().ok_or_else(|| format!("the limit {name} is no number"))?;
        match &*name {
            "maxBufferSize" => limits.max_buffer_size = n as _,
            "maxStorageBufferBindingSize" => limits.max_storage_buffer_binding_size = n as _,
            "maxTextureArrayLayers" => limits.max_texture_array_layers = n as _,
            // Nine as soon as the pages of shapes lie in two buffers.
            "maxStorageBuffersPerShaderStage" => {
                limits.max_storage_buffers_per_shader_stage = n as _;
            }
            _ => return Err(format!("the app doesn't know the limit {name}")),
        }
    }
    Ok((features, limits))
}

fn opened(device: Device, queue: Queue) -> JsValue {
    static NEXT: AtomicU64 = AtomicU64::new(0);
    let id = NEXT.fetch_add(1, Ordering::Relaxed);
    let home = inbox();
    device.on_uncaptured_error(Arc::new(move |e: Error| {
        let why = e.to_string();
        home.put(Mail::Do(Box::new(move || {
            with_card(id, |c| {
                let event = JsValue::from(Object::new()).with("error", wrong(&why));
                let hear = c.js.field("onuncapturederror");
                if let Some(f) = hear.dyn_ref::<Function>() {
                    let _ = f.call1(&c.js, &event);
                }
            });
        })));
    }));
    let home = inbox();
    let dock = Dock::open(id, &device);
    // Weak: the dock holds the card.
    let gone = Arc::downgrade(&dock);
    device.set_device_lost_callback(move |reason, why| {
        if let Some(dock) = gone.upgrade() {
            dock.shut();
        }
        let reason = match reason {
            DeviceLostReason::Destroyed => "destroyed",
            _ => "unknown",
        };
        home.put(Mail::Do(Box::new(move || {
            with_card(id, |c| {
                let info = wrong(&why).with("reason", reason);
                let _ = c.lose.call1(&JsValue::UNDEFINED, &info);
                c.until.set(Some(Instant::now() + LAST_LOOKS));
            });
        })));
    });
    let mut lose = None;
    let lost = Promise::new(&mut |yes, _| lose = Some(yes));
    let open = Rc::new(Cell::new(0));
    let it = Opened {
        id,
        device: device.clone(),
        queue,
        open: open.clone(),
        scopes: Rc::default(),
        writes: Rc::new(RefCell::new(Writes::new(&device))),
        dock,
    };
    let js = JsValue::host(it).with("lost", lost);
    let card = Card {
        id,
        js: js.clone(),
        device,
        lose: lose.expect("a promise says at once how to settle it"),
        open,
        until: Cell::new(None),
    };
    CARDS.with(|all| all.borrow_mut().push(Rc::new(card)));
    js
}

#[derive(Clone, Copy, Debug)]
pub enum GpuErrorFilter {
    Validation,
    OutOfMemory,
    Internal,
}

impl GpuDevice {
    fn it(&self) -> &Opened {
        it(self)
    }
    pub fn queue(&self) -> GpuQueue {
        JsValue::host(self.it().clone()).into()
    }
    pub fn destroy(&self) {
        let it = self.it();
        it.dock.close();
        it.device.destroy();
        with_card(it.id, |c| {
            c.until.set(Some(Instant::now() + LAST_LOOKS));
        });
    }

    pub fn push_error_scope(&self, filter: GpuErrorFilter) {
        let filter = match filter {
            GpuErrorFilter::Validation => ErrorFilter::Validation,
            GpuErrorFilter::OutOfMemory => ErrorFilter::OutOfMemory,
            GpuErrorFilter::Internal => ErrorFilter::Internal,
        };
        let scope = self.it().device.push_error_scope(filter);
        self.it().scopes.borrow_mut().push(scope);
    }
    pub fn pop_error_scope(&self) -> Promise {
        let Some(scope) = self.it().scopes.borrow_mut().pop() else {
            return Promise::done(Err("no error scope is open".into()));
        };
        let said = pollster::block_on(scope.pop());
        Promise::done(Ok(said.map_or(JsValue::NULL, |e| wrong(&e))))
    }

    pub fn create_buffer(&self, d: &Object) -> Done<GpuBuffer> {
        let size = number(d, "size").ok_or("a buffer needs a size")? as u64;
        let usage = buffer_usages(count(d, "usage").unwrap_or(0));
        let label = text(d, "label");
        let buffer = self.it().device.create_buffer(&BufferDescriptor {
            label: label.as_deref(),
            size,
            usage,
            mapped_at_creation: false,
        });
        let of = self.it().clone();
        Ok(JsValue::host(Memory { buffer, of }).into())
    }

    pub fn create_texture(&self, d: &Object) -> Done<GpuTexture> {
        let label = text(d, "label");
        let formats: Vec<_> = all(d, "viewFormats")
            .iter()
            .filter_map(|f| f.text().map(|f| format_named(f)))
            .collect();
        let dimensions = [
            ("1d", TextureDimension::D1),
            ("2d", TextureDimension::D2),
            ("3d", TextureDimension::D3),
        ];
        let texture = self.it().device.create_texture(&TextureDescriptor {
            label: label.as_deref(),
            size: extent(&d.field("size")),
            mip_level_count: count(d, "mipLevelCount").unwrap_or(1),
            sample_count: count(d, "sampleCount").unwrap_or(1),
            dimension: word(d, "dimension", &dimensions, TextureDimension::D2),
            format: format(d).ok_or("a texture needs a format")?,
            usage: TextureUsages::from_bits_truncate(count(d, "usage").unwrap_or(0)),
            view_formats: &formats,
            texture_binding_view_dimension: None,
        });
        Ok(JsValue::host(texture).into())
    }

    pub fn create_sampler_with_descriptor(&self, d: &Object) -> GpuSampler {
        let filters = [
            ("nearest", FilterMode::Nearest),
            ("linear", FilterMode::Linear),
        ];
        let mips = [
            ("nearest", MipmapFilterMode::Nearest),
            ("linear", MipmapFilterMode::Linear),
        ];
        let sides = [
            ("clamp-to-edge", AddressMode::ClampToEdge),
            ("repeat", AddressMode::Repeat),
            ("mirror-repeat", AddressMode::MirrorRepeat),
        ];
        let side = |name| word(d, name, &sides, AddressMode::ClampToEdge);
        let compare =
            text(d, "compare").map(|_| word(d, "compare", &COMPARES, CompareFunction::Always));
        let sampler = self.it().device.create_sampler(&SamplerDescriptor {
            address_mode_u: side("addressModeU"),
            address_mode_v: side("addressModeV"),
            address_mode_w: side("addressModeW"),
            mag_filter: word(d, "magFilter", &filters, FilterMode::Nearest),
            min_filter: word(d, "minFilter", &filters, FilterMode::Nearest),
            mipmap_filter: word(d, "mipmapFilter", &mips, MipmapFilterMode::Nearest),
            compare,
            anisotropy_clamp: count(d, "maxAnisotropy").unwrap_or(1) as u16,
            ..Default::default()
        });
        JsValue::host(sampler).into()
    }

    pub fn create_query_set(&self, d: &Object) -> Done<GpuQuerySet> {
        let set = self.it().device.create_query_set(&QuerySetDescriptor {
            label: None,
            ty: QueryType::Timestamp,
            count: count(d, "count").unwrap_or(0),
        });
        Ok(JsValue::host(set).into())
    }

    pub fn create_bind_group_layout(&self, d: &Object) -> Done<GpuBindGroupLayout> {
        let entries: Vec<_> = all(d, "entries").iter().map(layout_entry).collect();
        let layout = BindGroupLayoutDescriptor {
            label: None,
            entries: &entries,
        };
        let layout = self.it().device.create_bind_group_layout(&layout);
        Ok(JsValue::host(layout).into())
    }

    pub fn create_bind_group(&self, d: &Object) -> GpuBindGroup {
        enum Part {
            Buffer(Buffer, u64, Option<BufferSize>),
            View(TextureView),
            Sampler(Sampler),
        }
        let parts = all(d, "entries").into_iter().map(|e| {
            let r = e.field("resource");
            let part = if let Some(v) = r.as_host::<TextureView>() {
                Part::View(v.clone())
            } else if let Some(s) = r.as_host::<Sampler>() {
                Part::Sampler(s.clone())
            } else {
                let size = number(&r, "size").and_then(|n| BufferSize::new(n as u64));
                let at = number(&r, "offset").unwrap_or(0.0) as u64;
                Part::Buffer(need::<Memory>(&r, "buffer").buffer, at, size)
            };
            (count(&e, "binding").unwrap_or(0), part)
        });
        let parts: Vec<_> = parts.collect();
        let entries: Vec<_> = parts
            .iter()
            .map(|(binding, part)| BindGroupEntry {
                binding: *binding,
                resource: match part {
                    Part::View(v) => BindingResource::TextureView(v),
                    Part::Sampler(s) => BindingResource::Sampler(s),
                    Part::Buffer(buffer, offset, size) => BindingResource::Buffer(BufferBinding {
                        buffer,
                        offset: *offset,
                        size: *size,
                    }),
                },
            })
            .collect();
        let group = self.it().device.create_bind_group(&BindGroupDescriptor {
            label: None,
            layout: &need(d, "layout"),
            entries: &entries,
        });
        JsValue::host(group).into()
    }

    pub fn create_pipeline_layout(&self, d: &Object) -> GpuPipelineLayout {
        let layouts: Vec<Option<BindGroupLayout>> = all(d, "bindGroupLayouts")
            .iter()
            .map(|l| l.as_host::<BindGroupLayout>().cloned())
            .collect();
        let layouts: Vec<_> = layouts.iter().map(Option::as_ref).collect();
        let layout = PipelineLayoutDescriptor {
            label: None,
            bind_group_layouts: &layouts,
            immediate_size: 0,
        };
        let layout = self.it().device.create_pipeline_layout(&layout);
        JsValue::host(layout).into()
    }

    /// Reads the code only when a pipeline is made of it, on that pipeline's thread.
    pub fn create_shader_module(&self, d: &Object) -> GpuShaderModule {
        let module = Arc::new(Module {
            code: text(d, "code").unwrap_or_default(),
            made: Mutex::default(),
        });
        // wgpu says all there is to say in the pipeline's error.
        let info = JsValue::call(|_, _| {
            let none = JsValue::from(Object::new()).with("messages", Array::new());
            Ok(Promise::done(Ok(none)).into())
        });
        JsValue::host(module)
            .with("getCompilationInfo", info)
            .into()
    }

    pub fn create_render_pipeline_async(&self, d: &Object) -> Promise {
        let plan = DrawPlan::of(d);
        self.compile(move |device| JsMaker::Draw(plan.make(device)))
    }
    pub fn create_render_pipeline(&self, d: &Object) -> Done<GpuRenderPipeline> {
        Ok(JsValue::host(DrawPlan::of(d).make(&self.it().device)).into())
    }
    pub fn create_compute_pipeline_async(&self, d: &Object) -> Promise {
        let plan = WorkPlan::of(d);
        self.compile(move |device| JsMaker::Work(plan.make(device)))
    }

    /// Compiles beside the frames, as browsers do.
    fn compile(&self, make: impl FnOnce(&Device) -> JsMaker + Send + 'static) -> Promise {
        let (promise, teller) = Promise::from_elsewhere();
        let device = self.it().device.clone();
        let body = move || {
            let scope = device.push_error_scope(ErrorFilter::Validation);
            let inside = device.push_error_scope(ErrorFilter::Internal);
            let made = make(&device);
            let inside = pollster::block_on(inside.pop());
            let error = inside.or(pollster::block_on(scope.pop()));
            let error = error.map(|e| e.to_string());
            teller.tell(move || match (error, made) {
                (Some(e), _) => Err(wrong(&e)),
                (None, JsMaker::Draw(p)) => Ok(JsValue::host(p)),
                (None, JsMaker::Work(p)) => Ok(JsValue::host(p)),
            });
        };
        let thread = std::thread::Builder::new()
            .name("compile".into())
            .stack_size(8 << 20)
            .spawn(body);
        match thread {
            Ok(_) => promise,
            Err(e) => Promise::done(Err(wrong(&e))),
        }
    }

    pub fn create_command_encoder(&self) -> GpuCommandEncoder {
        let new = self.it().device.create_command_encoder(&Default::default());
        JsValue::host(RefCell::new(Some(new))).into()
    }
}

/// What a compiling thread sends back.
enum JsMaker {
    Draw(RenderPipeline),
    Work(ComputePipeline),
}

fn layout_entry(e: &JsValue) -> BindGroupLayoutEntry {
    let ty = if let Some(b) = part(e, "buffer") {
        let kinds = [
            ("uniform", BufferBindingType::Uniform),
            ("storage", BufferBindingType::Storage { read_only: false }),
            (
                "read-only-storage",
                BufferBindingType::Storage { read_only: true },
            ),
        ];
        BindingType::Buffer {
            ty: word(&b, "type", &kinds, BufferBindingType::Uniform),
            has_dynamic_offset: yes(&b, "hasDynamicOffset"),
            min_binding_size: number(&b, "minBindingSize").and_then(|n| BufferSize::new(n as u64)),
        }
    } else if let Some(s) = part(e, "sampler") {
        let kinds = [
            ("filtering", SamplerBindingType::Filtering),
            ("non-filtering", SamplerBindingType::NonFiltering),
            ("comparison", SamplerBindingType::Comparison),
        ];
        BindingType::Sampler(word(&s, "type", &kinds, SamplerBindingType::Filtering))
    } else if let Some(t) = part(e, "texture") {
        let kinds = [
            ("float", TextureSampleType::Float { filterable: true }),
            (
                "unfilterable-float",
                TextureSampleType::Float { filterable: false },
            ),
            ("depth", TextureSampleType::Depth),
            ("sint", TextureSampleType::Sint),
            ("uint", TextureSampleType::Uint),
        ];
        BindingType::Texture {
            sample_type: word(&t, "sampleType", &kinds, kinds[0].1),
            view_dimension: dimension(&t, "viewDimension"),
            multisampled: yes(&t, "multisampled"),
        }
    } else if let Some(t) = part(e, "storageTexture") {
        let kinds = [
            ("write-only", StorageTextureAccess::WriteOnly),
            ("read-only", StorageTextureAccess::ReadOnly),
            ("read-write", StorageTextureAccess::ReadWrite),
        ];
        BindingType::StorageTexture {
            access: word(&t, "access", &kinds, StorageTextureAccess::WriteOnly),
            format: format(&t).expect("a storage texture has a format"),
            view_dimension: dimension(&t, "viewDimension"),
        }
    } else {
        panic!("what is bound at {e:?}?")
    };
    BindGroupLayoutEntry {
        binding: count(e, "binding").unwrap_or(0),
        visibility: stages(count(e, "visibility").unwrap_or(0)),
        ty,
        count: None,
    }
}

// Pipelines. A plan holds all that a descriptor says, so that it can go to another thread.

type Constants = Vec<(Arc<str>, f64)>;

struct Module {
    code: Arc<str>,
    /// One for each set of constants that a pipeline gave it.
    made: Mutex<Vec<(Constants, ShaderModule)>>,
}
impl Module {
    fn get(&self, device: &Device, constants: &Constants) -> ShaderModule {
        // Who comes second waits here and doesn't read the code again.
        let mut made = self.made.lock().unwrap_or_else(PoisonError::into_inner);
        if let Some((_, m)) = made.iter().find(|m| m.0 == *constants) {
            return m.clone();
        }
        let m = device.create_shader_module(ShaderModuleDescriptor {
            label: None,
            source: ShaderSource::Wgsl(settled(&self.code, constants).into()),
        });
        made.push((constants.clone(), m.clone()));
        m
    }
}

/// The code with each `override` as a `const`: with the value it is given, or else its own. wgpu 31 can do that
/// itself, but it refuses some correct shaders then ("ExpressionAlreadyInScope"), four of one zone among them.
/// An `override` has to begin its line. One without any value stays, and wgpu says so.
fn settled(code: &str, constants: &Constants) -> String {
    let line = |line: &str| -> Option<String> {
        let (head, rest) = line.strip_prefix("override ")?.split_once(';')?;
        let (head, own) = match head.split_once('=') {
            Some((head, own)) => (head, Some(own.trim().to_string())),
            None => (head, None),
        };
        let (name, kind) = head.split_once(':')?;
        let (name, kind) = (name.trim(), kind.trim());
        let given = constants.iter().find(|c| *c.0 == *name).map(|c| c.1);
        let given = given.map(|v| match kind {
            "bool" => (v != 0.0).to_string(),
            "f32" => format!("{:?}", v as f32),
            _ => v.to_string(),
        });
        let value = given.or(own)?;
        Some(format!("const {name}: {kind} = {value};{rest}"))
    };
    let lines = code.split_inclusive('\n');
    lines
        .map(|l| line(l).map_or(Cow::Borrowed(l), Cow::Owned))
        .collect()
}

/// A stage: its code, where it begins, and the values it is given.
struct Stage {
    module: Arc<Module>,
    entry: Option<Arc<str>>,
    constants: Constants,
}
impl Stage {
    fn of(d: &JsValue) -> Stage {
        let constants = d.field("constants").fields();
        let constants = constants.into_iter();
        Stage {
            module: need(d, "module"),
            entry: text(d, "entryPoint"),
            constants: constants
                .filter_map(|(k, v)| Some((k, v.as_f64()?)))
                .collect(),
        }
    }
    fn module(&self, device: &Device) -> ShaderModule {
        self.module.get(device, &self.constants)
    }
}

struct Corners {
    stride: u64,
    step: VertexStepMode,
    parts: Vec<VertexAttribute>,
}

struct DrawPlan {
    layout: Option<PipelineLayout>,
    vertex: Stage,
    corners: Vec<Option<Corners>>,
    fragment: Option<(Stage, Vec<Option<ColorTargetState>>)>,
    primitive: PrimitiveState,
    depth: Option<DepthStencilState>,
    samples: MultisampleState,
}

fn blend(d: &JsValue) -> BlendComponent {
    let factors = [
        ("zero", BlendFactor::Zero),
        ("one", BlendFactor::One),
        ("src", BlendFactor::Src),
        ("one-minus-src", BlendFactor::OneMinusSrc),
        ("src-alpha", BlendFactor::SrcAlpha),
        ("one-minus-src-alpha", BlendFactor::OneMinusSrcAlpha),
        ("dst", BlendFactor::Dst),
        ("one-minus-dst", BlendFactor::OneMinusDst),
        ("dst-alpha", BlendFactor::DstAlpha),
        ("one-minus-dst-alpha", BlendFactor::OneMinusDstAlpha),
        ("constant", BlendFactor::Constant),
        ("one-minus-constant", BlendFactor::OneMinusConstant),
    ];
    let operations = [
        ("add", BlendOperation::Add),
        ("subtract", BlendOperation::Subtract),
        ("reverse-subtract", BlendOperation::ReverseSubtract),
        ("min", BlendOperation::Min),
        ("max", BlendOperation::Max),
    ];
    BlendComponent {
        src_factor: word(d, "srcFactor", &factors, BlendFactor::One),
        dst_factor: word(d, "dstFactor", &factors, BlendFactor::Zero),
        operation: word(d, "operation", &operations, BlendOperation::Add),
    }
}

fn target(d: &JsValue) -> Option<ColorTargetState> {
    Some(ColorTargetState {
        format: format(d)?,
        blend: part(d, "blend").map(|b| BlendState {
            color: blend(&b.field("color")),
            alpha: blend(&b.field("alpha")),
        }),
        write_mask: count(d, "writeMask").map_or(ColorWrites::ALL, |m| {
            ColorWrites::from_bits_truncate(m as _)
        }),
    })
}

fn corners(d: &JsValue) -> Option<Corners> {
    d.obj()?;
    let formats = [
        ("float32", VertexFormat::Float32),
        ("float32x2", VertexFormat::Float32x2),
        ("float32x3", VertexFormat::Float32x3),
        ("float32x4", VertexFormat::Float32x4),
        ("float16x2", VertexFormat::Float16x2),
        ("float16x4", VertexFormat::Float16x4),
        ("uint32", VertexFormat::Uint32),
        ("uint32x2", VertexFormat::Uint32x2),
        ("uint32x3", VertexFormat::Uint32x3),
        ("uint32x4", VertexFormat::Uint32x4),
        ("uint16x2", VertexFormat::Uint16x2),
        ("uint16x4", VertexFormat::Uint16x4),
        ("sint16x2", VertexFormat::Sint16x2),
        ("sint16x4", VertexFormat::Sint16x4),
        ("uint8x4", VertexFormat::Uint8x4),
        ("sint8x4", VertexFormat::Sint8x4),
        ("unorm8x4", VertexFormat::Unorm8x4),
        ("snorm8x4", VertexFormat::Snorm8x4),
        ("unorm16x2", VertexFormat::Unorm16x2),
        ("unorm16x4", VertexFormat::Unorm16x4),
        ("snorm16x2", VertexFormat::Snorm16x2),
        ("snorm16x4", VertexFormat::Snorm16x4),
    ];
    let steps = [
        ("vertex", VertexStepMode::Vertex),
        ("instance", VertexStepMode::Instance),
    ];
    let parts = all(d, "attributes");
    Some(Corners {
        stride: number(d, "arrayStride").unwrap_or(0.0) as u64,
        step: word(d, "stepMode", &steps, VertexStepMode::Vertex),
        parts: parts
            .iter()
            .map(|a| VertexAttribute {
                format: word(a, "format", &formats, VertexFormat::Float32),
                offset: number(a, "offset").unwrap_or(0.0) as u64,
                shader_location: count(a, "shaderLocation").unwrap_or(0),
            })
            .collect(),
    })
}

impl DrawPlan {
    fn of(d: &JsValue) -> DrawPlan {
        let vertex = d.field("vertex");
        let shape = d.field("primitive");
        let shapes = [
            ("point-list", PrimitiveTopology::PointList),
            ("line-list", PrimitiveTopology::LineList),
            ("line-strip", PrimitiveTopology::LineStrip),
            ("triangle-list", PrimitiveTopology::TriangleList),
            ("triangle-strip", PrimitiveTopology::TriangleStrip),
        ];
        let sides = [
            ("none", None),
            ("front", Some(Face::Front)),
            ("back", Some(Face::Back)),
        ];
        let fronts = [("ccw", FrontFace::Ccw), ("cw", FrontFace::Cw)];
        let samples = d.field("multisample");
        DrawPlan {
            layout: own(d, "layout"),
            corners: all(&vertex, "buffers").iter().map(corners).collect(),
            vertex: Stage::of(&vertex),
            fragment: part(d, "fragment").map(|f| {
                let targets = all(&f, "targets");
                (Stage::of(&f), targets.iter().map(target).collect())
            }),
            primitive: PrimitiveState {
                topology: word(&shape, "topology", &shapes, PrimitiveTopology::TriangleList),
                front_face: word(&shape, "frontFace", &fronts, FrontFace::Ccw),
                cull_mode: word(&shape, "cullMode", &sides, None),
                unclipped_depth: yes(&shape, "unclippedDepth"),
                ..Default::default()
            },
            depth: part(d, "depthStencil").map(|s| DepthStencilState {
                format: format(&s).expect("a depth picture has a format"),
                depth_write_enabled: s.field("depthWriteEnabled").as_bool(),
                depth_compare: text(&s, "depthCompare")
                    .map(|_| word(&s, "depthCompare", &COMPARES, CompareFunction::Always)),
                stencil: Default::default(),
                bias: DepthBiasState {
                    constant: number(&s, "depthBias").unwrap_or(0.0) as i32,
                    slope_scale: number(&s, "depthBiasSlopeScale").unwrap_or(0.0) as f32,
                    clamp: number(&s, "depthBiasClamp").unwrap_or(0.0) as f32,
                },
            }),
            samples: MultisampleState {
                count: count(&samples, "count").unwrap_or(1),
                alpha_to_coverage_enabled: yes(&samples, "alphaToCoverageEnabled"),
                ..Default::default()
            },
        }
    }

    fn make(&self, device: &Device) -> RenderPipeline {
        let buffers = self.corners.iter().map(|c| {
            c.as_ref().map(|c| VertexBufferLayout {
                array_stride: c.stride,
                step_mode: c.step,
                attributes: &c.parts,
            })
        });
        let buffers: Vec<_> = buffers.collect();
        let vertex = self.vertex.module(device);
        let fragment = self.fragment.as_ref();
        let fragment = fragment.map(|(s, to)| (s, s.module(device), to));
        device.create_render_pipeline(&RenderPipelineDescriptor {
            label: None,
            layout: self.layout.as_ref(),
            vertex: VertexState {
                module: &vertex,
                entry_point: self.vertex.entry.as_deref(),
                compilation_options: Default::default(),
                buffers: &buffers,
            },
            primitive: self.primitive,
            depth_stencil: self.depth.clone(),
            multisample: self.samples,
            fragment: fragment.as_ref().map(|(stage, module, to)| FragmentState {
                module,
                entry_point: stage.entry.as_deref(),
                compilation_options: Default::default(),
                targets: to,
            }),
            multiview_mask: None,
            cache: None,
        })
    }
}

struct WorkPlan {
    layout: Option<PipelineLayout>,
    stage: Stage,
}
impl WorkPlan {
    fn of(d: &JsValue) -> WorkPlan {
        WorkPlan {
            layout: own(d, "layout"),
            stage: Stage::of(&d.field("compute")),
        }
    }
    fn make(&self, device: &Device) -> ComputePipeline {
        device.create_compute_pipeline(&ComputePipelineDescriptor {
            label: None,
            layout: self.layout.as_ref(),
            module: &self.stage.module(device),
            entry_point: self.stage.entry.as_deref(),
            compilation_options: Default::default(),
            cache: None,
        })
    }
}

// Buffers and textures.

#[derive(Clone)]
struct Memory {
    buffer: Buffer,
    of: Opened,
}

impl GpuBuffer {
    fn buffer(&self) -> &Buffer {
        &it::<Memory>(self).buffer
    }
    pub fn size(&self) -> f64 {
        self.buffer().size() as f64
    }
    pub fn destroy(&self) {
        let m = it::<Memory>(self);
        m.of.flush();
        m.buffer.destroy();
    }
    /// Only for reading: `mode` is 1.
    pub fn map_async(&self, _mode: u32) -> Promise {
        let (promise, teller) = it::<Memory>(self).of.promise();
        self.buffer().map_async(MapMode::Read, .., move |said| {
            teller.tell(move || match said {
                Ok(()) => Ok(JsValue::UNDEFINED),
                Err(e) => Err(wrong(&e)),
            });
        });
        promise
    }
    /// A copy of all of it.
    pub fn get_mapped_range(&self) -> Done<ArrayBuffer> {
        let bytes = self.buffer().get_mapped_range(..).map_err(|e| wrong(&e))?;
        Ok(buffer_of(bytes.to_vec()).into())
    }
    pub fn unmap(&self) {
        self.buffer().unmap();
    }
}

impl GpuTexture {
    fn texture(&self) -> &Texture {
        it(self)
    }
    pub fn width(&self) -> u32 {
        self.texture().width()
    }
    pub fn height(&self) -> u32 {
        self.texture().height()
    }
    pub fn depth_or_array_layers(&self) -> u32 {
        self.texture().depth_or_array_layers()
    }
    pub fn destroy(&self) {
        self.texture().destroy();
    }
    pub fn create_view(&self) -> Done<GpuTextureView> {
        let view = self.texture().create_view(&Default::default());
        Ok(JsValue::host(view).into())
    }
    pub fn create_view_with_descriptor(&self, d: &Object) -> Done<GpuTextureView> {
        let aspects = [
            ("all", TextureAspect::All),
            ("depth-only", TextureAspect::DepthOnly),
            ("stencil-only", TextureAspect::StencilOnly),
        ];
        let view = self.texture().create_view(&TextureViewDescriptor {
            format: format(d),
            dimension: text(d, "dimension").map(|_| dimension(d, "dimension")),
            aspect: word(d, "aspect", &aspects, TextureAspect::All),
            base_mip_level: count(d, "baseMipLevel").unwrap_or(0),
            mip_level_count: count(d, "mipLevelCount"),
            base_array_layer: count(d, "baseArrayLayer").unwrap_or(0),
            array_layer_count: count(d, "arrayLayerCount"),
            ..Default::default()
        });
        Ok(JsValue::host(view).into())
    }
}

fn place<R>(d: &JsValue, f: impl FnOnce(TexelCopyTextureInfo<'_>) -> R) -> R {
    let texture: Texture = need(d, "texture");
    let [x, y, z] = three(&d.field("origin"), ["x", "y", "z"], [0; 3]);
    f(TexelCopyTextureInfo {
        texture: &texture,
        mip_level: count(d, "mipLevel").unwrap_or(0),
        origin: Origin3d { x, y, z },
        aspect: TextureAspect::All,
    })
}
fn rows(d: &JsValue) -> TexelCopyBufferLayout {
    TexelCopyBufferLayout {
        offset: number(d, "offset").unwrap_or(0.0) as u64,
        bytes_per_row: count(d, "bytesPerRow"),
        rows_per_image: count(d, "rowsPerImage"),
    }
}

// The queue.

impl GpuQueue {
    fn of(&self) -> &Opened {
        it(self)
    }
    pub fn submit(&self, buffers: &[GpuCommandBuffer]) {
        let all = buffers.iter().filter_map(|b| it::<Finished>(b).take());
        self.of().submit(all);
    }
    pub fn on_submitted_work_done(&self) -> Promise {
        self.of().flush();
        let (promise, teller) = self.of().promise();
        self.of()
            .queue
            .on_submitted_work_done(move || teller.tell(|| Ok(JsValue::UNDEFINED)));
        promise
    }
    pub fn write_buffer_with_f64_and_u8_slice(
        &self,
        to: &GpuBuffer,
        at: f64,
        bytes: &[u8],
    ) -> Done {
        self.of().write_buffer(to.buffer(), at as u64, bytes);
        Ok(())
    }
    pub fn write_texture_with_u8_slice_and_gpu_extent_3d_dict(
        &self,
        to: &GpuTexelCopyTextureInfo,
        bytes: &[u8],
        layout: &GpuTexelCopyBufferLayout,
        size: &GpuExtent3dDict,
    ) -> Done {
        let (layout, size) = (rows(layout), extent(size));
        place(to, |to| self.of().write_texture(to, bytes, layout, size));
        Ok(())
    }
}

/// The same queue, as `gpu::js` calls it.
pub mod queue {
    use super::*;

    sort!(
        /// See `gpu::js`: takes a list that is used again and again.
        FrameQueue: Object, |v| v.as_host::<Opened>().is_some()
    );
    sort!(Answer: Object, |v| v.dyn_ref::<Promise>().is_some());

    /// Where bytes for the card are.
    pub enum Lies<'a> {
        Here(&'a Uint8Array),
        /// Another thread has laid them ready.
        Ready(&'a Load),
    }
    impl<'a> From<&'a Uint8Array> for Lies<'a> {
        fn from(v: &'a Uint8Array) -> Self {
            Lies::Here(v)
        }
    }
    impl<'a> From<&'a Load> for Lies<'a> {
        fn from(l: &'a Load) -> Self {
            Lies::Ready(l)
        }
    }

    impl Answer {
        pub fn tell(&self, good: &Function, bad: &Function) -> JsValue {
            let (good, bad) = (good.clone(), bad.clone());
            self.unchecked_ref::<Promise>().when(move |said| {
                let _ = match &said {
                    Ok(v) => good.call1(&JsValue::UNDEFINED, v),
                    Err(e) => bad.call1(&JsValue::UNDEFINED, e),
                };
            });
            JsValue::UNDEFINED
        }
    }

    impl FrameQueue {
        fn it(&self) -> &GpuQueue {
            self.unchecked_ref()
        }
        pub fn submit_array(&self, buffers: &Array) {
            let all = buffers.to_vec();
            let all = all.iter().filter_map(|b| it::<Finished>(b).take());
            self.it().of().submit(all);
        }
        pub fn work_done(&self) -> Answer {
            self.it().on_submitted_work_done().unchecked_into()
        }
        pub fn write_part<'a>(
            &self,
            to: &GpuBuffer,
            at: f64,
            from: impl Into<Lies<'a>>,
            first: u32,
            size: u32,
        ) {
            let (of, at) = (self.it().of(), at as u64);
            let part = first as usize..(first + size) as usize;
            match from.into() {
                Lies::Here(v) => within(v.view(), part, |b| of.write_buffer(to.buffer(), at, b)),
                Lies::Ready(l) => of.copy_load(to.buffer(), at, l, part),
            }
        }
        pub fn write_texture<'a>(
            &self,
            to: &Object,
            from: impl Into<Lies<'a>>,
            layout: &Object,
            size: &Object,
        ) -> Done {
            let (of, layout, size) = (self.it().of(), rows(layout), extent(size));
            match from.into() {
                Lies::Here(v) => within(v.view(), 0..v.length() as usize, |bytes| {
                    place(to, |to| of.write_texture(to, bytes, layout, size));
                }),
                Lies::Ready(l) => place(to, |to| of.load_texture(to, l, layout, size)),
            }
            Ok(())
        }
        pub fn copy_picture(&self, from: &Object, to: &Object, size: &Array) -> Done {
            let from = from.field("source");
            let p = from.as_host::<Picture>().ok_or("no picture to copy")?;
            let layout = TexelCopyBufferLayout {
                offset: 0,
                bytes_per_row: Some(p.width * 4),
                rows_per_image: None,
            };
            let (of, size) = (self.it().of(), extent(size));
            place(to, |to| of.load_texture(to, &p.pixels, layout, size));
            Ok(())
        }
    }
    fn within(v: &View, part: Range<usize>, f: impl FnOnce(&[u8])) {
        v.with(part, f);
    }
}

// Commands.

fn with<T, R>(of: &RefCell<Option<T>>, f: impl FnOnce(&mut T) -> R) -> R {
    f(of.borrow_mut().as_mut().expect("it has ended"))
}

fn attachment(d: &JsValue) -> Option<(TextureView, Option<TextureView>, Operations<Color>)> {
    let c = d.field("clearValue");
    let c = match c.dyn_ref::<Array>() {
        Some(l) => [0, 1, 2, 3].map(|i| l.get(i).as_f64().unwrap_or(0.0)),
        None => ["r", "g", "b", "a"].map(|n| number(&c, n).unwrap_or(0.0)),
    };
    let [r, g, b, a] = c;
    let load = match text(d, "loadOp").as_deref() {
        Some("load") => LoadOp::Load,
        _ => LoadOp::Clear(Color { r, g, b, a }),
    };
    let ops = Operations {
        load,
        store: store(d, "storeOp"),
    };
    Some((own(d, "view")?, own(d, "resolveTarget"), ops))
}
fn store(d: &JsValue, name: &str) -> StoreOp {
    word(
        d,
        name,
        &[("store", StoreOp::Store), ("discard", StoreOp::Discard)],
        StoreOp::Store,
    )
}
/// The clock's readings that a pass writes: where, and at its start and its end.
fn times(d: &JsValue) -> Option<(QuerySet, Option<u32>, Option<u32>)> {
    let t = part(d, "timestampWrites")?;
    let at = |name| count(&t, name);
    Some((
        need(&t, "querySet"),
        at("beginningOfPassWriteIndex"),
        at("endOfPassWriteIndex"),
    ))
}

impl GpuCommandEncoder {
    fn it(&self) -> &Encoder {
        it(self)
    }
    pub fn finish(&self) -> GpuCommandBuffer {
        let done = self.it().take().map(CommandEncoder::finish);
        JsValue::host(RefCell::new(done)).into()
    }
    pub fn clear_buffer(&self, b: &GpuBuffer) {
        with(self.it(), |e| e.clear_buffer(b.buffer(), 0, None));
    }
    pub fn clear_buffer_with_u32_and_u32(&self, b: &GpuBuffer, at: u32, size: u32) {
        let (at, size) = (u64::from(at), u64::from(size));
        with(self.it(), |e| e.clear_buffer(b.buffer(), at, Some(size)));
    }
    pub fn copy_buffer_to_buffer_with_u32_and_u32_and_u32(
        &self,
        from: &GpuBuffer,
        at: u32,
        to: &GpuBuffer,
        to_at: u32,
        size: u32,
    ) -> Done {
        with(self.it(), |e| {
            let (from, to) = (from.buffer(), to.buffer());
            e.copy_buffer_to_buffer(from, at as u64, to, to_at as u64, size as u64);
        });
        Ok(())
    }
    pub fn copy_buffer_to_buffer_with_f64_and_u32_and_u32(
        &self,
        from: &GpuBuffer,
        at: f64,
        to: &GpuBuffer,
        to_at: u32,
        size: u32,
    ) -> Done {
        with(self.it(), |e| {
            let (from, to) = (from.buffer(), to.buffer());
            e.copy_buffer_to_buffer(from, at as u64, to, to_at as u64, size as u64);
        });
        Ok(())
    }
    pub fn copy_buffer_to_texture_with_gpu_extent_3d_dict(
        &self,
        from: &Object,
        to: &Object,
        size: &Object,
    ) -> Done {
        let buffer = need::<Memory>(from, "buffer").buffer;
        let source = TexelCopyBufferInfo {
            buffer: &buffer,
            layout: rows(from),
        };
        place(to, |to| {
            with(self.it(), |e| {
                e.copy_buffer_to_texture(source, to, extent(size));
            });
        });
        Ok(())
    }
    pub fn copy_texture_to_texture_with_gpu_extent_3d_dict(
        &self,
        from: &Object,
        to: &Object,
        size: &Object,
    ) -> Done {
        place(from, |from| {
            place(to, |to| {
                with(self.it(), |e| {
                    e.copy_texture_to_texture(from, to, extent(size));
                });
            });
        });
        Ok(())
    }
    pub fn resolve_query_set_with_u32(
        &self,
        set: &GpuQuerySet,
        first: u32,
        count: u32,
        to: &GpuBuffer,
        at: u32,
    ) {
        with(self.it(), |e| {
            e.resolve_query_set(it(set), first..first + count, to.buffer(), at as u64);
        });
    }

    pub fn begin_render_pass(&self, d: &Object) -> Done<GpuRenderPassEncoder> {
        let colors: Vec<_> = all(d, "colorAttachments").iter().map(attachment).collect();
        let colors: Vec<_> = colors
            .iter()
            .map(|c| {
                c.as_ref()
                    .map(|(view, resolve, ops)| RenderPassColorAttachment {
                        view,
                        depth_slice: None,
                        resolve_target: resolve.as_ref(),
                        ops: *ops,
                    })
            })
            .collect();
        let depth = part(d, "depthStencilAttachment");
        let depth_view: Option<TextureView> = depth.as_ref().map(|d| need(d, "view"));
        let depth = depth.as_ref().zip(depth_view.as_ref()).map(|(d, view)| {
            let load = match text(d, "depthLoadOp").as_deref() {
                Some("load") => LoadOp::Load,
                _ => LoadOp::Clear(number(d, "depthClearValue").unwrap_or(0.0) as f32),
            };
            let ops = Operations {
                load,
                store: store(d, "depthStoreOp"),
            };
            RenderPassDepthStencilAttachment {
                view,
                depth_ops: (!yes(d, "depthReadOnly")).then_some(ops),
                stencil_ops: None,
            }
        });
        let times = times(d);
        let pass = with(self.it(), |e| {
            let pass = e.begin_render_pass(&RenderPassDescriptor {
                label: None,
                color_attachments: &colors,
                depth_stencil_attachment: depth,
                timestamp_writes: times.as_ref().map(|t| RenderPassTimestampWrites {
                    query_set: &t.0,
                    beginning_of_pass_write_index: t.1,
                    end_of_pass_write_index: t.2,
                }),
                occlusion_query_set: None,
                multiview_mask: None,
            });
            let mut pass = pass.forget_lifetime();
            // What a pass begins with in WebGPU. wgpu wants to be told.
            pass.set_blend_constant(Color::TRANSPARENT);
            pass
        });
        Ok(JsValue::host(RefCell::new(Some(pass))).into())
    }

    pub fn begin_compute_pass(&self) -> GpuComputePassEncoder {
        self.begin_compute_pass_with_descriptor(&Object::new())
    }
    pub fn begin_compute_pass_with_descriptor(&self, d: &Object) -> GpuComputePassEncoder {
        let times = times(d);
        let pass = with(self.it(), |e| {
            let pass = e.begin_compute_pass(&ComputePassDescriptor {
                label: None,
                timestamp_writes: times.as_ref().map(|t| ComputePassTimestampWrites {
                    query_set: &t.0,
                    beginning_of_pass_write_index: t.1,
                    end_of_pass_write_index: t.2,
                }),
            });
            pass.forget_lifetime()
        });
        JsValue::host(RefCell::new(Some(pass))).into()
    }
}

#[derive(Clone, Copy, Debug)]
pub enum GpuIndexFormat {
    Uint16,
    Uint32,
}
#[derive(Clone, Copy, Debug)]
pub struct GpuColorDict(Color);
impl GpuColorDict {
    pub fn new(a: f64, b: f64, g: f64, r: f64) -> GpuColorDict {
        GpuColorDict(Color { r, g, b, a })
    }
}

impl GpuRenderPassEncoder {
    fn with(&self, f: impl FnOnce(&mut RenderPass<'static>)) {
        with(it::<Drawing>(self), f);
    }
    pub fn end(&self) {
        it::<Drawing>(self).take();
    }
    pub fn set_pipeline(&self, p: &GpuRenderPipeline) {
        self.with(|e| e.set_pipeline(it(p)));
    }
    pub fn set_bind_group(&self, i: u32, g: Option<&GpuBindGroup>) {
        self.with(|e| e.set_bind_group(i, g.map(it::<BindGroup>), &[]));
    }
    pub fn set_index_buffer(&self, b: &GpuBuffer, f: GpuIndexFormat) {
        let f = match f {
            GpuIndexFormat::Uint16 => IndexFormat::Uint16,
            GpuIndexFormat::Uint32 => IndexFormat::Uint32,
        };
        self.with(|e| e.set_index_buffer(b.buffer().slice(..), f));
    }
    pub fn set_vertex_buffer(&self, slot: u32, b: Option<&GpuBuffer>) {
        if let Some(b) = b {
            self.with(|e| e.set_vertex_buffer(slot, b.buffer().slice(..)));
        }
    }
    pub fn set_viewport(&self, x: f32, y: f32, w: f32, h: f32, near: f32, far: f32) {
        self.with(|e| e.set_viewport(x, y, w, h, near, far));
    }
    pub fn set_scissor_rect(&self, x: u32, y: u32, w: u32, h: u32) {
        self.with(|e| e.set_scissor_rect(x, y, w, h));
    }
    pub fn set_blend_constant_with_gpu_color_dict(&self, c: &GpuColorDict) -> Done {
        self.with(|e| e.set_blend_constant(c.0));
        Ok(())
    }
    pub fn draw(&self, points: u32) {
        self.with(|e| e.draw(0..points, 0..1));
    }
    pub fn draw_with_instance_count(&self, points: u32, copies: u32) {
        self.with(|e| e.draw(0..points, 0..copies));
    }
    pub fn draw_with_instance_count_and_first_vertex_and_first_instance(
        &self,
        points: u32,
        copies: u32,
        first: u32,
        first_copy: u32,
    ) {
        self.with(|e| e.draw(first..first + points, first_copy..first_copy + copies));
    }
    pub fn draw_indexed_with_instance_count_and_first_index(
        &self,
        points: u32,
        copies: u32,
        first: u32,
    ) {
        self.with(|e| e.draw_indexed(first..first + points, 0, 0..copies));
    }
    pub fn draw_indexed_with_instance_count_and_first_index_and_base_vertex_and_first_instance(
        &self,
        points: u32,
        copies: u32,
        first: u32,
        base: i32,
        first_copy: u32,
    ) {
        let copies = first_copy..first_copy + copies;
        self.with(|e| e.draw_indexed(first..first + points, base, copies));
    }
    pub fn draw_indirect_with_u32(&self, b: &GpuBuffer, at: u32) {
        self.with(|e| e.draw_indirect(b.buffer(), at as u64));
    }
    pub fn draw_indexed_indirect_with_u32(&self, b: &GpuBuffer, at: u32) {
        self.with(|e| e.draw_indexed_indirect(b.buffer(), at as u64));
    }
}

impl GpuComputePassEncoder {
    fn with(&self, f: impl FnOnce(&mut ComputePass<'static>)) {
        with(it::<Working>(self), f);
    }
    pub fn end(&self) {
        it::<Working>(self).take();
    }
    pub fn set_pipeline(&self, p: &GpuComputePipeline) {
        self.with(|e| e.set_pipeline(it(p)));
    }
    pub fn set_bind_group(&self, i: u32, g: Option<&GpuBindGroup>) {
        self.with(|e| e.set_bind_group(i, g.map(it::<BindGroup>), &[]));
    }
    pub fn dispatch_workgroups(&self, x: u32) {
        self.with(|e| e.dispatch_workgroups(x, 1, 1));
    }
    pub fn dispatch_workgroups_with_workgroup_count_y(&self, x: u32, y: u32) {
        self.with(|e| e.dispatch_workgroups(x, y, 1));
    }
    pub fn dispatch_workgroups_indirect_with_u32(&self, b: &GpuBuffer, at: u32) {
        self.with(|e| e.dispatch_workgroups_indirect(b.buffer(), at as u64));
    }
}

// The canvas.

/// Where pictures go: a window's surface, or a texture that nobody sees.
pub struct Canvas {
    surface: Option<Surface<'static>>,
    size: Mutex<[u32; 2]>,
    /// Between two pictures, in nanoseconds.
    period: AtomicU64,
    /// Black goes over every picture.
    dark: Mutex<Dark>,
    state: Mutex<Showing>,
    /// How often the screen has said that it shows the next picture, and when it did last.
    beat: Mutex<(u64, Option<Instant>)>,
    /// The thread that draws here.
    drawer: Mutex<Option<Arc<Inbox>>>,
    /// What lies over every picture, the later one over the earlier, and whether that is new.
    over: Mutex<[Over; LAYERS]>,
}

/// A black sheet that comes and goes, as fast as in the page.
#[derive(Clone, Copy, Debug, Default)]
struct Dark {
    is_on: bool,
    /// How dark it was when that changed, and when it did.
    from: f32,
    since: Option<Instant>,
}
impl Dark {
    /// Seconds from nothing to black, and back.
    const COMES: f32 = 0.12;
    const GOES: f32 = 0.35;
    fn level(&self, now: Instant) -> f32 {
        let gone = self.since.map_or(0.0, |s| (now - s).as_secs_f32());
        if self.is_on {
            (self.from + gone / Self::COMES).min(1.0)
        } else {
            (self.from - gone / Self::GOES).max(0.0)
        }
    }
    fn turn(&mut self, is_on: bool, now: Instant) {
        if is_on != self.is_on {
            *self = Dark {
                is_on,
                from: self.level(now),
                since: Some(now),
            };
        }
    }
}

/// So many drawings can lie over the picture, each from a maker of its own.
pub const LAYERS: usize = 2;
#[derive(Default)]
struct Over {
    new: Option<brush::Drawing>,
    brush: Own,
    /// All of it as it is now, for the next card: whoever draws says only once what is in an image.
    kept: brush::Drawing,
}
/// A brush, for the device and format it was made with.
type Own = Option<(Device, TextureFormat, Brush)>;
/// The brush for these. True: it is a new one, which knows no image yet.
fn brush_for<'a>(own: &'a mut Own, by: &(Device, Queue, TextureFormat)) -> (&'a mut Brush, bool) {
    let (device, _, format) = by;
    let fits = |b: &(Device, TextureFormat, Brush)| b.0 == *device && b.1 == *format;
    let is_new = !own.as_ref().is_some_and(fits);
    if is_new {
        *own = None;
    }
    let made = || (device.clone(), *format, Brush::new(device, *format));
    (&mut own.get_or_insert_with(made).2, is_new)
}

#[derive(Default)]
struct Showing {
    /// The device, its queue and the format, once somebody draws.
    by: Option<(Device, Queue, TextureFormat)>,
    /// How large the surface was last set up. None: it has to be anew.
    set_up: Option<[u32; 2]>,
    current: Option<Current>,
    /// Paints half dark pictures.
    shade: Own,
    /// Somebody has drawn into the current one.
    is_drawn: bool,
    shots: Vec<Sender<Shot>>,
}
enum Current {
    Screen(SurfaceTexture),
    Hidden(Texture),
}
impl Current {
    fn texture(&self) -> &Texture {
        match self {
            Current::Screen(s) => &s.texture,
            Current::Hidden(t) => t,
        }
    }
}

/// A picture read back from the card: red, green, blue and 255 for each pixel.
#[derive(Clone)]
pub struct Shot {
    pub width: u32,
    pub height: u32,
    pub pixels: Vec<u8>,
}

impl Canvas {
    pub fn new(surface: Option<Surface<'static>>, size: [u32; 2], period: Duration) -> Arc<Canvas> {
        Arc::new(Canvas {
            surface,
            size: Mutex::new(size),
            period: AtomicU64::new(period.as_nanos() as u64),
            dark: Mutex::default(),
            state: Mutex::default(),
            beat: Mutex::default(),
            drawer: Mutex::default(),
            over: Default::default(),
        })
    }
    /// As a value that a worker can be given.
    pub fn to_js(self: &Arc<Self>) -> JsValue {
        JsValue::host(self.clone())
    }
    pub fn set_period(&self, p: Duration) {
        self.period.store(p.as_nanos() as u64, Ordering::Relaxed);
    }
    /// The screen shows a new picture from this moment on, so the one after it can be drawn. While it goes
    /// on saying that, pictures come in its time and not every `period`.
    pub fn beat(&self, at: Instant) {
        {
            let mut beat = self.beat.lock().unwrap();
            *beat = (beat.0 + 1, Some(at));
        }
        // It rings with no lock held: the drawing thread looks at the beat while it holds the one that `nudge`
        // waits for, and both would wait forever.
        let drawer = self.drawer.lock().unwrap().clone();
        if let Some(d) = drawer {
            d.nudge();
        }
    }
    /// For tests: as if the thread that draws hung. It does nothing more, and whoever has a word for it waits
    /// forever.
    pub fn hang(&self) {
        let drawer = self.drawer.lock().unwrap().clone();
        if let Some(d) = drawer {
            std::thread::spawn(move || d.hang());
        }
    }
    pub(crate) fn last_beat(&self) -> Option<(u64, Instant)> {
        let (n, at) = *self.beat.lock().unwrap();
        Some((n, at?))
    }
    pub(crate) fn drawn_by(&self, inbox: Arc<Inbox>) {
        *self.drawer.lock().unwrap() = Some(inbox);
    }
    /// From the next picture on this lies over it. An empty drawing takes away what was there.
    pub fn lay(&self, layer: usize, d: brush::Drawing) {
        let new = &mut self.over.lock().unwrap()[layer].new;
        match new {
            Some(waits) => waits.follow(d),
            None => *new = Some(d),
        }
    }
    fn paint_over(&self, by: &(Device, Queue, TextureFormat), t: &Texture) {
        let (device, queue, _) = by;
        for over in self.over.lock().unwrap().iter_mut() {
            let new = over.new.take();
            if let Some(new) = &new {
                over.kept.keep(new);
            } else if over.kept.parts.is_empty() {
                continue;
            }
            let (brush, is_new) = brush_for(&mut over.brush, by);
            if is_new {
                brush.set(device, queue, over.kept.clone());
            } else if let Some(new) = new {
                brush.set(device, queue, new);
            }
            if !brush.is_empty() {
                brush.paint(device, queue, t, None);
            }
        }
    }
    /// It gets black within a few pictures, or one sees again what is drawn.
    pub fn set_dark(&self, on: bool) {
        self.dark.lock().unwrap().turn(on, Instant::now());
    }
    pub(crate) fn period(&self) -> Duration {
        Duration::from_nanos(self.period.load(Ordering::Relaxed))
    }
    /// The next picture that is drawn, also for who asks from another thread. Only without a window.
    pub fn shoot(&self) -> Receiver<Shot> {
        let (to, shot) = channel();
        self.state.lock().unwrap().shots.push(to);
        shot
    }

    /// What lies over the picture, on black and drawn by a device of its own: for when the engine has stopped, and no
    /// next picture comes. As [`crate::Glass`] shows it in a window.
    pub fn shoot_what_lies_over(&self) -> Result<Shot, String> {
        let found = instance().request_adapter(&Default::default());
        let adapter = pollster::block_on(found).map_err(|e| e.to_string())?;
        let made = pollster::block_on(adapter.request_device(&Default::default()));
        let (device, queue) = made.map_err(|e| e.to_string())?;
        let [width, height] = *self.size.lock().unwrap();
        let format = TextureFormat::Bgra8Unorm;
        let t = device.create_texture(&TextureDescriptor {
            label: Some("what lies over the picture"),
            size: Extent3d {
                width,
                height,
                depth_or_array_layers: 1,
            },
            mip_level_count: 1,
            sample_count: 1,
            dimension: TextureDimension::D2,
            format,
            usage: TextureUsages::RENDER_ATTACHMENT | TextureUsages::COPY_SRC,
            view_formats: &[],
            texture_binding_view_dimension: None,
        });
        blacken(&device, &queue, &t);
        for over in self.over.lock().unwrap().iter() {
            let mut all = over.kept.clone();
            if let Some(new) = &over.new {
                all.keep(new);
            }
            let mut brush = Brush::new(&device, format);
            brush.set(&device, &queue, all);
            if !brush.is_empty() {
                brush.paint(&device, &queue, &t, None);
            }
        }
        Ok(read(&device, &queue, &t))
    }

    /// Gets the texture for the next picture. False if nobody could see it now.
    pub(crate) fn begin(&self) -> bool {
        let size = *self.size.lock().unwrap();
        let state = &mut *self.state.lock().unwrap();
        let Some((device, _, format)) = &state.by else {
            return true;
        };
        if state.current.is_some() {
            return true;
        }
        let usage = TextureUsages::RENDER_ATTACHMENT;
        let Some(surface) = &self.surface else {
            state.current = Some(Current::Hidden(device.create_texture(&TextureDescriptor {
                label: Some("picture"),
                size: Extent3d {
                    width: size[0],
                    height: size[1],
                    depth_or_array_layers: 1,
                },
                mip_level_count: 1,
                sample_count: 1,
                dimension: TextureDimension::D2,
                format: *format,
                usage: usage | TextureUsages::COPY_SRC,
                view_formats: &[],
                texture_binding_view_dimension: None,
            })));
            return true;
        };
        if state.set_up != Some(size) {
            surface.configure(
                device,
                &SurfaceConfiguration {
                    usage,
                    format: *format,
                    color_space: Default::default(),
                    width: size[0],
                    height: size[1],
                    present_mode: PresentMode::Fifo,
                    desired_maximum_frame_latency: 2,
                    alpha_mode: CompositeAlphaMode::Opaque,
                    view_formats: Vec::new(),
                },
            );
            state.set_up = Some(size);
        }
        match surface.get_current_texture() {
            CurrentSurfaceTexture::Success(t) => state.current = Some(Current::Screen(t)),
            CurrentSurfaceTexture::Suboptimal(t) => {
                state.current = Some(Current::Screen(t));
                state.set_up = None;
            }
            CurrentSurfaceTexture::Timeout | CurrentSurfaceTexture::Occluded => return false,
            _ => {
                state.set_up = None;
                return false;
            }
        }
        true
    }

    /// Shows what was drawn, if anything was.
    pub(crate) fn present(&self) {
        let state = &mut *self.state.lock().unwrap();
        let Some(by) = &state.by else {
            return;
        };
        let (device, queue, _) = by;
        if !std::mem::take(&mut state.is_drawn) {
            return; // the texture waits for the next frame
        }
        let level = self.dark.lock().unwrap().level(Instant::now());
        if let Some(c) = &state.current {
            // The brush is made with the first picture. Later it would make one late.
            shade(&mut state.shade, by, c.texture(), level);
        }
        if let Some(c) = &state.current {
            self.paint_over(by, c.texture());
        }
        match state.current.take() {
            Some(Current::Screen(t)) => queue.present(t),
            Some(Current::Hidden(t)) if !state.shots.is_empty() => {
                let shot = read(device, queue, &t);
                for to in state.shots.drain(..) {
                    let _ = to.send(shot.clone());
                }
            }
            _ => {}
        }
    }
}

/// Darkens a picture, from 0 for not at all to 1 for black.
fn shade(own: &mut Own, by: &(Device, Queue, TextureFormat), t: &Texture, level: f32) {
    let (device, queue, _) = by;
    let (brush, is_new) = brush_for(own, by);
    if is_new {
        let white = brush::Image {
            id: 0,
            at: None,
            size: [1, 1],
            pixels: vec![255; 4],
        };
        let images = vec![white];
        brush.set(
            device,
            queue,
            brush::Drawing {
                images,
                ..Default::default()
            },
        );
    }
    if level >= 1.0 {
        return blacken(device, queue, t);
    }
    let colour = [0, 0, 0, (level * 255.0).round() as u8];
    if colour[3] == 0 {
        return;
    }
    let corner = |at| brush::Corner {
        at,
        uv: [0.5; 2],
        colour,
    };
    let whole = brush::Part {
        clip: [0, 0, u32::MAX, u32::MAX],
        image: 0,
        corners: vec![corner([0.0, 0.0]), corner([2.0, 0.0]), corner([0.0, 2.0])],
        indices: vec![0, 1, 2],
    };
    let sheet = brush::Drawing {
        points: [1.0; 2],
        parts: vec![whole],
        ..Default::default()
    };
    brush.set(device, queue, sheet);
    brush.paint(device, queue, t, None);
}

fn blacken(device: &Device, queue: &Queue, t: &Texture) {
    let view = t.create_view(&Default::default());
    let black = RenderPassColorAttachment {
        view: &view,
        depth_slice: None,
        resolve_target: None,
        ops: Operations {
            load: LoadOp::Clear(Color::BLACK),
            store: StoreOp::Store,
        },
    };
    let mut encoder = device.create_command_encoder(&Default::default());
    drop(encoder.begin_render_pass(&RenderPassDescriptor {
        color_attachments: &[Some(black)],
        ..Default::default()
    }));
    queue.submit([encoder.finish()]);
}

/// Waits for the card, and reads a picture of 4 bytes a pixel.
fn read(device: &Device, queue: &Queue, t: &Texture) -> Shot {
    let (width, height) = (t.width(), t.height());
    let row = (width * 4).next_multiple_of(COPY_BYTES_PER_ROW_ALIGNMENT);
    let buffer = device.create_buffer(&BufferDescriptor {
        label: Some("shot"),
        size: row as u64 * height as u64,
        usage: BufferUsages::MAP_READ | BufferUsages::COPY_DST,
        mapped_at_creation: false,
    });
    let mut encoder = device.create_command_encoder(&Default::default());
    let layout = TexelCopyBufferLayout {
        offset: 0,
        bytes_per_row: Some(row),
        rows_per_image: None,
    };
    let to = TexelCopyBufferInfo {
        buffer: &buffer,
        layout,
    };
    encoder.copy_texture_to_buffer(t.as_image_copy(), to, t.size());
    queue.submit([encoder.finish()]);
    buffer.map_async(MapMode::Read, .., |_| {});
    let _ = device.poll(PollType::Wait {
        submission_index: None,
        timeout: None,
    });
    let mut pixels = Vec::with_capacity((width * height * 4) as usize);
    if let Ok(bytes) = buffer.get_mapped_range(..) {
        for line in bytes.chunks_exact(row as usize) {
            for p in line[..width as usize * 4].as_chunks::<4>().0 {
                pixels.extend([p[2], p[1], p[0], 255]);
            }
        }
    }
    Shot {
        width,
        height,
        pixels,
    }
}

impl OffscreenCanvas {
    /// One that no window shows. It only takes writing: see [`crate::paper`].
    pub fn new(width: u32, height: u32) -> Done<OffscreenCanvas> {
        Ok(JsValue::host(Paper::new(width, height)).into())
    }
    pub fn get_context_with_context_options(&self, _: &str, _: &JsValue) -> Done<Option<Object>> {
        Ok(Some(JsValue::from(self).into()))
    }
    fn it(&self) -> &Arc<Canvas> {
        it(self)
    }
    pub fn set_width(&self, w: u32) {
        self.it().size.lock().unwrap()[0] = w;
    }
    pub fn set_height(&self, h: u32) {
        self.it().size.lock().unwrap()[1] = h;
    }
    pub fn get_context(&self, _: &str) -> Done<Option<Object>> {
        crate::thread::draws_on(self.it().clone());
        Ok(Some(JsValue::from(self).into()))
    }
}
impl GpuCanvasContext {
    pub fn configure(&self, d: &Object) -> Done {
        let by: Opened = need(d, "device");
        let mut state = self.it().state.lock().unwrap();
        // What belongs to another device goes first.
        (state.current, state.set_up) = (None, None);
        state.by = Some((
            by.device,
            by.queue,
            format(d).ok_or("a canvas needs a format")?,
        ));
        Ok(())
    }
    fn it(&self) -> &Arc<Canvas> {
        it(self)
    }
    pub fn unconfigure(&self) {
        let mut state = self.it().state.lock().unwrap();
        (state.current, state.set_up, state.by) = (None, None, None);
    }
    pub fn get_current_texture(&self) -> Done<GpuTexture> {
        self.it().begin();
        let mut state = self.it().state.lock().unwrap();
        let current = state.current.as_ref();
        let t = current.ok_or("there is nothing to draw on")?.texture();
        let t = JsValue::host(t.clone());
        state.is_drawn = true;
        Ok(t.into())
    }
}

/// A picture from a file: red, green, blue and alpha as they stand there.
struct Picture {
    width: u32,
    pixels: Load,
}
sort!(ImageBitmap: Object, |v| v.as_host::<Picture>().is_some());
impl ImageBitmap {
    pub fn close(&self) {}
}

/// `createImageBitmap` of a WebP, without any change to its colours. That takes longer than a picture on the
/// screen may, so another thread does it, and lays it ready for the card.
pub(crate) fn picture(webp: &Blob) -> Promise {
    let file = webp.bytes().to_vec();
    aside::promise(
        move || read_webp(file),
        |read| {
            let (width, height, pixels) = read.map_err(|e| wrong(&e))?;
            let picture = JsValue::host(Picture { width, pixels });
            Ok(picture.with("width", width).with("height", height))
        },
    )
}
fn read_webp(file: Vec<u8>) -> Result<(u32, u32, Load), String> {
    let file = image_webp::WebPDecoder::new(std::io::Cursor::new(file));
    let mut file = file.map_err(|e| e.to_string())?;
    let (width, height) = file.dimensions();
    let size = file
        .output_buffer_size()
        .ok_or("the picture is too large")?;
    let mut read = vec![0; size];
    file.read_image(&mut read).map_err(|e| e.to_string())?;
    let pixels = if file.has_alpha() {
        read
    } else {
        let all = read.as_chunks::<3>().0.iter();
        all.flat_map(|p| [p[0], p[1], p[2], 255]).collect()
    };
    // The card copies only whole rows of so many bytes.
    let pixels = match (width * 4).is_multiple_of(COPY_BYTES_PER_ROW_ALIGNMENT) {
        true => Load::new(&pixels),
        false => Load::here(pixels),
    };
    Ok((width, height, pixels))
}

#[cfg(test)]
mod dark_tests {
    use super::*;

    #[test]
    fn it_gets_dark_and_light_without_a_jump() {
        let began = Instant::now();
        let at = |ms| began + Duration::from_millis(ms);
        let near = |a: f32, b: f32| (a - b).abs() < 0.01;
        let mut d = Dark::default();
        d.turn(false, at(0));
        assert_eq!(d.level(at(500)), 0.0);
        d.turn(true, at(1000));
        assert!(near(d.level(at(1060)), 0.5));
        assert_eq!(d.level(at(1200)), 1.0);
        // It is told again and again.
        d.turn(true, at(1300));
        assert_eq!(d.level(at(1300)), 1.0);
        d.turn(false, at(2000));
        assert!(near(d.level(at(2175)), 0.5));
        // Another wind takes over before it was light.
        d.turn(true, at(2175));
        assert!(near(d.level(at(2175)), 0.5) && near(d.level(at(2205)), 0.75));
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn no_wish_is_lost_without_a_word() {
        let new = || JsValue::from(Object::new());
        let limit = |name: &str| new().with("requiredLimits", new().with(name, 9.0));
        let (_, limits) = wishes(&limit("maxStorageBuffersPerShaderStage")).unwrap();
        assert_eq!(limits.max_storage_buffers_per_shader_stage, 9);
        assert!(wishes(&limit("maxNew")).unwrap_err().contains("maxNew"));
        let names: Array = [JsValue::from("shader-f17")].into_iter().collect();
        let feature = new().with("requiredFeatures", JsValue::from(names));
        assert!(wishes(&feature).unwrap_err().contains("shader-f17"));
    }

    #[test]
    fn constants_go_into_the_code() {
        let code = "override A: bool = true;   // one\noverride B: f32;\noverride C: u32 = 3;\nfn override_me() {}\n";
        let given = |all: &[(&str, f64)]| all.iter().map(|&(k, v)| (k.into(), v)).collect();
        let all = given(&[("A", 0.0), ("B", 2.0)]);
        let want = "const A: bool = false;   // one\nconst B: f32 = 2.0;\nconst C: u32 = 3;\nfn override_me() {}\n";
        assert_eq!(settled(code, &all), want);
        // Without a value it stays as it is, and wgpu refuses it.
        assert!(settled(code, &given(&[])).contains("\noverride B: f32;\n"));
    }

    /// Each one in the engine's shaders is found, or wgpu would work it out.
    #[test]
    fn no_override_of_the_engine_is_missed() {
        let mut found = 0;
        for f in std::fs::read_dir("../gpu/src/wgsl").unwrap() {
            let code = std::fs::read_to_string(f.unwrap().path()).unwrap();
            let all = code
                .lines()
                .filter_map(|l| l.trim().strip_prefix("override "));
            let all: Constants = all
                .map(|l| (l.split(':').next().unwrap().into(), 1.0))
                .collect();
            found += all.len();
            assert!(!settled(&code, &all).contains("override "));
        }
        assert!(found >= 2, "{found}");
    }

    /// A new one in the engine would otherwise end the drawing thread, and only where it is first used.
    #[test]
    fn every_format_that_the_engine_names_is_known() {
        let mut found = 0;
        for f in std::fs::read_dir("../gpu/src").unwrap() {
            let Ok(text) = std::fs::read_to_string(f.unwrap().path()) else {
                continue; // a folder
            };
            for word in text.split('"') {
                let bits = ["rgba", "bgra", "rg", "r", "depth"]
                    .iter()
                    .find_map(|c| word.strip_prefix(c));
                let is_one = bits.is_some_and(|b| b.starts_with(|c: char| c.is_ascii_digit()))
                    && word.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
                    && !word.ends_with("-renderable");
                if is_one {
                    found += 1;
                    assert!(FORMATS.iter().any(|f| f.0 == word), "{word}");
                }
            }
        }
        assert!(found > 5, "{found}");
    }
}
