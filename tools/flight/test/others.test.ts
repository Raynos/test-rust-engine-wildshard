import assert from "node:assert/strict";
import { test } from "node:test";
import { family, Others, used } from "../src/others.ts";
import { takeTurns } from "../src/pair.ts";

const client = (id: string, who: string, ...ns: number[]) => `+-o AGXDeviceUserClient  <class AGXDeviceUserClient, id ${id}, !registered, busy 0>
    {
      "IOUserClientCreator" = "pid ${who}"
${ns.length ? `      "AppUsage" = (${ns.map((n) => `{"API"="Metal","lastSubmittedTime"=1,"accumulatedGPUTime"=${n}}`).join(",")})\n` : ""}    }
`;
const desk = (ms: number) => client("0x3", "427, WindowServer", ms * 1e6);

test("the card's time is read for each program, over all its queues", () => {
  const u = used(client("0x1", "427, WindowServer", 5e6, 7e6) + client("0x2", "10, Google Chrome He", 3e6) + client("0x4", "11, loginwindow"));
  assert.deepEqual([...u.values()], [{ pid: 427, name: "WindowServer", ms: 12 }, { pid: 10, name: "Google Chrome He", ms: 3 }, { pid: 11, name: "loginwindow", ms: 0 }]);
});
test("ours is whatever comes from us, and an engine of Safari that wasn't there before", () => {
  const ps = " 1 0 /sbin/launchd\n 10 1 node\n 11 10 Chrome\n 12 11 Chrome He\n 20 1 node\n 30 1 /x/ms-playwright/webkit/WebKit.GPU\n 31 1 /x/ms-playwright/webkit/WebKit.GPU";
  assert.deepEqual([...family(ps, 10, new Set([1, 10, 20, 30]))].sort(), [10, 11, 12, 31]);
});
test("whoever draws in the middle of a visit spoils it, and what they did before it doesn't count", () => {
  const o = new Others(), own = new Set([10]);
  const now = (ours: number, theirs: number, desktop: number) => used(client("0x1", "10, ours", ours * 1e6) + client("0x2", "20, app", theirs * 1e6) + desk(desktop));
  o.look(now(0, 9000, 0), own);
  o.look(now(900, 9000, 40), own);
  assert.deepEqual(o.wrong(1000), []);
  o.look(now(1800, 9300, 80), own);
  assert.match(o.wrong(2000).join(), /somebody else drew: app \(20\) 300 ms of the card in 2 s, allowed are 20/);
});
test("a program that has come and gone is remembered", () => {
  const o = new Others(), none = new Set<number>();
  o.look(used(""), none);
  o.look(used(client("0x5", "50, app", 200e6)), none);
  o.look(used(desk(1)), none);
  assert.match(o.wrong(3000).join(), /app \(50\) 200 ms/);
});
test("the desktop may do more than others, but not anything", () => {
  const o = new Others(), none = new Set<number>();
  o.look(used(desk(0)), none);
  o.look(used(desk(300)), none);
  assert.match(o.wrong(1000).join(), /WindowServer/);
  assert.deepEqual(o.wrong(5000), []);
});
test("who could not look says so, and is no proof", () => {
  assert.deepEqual(new Others().wrong(1000), ["nobody could see who else draws"]);
});
test("such a visit is wrong by itself, and its pair is flown again", async () => {
  let n = 0, port = 0;
  const { visits, verdict } = await takeTurns(async () => ({ address: `http://localhost:${++port}`, browser: "Chrome 1", size: "1x1", mbit: null, delay: 0, wrong: [], numbers: { "card, ms": 1 } }), { each: 3, share: 0.2, idle: 9 },
    { load: () => 5, watch: async () => { const nth = ++n; return async () => (nth === 3 ? ["somebody else drew: app"] : []); } });
  assert.deepEqual(visits.map((v) => v.wrong.length), [0, 0, 1, 0, 0, 0, 0, 0]);
  assert.equal(verdict.fit.length, 3);
});
