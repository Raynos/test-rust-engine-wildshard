// The pipelines in a text that `DUMP=<folder> tools/nagaboth <zones>` has written.
export interface Pipe { name: string; code: string; given: Record<string, number>; kernel?: string; vertex?: string; fragment?: string; colours: string[]; depth: boolean }

const formatOf = (type: string) => (/^vec4/.test(type) ? (/u/.test(type.slice(4)) ? 'rgba32uint' : 'rgba16float') : /^vec2/.test(type) ? (/u/.test(type.slice(4)) ? 'rg32uint' : 'rg32float') : type === 'u32' ? 'r32uint' : 'r32float');

/** The pipelines of a text: each step, and each fragment shader with the first vertex shader before it. One that only throws shade has no colour. */
export function pipelines(name: string, text: string): Pipe[] {
  const given: Record<string, number> = {}, bare = text.replace(/\/\/ (\w+) = ([\d.]+)\n/gy, (_, k, v) => { given[k] = Number(v); return ''; }), plain = bare.replace(/\/\/.*$/gm, '');
  const out: Pipe[] = [], base = { code: bare, given, colours: [] as string[], depth: false };
  for (const m of plain.matchAll(/@compute[^{;]*?\bfn\s+(\w+)/g)) out.push({ ...base, name: `${name} ${m[1]}`, kernel: m[1]! });
  const vertices = [...plain.matchAll(/@vertex\s+fn\s+(\w+)/g)].map((m) => ({ at: m.index, name: m[1]! })), used = new Set<string>();
  for (const m of plain.matchAll(/@fragment\s+fn\s+(\w+)\s*\(((?:[^()]|\([^()]*\))*)\)\s*(?:->\s*([^{]+))?\{/g)) {
    const vertex = (vertices.filter((v) => v.at < m.index).at(-1) ?? vertices[0])?.name, back = m[3]?.trim() ?? '';
    if (!vertex) continue;
    const inside = /^\w+$/.test(back) ? new RegExp(`struct\\s+${back}\\s*\\{([^}]*)\\}`).exec(plain)?.[1] ?? '' : back.replace(/(@location\(\d+\))\s*(.*)/, '$1 x: $2');
    const colours = [...inside.matchAll(/@location\((\d+)\)\s*(?:@\w+(?:\([^)]*\))?\s*)*\w+\s*:\s*([\w<>]+)/g)].sort((a, b) => +a[1]! - +b[1]!).map((c) => formatOf(c[2]!));
    used.add(vertex);
    out.push({ ...base, name: `${name} ${m[1]}`, vertex, fragment: m[1]!, colours, depth: !colours.length || /frag_depth/.test(inside) });
  }
  for (const v of vertices) if (!used.has(v.name)) out.push({ ...base, name: `${name} ${v.name}`, vertex: v.name, depth: true });
  return out;
}
