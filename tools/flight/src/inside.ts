// A browser that our tools start reaches this computer and nothing else. Pages of old releases have the address of the
// server for people built in, and one that was only being weighed asked it for company.
//
// MAY_GO_OUT=1 opens it, for the few runs that are meant to look at a page online, such as `visit.ts --at <address>`.
// Safari's engine and Firefox know no such rule. They get a proxy that isn't there, for all but this computer: http, https, ws and wss go to it.

/** What a Chrome gets by default. Every name under "localhost" is this computer too, and our tests use some. `tools/probe/store` and `packages/shader` have it written out: test/inside.test.ts compares. */
export const RULE = "--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1 , EXCLUDE localhost , EXCLUDE *.localhost";
export const mayGoOut = () => process.env.MAY_GO_OUT === "1";

/** Goes among Chrome's arguments, once: of two such rules it takes only the last. `more` stands before it, such as "MAP some.name 127.0.0.1". */
export function stayInside(more = ""): string[] {
  const [name, rule] = RULE.split(/=(.*)/) as [string, string], all = [more, mayGoOut() ? "" : rule].filter(Boolean);
  return all.length ? [`${name}=${all.join(" , ")}`] : [];
}

/** The same for Safari's engine and Firefox: goes among Playwright's options for a launch. Port 9 has nobody who answers. */
export const noWayOut = () => mayGoOut() ? {} : { proxy: { server: "http://127.0.0.1:9", bypass: "127.0.0.1,localhost,.localhost" } };

/** Says at once why an address outside can't be opened, in place of a page that never comes. */
export function mustBeOpen(url: string) {
  const { protocol, hostname } = new URL(url);
  if (/^(https?|wss?):$/.test(protocol) && !/^127\.0\.0\.1$|^(.+\.)?localhost$/.test(hostname) && !mayGoOut())
    throw new Error(`${hostname} isn't this computer, and the browsers of our tools reach nothing else. If this run is meant to look at a page online: MAY_GO_OUT=1`);
}

/** The address outside that a line of Chrome's log is about, when it was the rule that held it back; without this a page waits for an answer and nobody knows why. */
export function heldBack({ text, url = "" }: { text: string; url?: string }): string | null {
  if (mayGoOut() || !text.includes("ERR_NAME_NOT_RESOLVED")) return null;
  // A line of its own (ws, wss) stands in the text, and `url` is the script that opened it.
  const at = /WebSocket connection to '([^']+)'/.exec(text)?.[1] ?? url;
  return URL.canParse(at) ? `${new URL(at).protocol}//${new URL(at).host}` : at || "an address it doesn't name";
}
