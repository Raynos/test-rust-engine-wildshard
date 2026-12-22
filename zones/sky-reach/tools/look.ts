// Build, take the pictures, put them beside the room's. One command to see a change:
//   node tools/look.ts <folder for pictures> [camera,camera|all] [folder of room pictures] [variant]
// SKY_REACH_GRASS=0.1 makes it quicker.
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
const [out = 'pictures', cameras = 'all', room = 'pictures/room', variant = 'full'] = process.argv.slice(2);
const run = (tool: string, args: string[], keep: RegExp | null): void => {
  const r = spawnSync(tool, args, { cwd: new URL('..', import.meta.url).pathname, encoding: 'utf8', maxBuffer: 1 << 28 });
  const all = `${r.stdout}\n${r.stderr}`;
  console.log((r.status || !keep ? all : all.split('\n').filter((l) => keep.test(l)).join('\n')).slice(0, 4000));
  if (r.status) process.exit(1);
};
run('node', ['../../packages/sdk/src/cli.ts', 'build', '.', '--no-cook', '--variant', variant], /triangles|materials|spaces|bounds|ran the zone/);
run('node', ['tools/shoot-zone.ts', variant === 'full' ? 'sky-reach' : `sky-reach.${variant}`, join(out, 'zone'), cameras, 'tools/times.json'], /ERROR|Error/);
run('python3', ['tools/beside.py', room, join(out, 'zone'), join(out, 'beside')], null);
