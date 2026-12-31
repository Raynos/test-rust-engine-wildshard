//! Whether every browser takes a zone's shaders. Chrome, Safari and Firefox read WGSL each with a reader of their own, and
//! Firefox's and the Mac app's, naga, refuses some shaders that the others take. The author hears of it here, with the line,
//! and not from a visitor whose zone stays in the painted look.

use crate::wspack::{Alpha, Pack, Result, ShaderModule};
use gpu::wgsl::{self, Uses, ZoneShader};
use naga::back::msl;
use naga::back::pipeline_constants::{PipelineConstantError, process_overrides};
use naga::valid::{Capabilities, ValidationFlags, Validator};
use rayon::prelude::*;

/// Takes each shader in every way the zone uses it, together with the engine's text around it, as far as a pipeline goes.
pub fn take(pack: &Pack) -> Result<()> {
    let j = &pack.json;
    let shader_of = |m: usize| j.materials.get(m)?.surface.as_ref().map(|s| s.shader);
    let skies: Vec<usize> = j.spaces.iter().filter_map(|s| shader_of(s.sky.material?)).collect();
    let first_sky = j.spaces.first().and_then(|s| shader_of(s.sky.material?)).and_then(|s| j.shaders.get(s)).map(part);
    let said: Vec<String> = (0..j.shaders.len())
        .into_par_iter()
        .filter_map(|i| {
            let (s, own) = (&j.shaders[i], part(&j.shaders[i]));
            let mut codes = Vec::new();
            for (alpha, as_is) in [
                (Alpha::Opaque, wgsl::Alpha::Solid),
                (Alpha::Mask, wgsl::Alpha::Mask),
                (Alpha::Blend, wgsl::Alpha::Blend),
                (Alpha::Add, wgsl::Alpha::Add),
            ] {
                if j.materials.iter().any(|m| m.alpha == alpha && m.surface.as_ref().is_some_and(|s| s.shader == i)) {
                    // The sky that its mirrors show, unless it is that sky.
                    let sky = first_sky.as_ref().filter(|sky| sky.name != own.name);
                    codes.push(wgsl::group_under(sky, std::slice::from_ref(&own), as_is));
                }
            }
            if skies.contains(&i) {
                codes.push(wgsl::sky(Some(&own)));
                codes.push(wgsl::far_under(Some(&own), &[], false));
            }
            if s.wgsl.contains(&format!("fn far_{}(", s.name)) {
                let sky = first_sky.as_ref().filter(|sky| sky.name != own.name);
                codes.extend([false, true].map(|veiled| wgsl::far_under(sky, std::slice::from_ref(&own), veiled)));
            }
            if codes.is_empty() {
                codes.push(wgsl::group(std::slice::from_ref(&own), wgsl::Alpha::Solid));
            }
            // As the card gets it in high graphics, and in low ones if it does less there.
            let has_marks = |c: &str| wgsl::for_graphics(c, false) != c;
            let ways = codes.iter().flat_map(|c| [false, true].into_iter().filter(move |&low| !low || has_marks(c)).map(move |low| (low, wgsl::for_graphics(c, low))));
            let mut all = ways.flat_map(|(low, c)| (0..Uses::ALL_BITS as u8).map(move |bits| (low, Uses::from_bits(bits).code(&c))));
            all.find_map(|(low, code)| pipelines(&code).err().map(|e| e.told(s, &code, low)))
        })
        .collect();
    if said.is_empty() { Ok(()) } else { Err(said.join("\n")) }
}

fn part(s: &ShaderModule) -> ZoneShader {
    let moves = s.wgsl.contains(&format!("fn move_{}(", s.name));
    ZoneShader { name: s.name.clone(), wgsl: s.wgsl.clone(), moves }
}

/// What naga says, and where in the text.
pub(crate) struct Refused {
    pub says: String,
    pub at: Option<naga::SourceLocation>,
}

impl Refused {
    /// In the author's terms: the shader's name, and the line of its own text.
    fn told(&self, s: &ShaderModule, code: &str, low: bool) -> String {
        let when = if low { ", as it is in low graphics" } else { "" };
        let head = format!("shader {}{when}: Firefox and the Mac app don't take it, or it needs too much memory: {}", s.name, self.says);
        let text = wgsl::for_graphics(&s.wgsl, low);
        // As the engine writes it, which is two letters longer for each table.
        let own = wgsl::tables(&text);
        let line = self.at.zip(code.find(&own)).and_then(|(at, begins)| {
            let at = (at.offset as usize).checked_sub(begins).filter(|&o| o < own.len())?;
            let before = own[..at].matches('\n').count();
            Some((before + 1, text.lines().nth(before)?.trim().to_string()))
        });
        match line {
            Some((n, text)) => format!("{head}\n  line {n} of its WGSL: {text}"),
            None => format!("{head}\n  naga names no line of the shader's own"),
        }
    }
}

/// What wgpu does with a module for each of its pipelines: read, check, work out the constants, check again, write it for the
/// card. Some faults show only in the last steps.
pub(crate) fn pipelines(code: &str) -> std::result::Result<(), Refused> {
    /// An error and all that caused it: naga puts the cause itself last.
    fn whole(e: &dyn std::error::Error) -> String {
        let mut says = e.to_string();
        let mut next = e.source();
        while let Some(e) = next {
            says = format!("{says}: {e}");
            next = e.source();
        }
        says
    }
    /// Of the places that naga names, often the whole function among them, the one that says most.
    fn narrowest<E>(e: &naga::WithSpan<E>, code: &str) -> Option<naga::SourceLocation> {
        e.spans().map(|(at, _)| at.location(code)).filter(|at| at.length > 0).min_by_key(|at| at.length)
    }
    let module = naga::front::wgsl::parse_str(code).map_err(|e| Refused { says: e.message().into(), at: e.location(code) })?;
    let info = Validator::new(ValidationFlags::all(), Capabilities::all())
        .validate(&module)
        .map_err(|e| Refused { says: whole(e.as_inner()), at: narrowest(&e, code) })?;
    /// Whether it is made of nothing but numbers that stand in the text.
    fn fixed(all: &naga::Arena<naga::Expression>, h: naga::Handle<naga::Expression>) -> bool {
        match &all[h] {
            naga::Expression::Literal(_) | naga::Expression::Constant(_) | naga::Expression::ZeroValue(_) => true,
            naga::Expression::Splat { value, .. } => fixed(all, *value),
            naga::Expression::Compose { components, .. } => components.iter().all(|&c| fixed(all, c)),
            _ => false,
        }
    }
    // An array of its own that is not a table of plain numbers: see `wgsl::OWN_WORDS`.
    let words = |t: naga::Handle<naga::Type>| match &module.types[t].inner {
        inner @ naga::TypeInner::Array { .. } => inner.size(module.to_ctx()) / 4,
        _ => 0,
    };
    for f in module.functions.iter().map(|(_, f)| f).chain(module.entry_points.iter().map(|e| &e.function)) {
        let held = f.local_variables.iter().map(|(h, v)| (words(v.ty), f.local_variables.get_span(h)));
        let made = f.expressions.iter().filter_map(|(h, e)| match e {
            naga::Expression::Compose { ty, .. } if !fixed(&f.expressions, h) => Some((words(*ty), f.expressions.get_span(h))),
            _ => None,
        });
        if let Some((n, at)) = held.chain(made).find(|a| a.0 > wgsl::OWN_WORDS) {
            let says = format!("an array of {n} words lies in every pixel's own memory, and {} are allowed. As a table of plain numbers it costs nothing", wgsl::OWN_WORDS);
            return Err(Refused { says, at: Some(at.location(code)) });
        }
    }
    for e in &module.entry_points {
        let (m, i) = process_overrides(&module, &info, Some((e.stage, e.name.as_str())), &Default::default())
            .map_err(|e| match e {
                PipelineConstantError::ValidationError(e) => Refused { says: whole(e.as_inner()), at: narrowest(&e, code) },
                e => Refused { says: whole(&e), at: None },
            })?;
        let options = msl::Options { fake_missing_bindings: true, lang_version: (2, 4), ..Default::default() };
        let pipe = msl::PipelineOptions { entry_point: Some((e.stage, e.name.clone())), ..Default::default() };
        msl::write_string(&m, &i, &options, &pipe).map_err(|e| Refused { says: whole(&e), at: None })?;
    }
    Ok(())
}
