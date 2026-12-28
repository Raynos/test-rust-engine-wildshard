// The list of source files that the textures' check depends on: every way from one file to another, and no more.
//   node --test tools/pages/reads.test.ts
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { reads } from './reads.ts';

const c = 'crates/client/src/', src: Record<string, string> = {
  [`${c}bin/phone.rs`]: 'use client::params::Params;\nuse client::{share, ups::Ups};\nstream::check();\n// client::draw::never',
  [`${c}params.rs`]: 'use super::who;', [`${c}share.rs`]: '', [`${c}ups.rs`]: 'touch::mover();', [`${c}who.rs`]: '', [`${c}draw.rs`]: 'use crate::world;', [`${c}world.rs`]: 'use net::Row;', [`${c}lib.rs`]: 'mod draw;',
  'crates/client/Cargo.toml': 'touch = { package = "physics", path = "../physics" }', 'crates/stream/Cargo.toml': 'format = { workspace = true }', 'crates/stream/src/lib.rs': '',
  'crates/format/Cargo.toml': '', 'crates/format/src/lib.rs': '', 'crates/physics/Cargo.toml': '', 'crates/physics/src/lib.rs': '', 'crates/net/Cargo.toml': '', 'crates/net/src/lib.rs': '',
};
const list = () => reads(Object.keys(src), (p) => src[p]!);
test('every path is followed, a comment is none', () => {
  for (const f of ['params', 'share', 'ups', 'who', 'lib']) assert.ok(list().includes(`${c}${f}.rs`), f);
  for (const f of ['draw', 'world']) assert.ok(!list().includes(`${c}${f}.rs`), f);
});
test('a crate that is named comes whole, with the crates it needs, also under another name', () => {
  for (const f of ['stream', 'format', 'physics']) assert.ok(list().includes(`crates/${f}/src/lib.rs`), f);
  assert.ok(!list().includes('crates/net/src/lib.rs'));
});
