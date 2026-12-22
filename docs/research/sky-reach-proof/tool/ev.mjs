// node ev.mjs file.js|-e code : run in the open page, print the result
import { readFileSync, writeFileSync } from 'node:fs';
const { connect } = await import('/Users/raynos/projects/games/wildshard/shard-showcase/tmp/mmo-trailer/rooms/pine-hollow-clean-room/tools/media/cdp.mjs');
const P = await connect((await (await fetch('http://127.0.0.1:9377/json/version')).json()).webSocketDebuggerUrl);
const a = process.argv.slice(2);
if (a[0] === '--shot') { const r = await P.send('Page.captureScreenshot', { format: 'png' }); writeFileSync(a[1], Buffer.from(r.data, 'base64')); }
else { const code = a[0] === '-e' ? a[1] : readFileSync(a[0], 'utf8'); const r = await P.eval(`(async () => { ${code} })()`, 600000).catch((e) => String(e)); console.log(typeof r === 'string' ? r : JSON.stringify(r, null, 1)); }
P.close(); process.exit(0);
