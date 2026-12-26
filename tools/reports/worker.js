// Takes the reports that the page sends when it stops, and keeps the newest in a small database.
// It runs on Cloudflare, by itself, and has nothing to do with any game server.
//
//   POST /   text, at most 64 KB. Answers with the number of the report.
//
// Nobody can read reports here, not even with this address: see README.md for how we do it.
// No IP address or name is kept.
const PAGES = [/^https:\/\/raynos\.github\.io$/, /^https:\/\/rust-engine-test\.wildshard\.io$/, /^http:\/\/(127\.0\.0\.1|([a-z]+\.)?localhost)(:\d+)?$/];
const MOST_BYTES = 64 * 1024, KEPT = 2000, A_DAY = 1000;

export default {
  async fetch(request, env) {
    const origin = request.headers.get("origin") ?? "";
    const ours = PAGES.some((page) => page.test(origin));
    const headers = ours ? { "access-control-allow-origin": origin, vary: "origin" } : {};
    const answer = (text, status) => new Response(text, { status, headers });
    if (!ours) return answer("not our page", 403);
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: { ...headers, "access-control-allow-methods": "POST", "access-control-allow-headers": "content-type", "access-control-max-age": "86400" } });
    }
    if (request.method !== "POST") return answer("only POST", 405);
    if (Number(request.headers.get("content-length") ?? 0) > MOST_BYTES) return answer("too long", 413);
    const from = request.headers.get("cf-connecting-ip") ?? "";
    if (!(await env.OFTEN.limit({ key: from })).success) return answer("too many, wait a minute", 429);
    const text = await request.text();
    if (!text || text.length > MOST_BYTES) return answer("too long or empty", 413);

    const kind = (new URL(request.url).searchParams.get("kind") ?? "").replace(/[^a-z-]/g, "").slice(0, 20);
    const today = await env.DB.prepare("select count(*) as n from reports where at > datetime('now', '-1 day')").first("n");
    if (today >= A_DAY) return answer("enough for today", 429);
    const { meta } = await env.DB.prepare("insert into reports (kind, page, text) values (?, ?, ?)").bind(kind, origin, text).run();
    await env.DB.prepare("delete from reports where id <= ?").bind(meta.last_row_id - KEPT).run();
    return answer(String(meta.last_row_id), 200);
  },
};
