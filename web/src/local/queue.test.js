import assert from "node:assert/strict";
import { test } from "node:test";
import { oneAtATime, within } from "./queue.js";

test("calls run one at a time, in order, and a failure doesn't stop the next", async () => {
  const log = [];
  const run = oneAtATime(async (n) => {
    log.push(`start ${n}`);
    await new Promise((r) => setTimeout(r, 5));
    log.push(`end ${n}`);
    if (n === 1) throw new Error("bad");
    return n;
  });
  const got = await Promise.allSettled([run(1), run(2), run(3)]);
  assert.deepEqual(
    got.map((g) => g.status),
    ["rejected", "fulfilled", "fulfilled"],
  );
  assert.deepEqual(log, ["start 1", "end 1", "start 2", "end 2", "start 3", "end 3"]);
});

test("a promise that never settles is given up on", async () => {
  await assert.rejects(within(5, new Promise(() => {}), "too slow"), /too slow/);
  assert.equal(await within(50, Promise.resolve(7), "too slow"), 7);
});
