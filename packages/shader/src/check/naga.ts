// Checks WGSL with naga, the same reader the engine's own tests use.
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const own = fileURLToPath(new URL('../../.tools/naga', import.meta.url));
/** naga's path: $NAGA, this package's .tools, or the PATH. */
export function nagaPath(): string {
  if (process.env.NAGA) return process.env.NAGA;
  if (existsSync(own)) return own;
  try { return execFileSync('which', ['naga'], { encoding: 'utf8' }).trim(); } catch { throw new Error('naga is not installed. In packages/shader: cargo install naga-cli --version 31.0.1 --locked --root .tools/cargo && cp .tools/cargo/bin/naga .tools/naga'); }
}
/** Undefined when the code is valid, or naga's own explanation. */
export function naga(wgsl: string): string | undefined {
  const dir = mkdtempSync(join(tmpdir(), 'shader-')), file = join(dir, 'group.wgsl');
  try {
    writeFileSync(file, wgsl);
    const r = spawnSync(nagaPath(), [file], { encoding: 'utf8' });
    if (r.error) throw r.error;
    return r.status === 0 ? undefined : (r.stderr || r.stdout).trim();
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
