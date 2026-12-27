# Error reports

When the page stops, it sends the same text that "Copy details" gives: the build, the browser, the
graphics card, the error and the last steps. No name, phone model, IP address or file is kept. The newest 2,000
stay, at most 1,000 come in a day.

A page that the browser ended can't say so: the next one does, as `died`. While it loads it writes
down once a second what it does, and on phones every 10 seconds in flight too. A page that is left,
or a phone's page that nobody sees, takes that back. `no-start` is a browser that can't read the
page's scripts. `slow` comes once from a visit that had fewer than 25 pictures a second for a minute
of flight, with the numbers of the corner. `emptied` is a visit that found the browser's store empty
although the world lay there the last time.

    cd tools/reports
    wrangler d1 execute wildshard-engine2-reports --remote --command \
      "select id, at, kind, substr(text, 1, 200) from reports order by id desc limit 10"

Reading needs the owner's Cloudflare login. `wrangler deploy` puts a new version of `worker.js` up.
