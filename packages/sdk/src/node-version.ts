// The first thing that `wshard` loads. Older versions of Node round some numbers otherwise, so the same zone gives other bytes there,
// and what `wshard check` says of it would be worth nothing.
const LEAST = [24, 18] as const;

/** What is wrong with a version of Node, or nothing. */
export function tooOld(version: string): string | undefined {
  const [major = 0, minor = 0] = version.split('.').map(Number);
  if (major > LEAST[0] || (major === LEAST[0] && minor >= LEAST[1])) return undefined;
  return `wshard needs Node ${LEAST.join('.')} or later, and this is ${version}: older versions build other bytes from the same zone.\n  Fix: install it from https://nodejs.org, or with \`nvm install 24\``;
}
const fault = tooOld(process.versions.node);
if (fault) { console.error(fault); process.exit(1); }
