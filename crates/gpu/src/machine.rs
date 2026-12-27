//! What the page can find out about the machine, for the report a player can copy. It's sent
//! before anything can go wrong, so the report also has it when the engine never starts.

use format::zone::Blocks;
use web_sys::GpuAdapter;

use crate::js::{get, obj, post};
use crate::rows::PoolSizes;

/// Everything the engine asks for, may ask for, or once missed.
const FEATURES: [&str; 6] = [
    "texture-compression-astc",
    "texture-compression-bc",
    "timestamp-query",
    "rg11b10ufloat-renderable",
    "shader-f16",
    "subgroups",
];
const LIMITS: [&str; 13] = [
    "maxBufferSize",
    "maxStorageBufferBindingSize",
    "maxStorageBuffersPerShaderStage",
    // Chrome keeps apart what the two drawing stages may have, and on some phones it is 0.
    "maxStorageBuffersInVertexStage",
    "maxStorageBuffersInFragmentStage",
    "maxTextureArrayLayers",
    "maxTextureDimension2D",
    "maxComputeWorkgroupsPerDimension",
    "maxComputeInvocationsPerWorkgroup",
    "maxComputeWorkgroupSizeX",
    "maxComputeWorkgroupStorageSize",
    "maxInterStageShaderVariables",
    "maxBindingsPerBindGroup",
];

/// What we take of a card.
pub(crate) struct Ours<'a> {
    pub blocks: Blocks,
    pub sizes: &'a PoolSizes,
    /// The pages lie in two buffers.
    pub in_two: bool,
    /// Features that would help and aren't there.
    pub without: Vec<&'static str>,
}

/// Tells the page: a line for each fact, its name first. `ours` once that is known: it replaces what was said before.
pub(crate) fn tell(adapter: Option<&GpuAdapter>, ours: Option<Ours>) {
    let scope = js_sys::global();
    let navigator = get(&scope, "navigator");
    let yes = |on: bool| if on { "yes" } else { "no" };
    let number = |of: &wasm_bindgen::JsValue, name: &str| match get(of, name).as_f64() {
        Some(n) => format!("{n}"),
        None => "unknown".into(),
    };
    let mut lines = vec![
        format!("secure {}", yes(get(&scope, "isSecureContext").is_truthy())),
        format!(
            "isolated {}",
            yes(get(&scope, "crossOriginIsolated").is_truthy())
        ),
        format!("webgpu {}", yes(get(&navigator, "gpu").is_truthy())),
        // Browsers round this, and stop at some number of their own.
        format!("memory {} GB or more", number(&navigator, "deviceMemory")),
        format!("cores {}", number(&navigator, "hardwareConcurrency")),
    ];
    if let Some(o) = ours {
        let blocks = if o.blocks == Blocks::Astc { "ASTC" } else { "BC7" };
        let without = if o.without.is_empty() { "nothing".into() } else { o.without.join(", ") };
        lines.push(format!("uses {blocks} textures and {} MB of pools, lacks {without}", o.sizes.bytes() >> 20));
        lines.push(format!("pages {} in {}", o.sizes.pages, if o.in_two { "2 buffers" } else { "1 buffer" }));
    }
    if let Some(a) = adapter {
        let info = a.info();
        let about = [
            info.vendor(),
            info.architecture(),
            info.device(),
            info.description(),
        ];
        let about: Vec<_> = about.into_iter().filter(|t| !t.is_empty()).collect();
        lines.push(format!("adapter {}", about.join(" ")));
        if get(&info, "isFallbackAdapter").is_truthy() {
            lines.push("software yes".into());
        }
        let core = a.features().has("core-features-and-limits");
        lines.push(format!("core {}", yes(core)));
        for f in FEATURES {
            lines.push(format!("{f} {}", yes(a.features().has(f))));
        }
        for l in LIMITS {
            lines.push(format!("{l} {}", number(&a.limits(), l)));
        }
    }
    post(&obj(&[("machine", lines.join("\n").into())]));
}
