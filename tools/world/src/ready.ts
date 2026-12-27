// May these zones go online? The tests beside this let a zone keep a leftover of its travel version, or a map that was drawn from it,
// as long as it stands on a list there. No such list holds for a release: whoever builds a zone with leftovers gets another zone than
// its room, without an error. `tools/pages/publish.sh` asks this for every zone it uploads.
//
//   node tools/world/src/ready.ts <zone> ...      ends with 1 and says what is left
//
// A zone that goes out in an older state (old-zones.json) isn't asked: its file isn't built from the source here.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { oldZones } from './old.ts';
import { travels } from './rooms.ts';

/** What still has to go before a zone may be uploaded. */
export function leftovers(zone: string): string[] {
  const found = travels(zone).map((f) => `of its travel version: ${f}`), map = join(zone, 'map.txt'), print = join(zone, 'fingerprint.json');
  if (!existsSync(print)) found.push("no fingerprint.json: wshard build <zone> --no-cook writes it, and it's committed with the zone");
  else if (existsSync(map)) {
    const says = /^build (\w+)$/m.exec(readFileSync(map, 'utf8'))?.[1], is = createHash('sha256').update(readFileSync(print)).digest('hex').slice(0, 16);
    if (says !== is) found.push('map.txt shows another build than fingerprint.json: tools/map/README.md says how to draw it');
  }
  return found;
}

if (import.meta.main) {
  const zones = process.argv.slice(2), marks = oldZones(), home = resolve(import.meta.dirname, '../../../zones');
  if (!zones.length) { console.log('node tools/world/src/ready.ts <zone> ...'); process.exit(2); }
  for (const z of zones) {
    if (marks[z]) { console.log(`${z}: goes out in an older state, not asked`); continue; }
    // A zone from elsewhere has its source elsewhere (MORE_ZONES).
    if (!existsSync(join(home, z, 'zone.ts'))) { console.log(`${z}: its source isn't here, not asked`); continue; }
    for (const what of leftovers(join(home, z))) { console.log(`${z}: ${what}`); process.exitCode = 1; }
  }
}
