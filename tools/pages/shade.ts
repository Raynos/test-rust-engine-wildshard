// Do a zone's tables say how much light its models lose in shade? `tables` takes that from `name.shade` and says nothing
// if the file isn't there. The zone would go online too bright then, and nobody would notice: so `prepare.ts` asks here.

/** The zones whose `zone.ts` says `zone.mustHave('shade')`, by the world's traits. The file is made anew after every cook, before the tables:
 *  see docs/next-cook.md. */
export const shaded = (traits: string): string[] => traits.split(/^zone /m).slice(1).filter((z) => /^must (.* )?shade\b/m.test(z)).map((z) => z.split('\n')[0]!.trim());

/** Before the first part: the kind of file, the code that made it, and the zone's hash. */
const HEAD = 8 + 8 + 32;
/** Head, what is said of each group, finer groups, textures, plants and costs, and `dark` as the last one: `Links::to_bytes` in crates/client. */
const PARTS = 9;

/** One number for each model and field, as `ModelRow::dark` has them, or none at all. */
export function darkOf(tables: Buffer): number[] {
  if (tables.toString('latin1', 0, 8) !== 'WSTABLE1') throw new Error('these are no tables');
  const parts: Buffer[] = [];
  for (let at = HEAD; at < tables.length;) {
    const len = at + 4 <= tables.length ? tables.readUInt32LE(at) : Infinity;
    if (at + 4 + len > tables.length) throw new Error('these tables are cut short');
    parts.push(tables.subarray(at + 4, at + 4 + len));
    at += 4 + len;
  }
  if (parts.length !== PARTS) throw new Error(`these tables have ${parts.length} parts, and ${PARTS} are known: look at Links::to_bytes`);
  const dark = parts[PARTS - 1]!;
  return Array.from({ length: dark.length / 4 }, (_, i) => dark.readUInt32LE(4 * i));
}

/** Why a zone that must have shade numbers can't go online with these tables, or nothing. `tables`: null if it has none. */
export function lacksShade(zone: string, tables: Buffer | null): string {
  const how = `make ${zone}.shade and then its tables, or the zone is too bright in the shade`;
  if (!tables) return `${zone} has no tables, and they have to hold its shade numbers: ${how}`;
  const dark = darkOf(tables);
  if (!dark.length) return `${zone}.tables holds no shade numbers: ${how}`;
  return dark.some(Boolean) ? '' : `${zone}.tables says that nothing loses light in shade: ${how}`;
}
