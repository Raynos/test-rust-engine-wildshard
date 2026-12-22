/** A fault in the zone's own code: which object, why, and what to do about it. */
export class ZoneError extends Error {
  readonly object: string;
  readonly reason: string;
  readonly fix: string;
  constructor(object: string, reason: string, fix: string) {
    super(`${object}: ${reason}\n  Fix: ${fix}`);
    this.name = 'ZoneError';
    this.object = object; this.reason = reason; this.fix = fix;
  }
}
