# Error reports

When the page stops, it sends the same text that "Copy details" gives: the build, the browser, the
graphics card, the error and the last steps. No name, IP address or file is kept. The newest 2,000
stay, at most 1,000 come in a day.

    cd tools/reports
    wrangler d1 execute wildshard-engine2-reports --remote --command \
      "select id, at, kind, substr(text, 1, 200) from reports order by id desc limit 10"

Reading needs the owner's Cloudflare login. `wrangler deploy` puts a new version of `worker.js` up.
