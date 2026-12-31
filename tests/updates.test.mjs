import test from "node:test";
import assert from "node:assert/strict";
import { day, due, newer, stableVersion } from "../src/lib/client/releases.ts";
import { Outbox, hasPendingEdits } from "../src/lib/client/outbox.ts";

test("stable releases compare numerically and ignore build metadata", () => {
  assert.ok(newer("v1.10.0", "1.9.99"));
  assert.ok(newer("2.0.0", "2.0.0-beta.1"));
  assert.ok(!newer("v1.0.0", "1.0.0+custom"));
  assert.ok(!newer("v1.99.99", "2.0.0"));
  for (const tag of ["v01.2.0", "v2", "v2.0.0-rc.1", "../v2.0.0", null]) assert.equal(stableVersion(tag), "");
  assert.ok(due(0, 1));
  assert.ok(!due(100, day + 99));
  assert.ok(due(100, day + 100));
});

test("an update waits for the last queued revision even after leaving the reader", async () => {
  let finish;
  const done = new Promise(resolve => { finish = resolve; });
  const queue = new Outbox({ put: async () => {}, remove: async () => {} }, async () => {}, () => {});
  queue.onSettled = finish;
  queue.add({ key: "page", value: 1 });
  queue.add({ key: "page", value: 2 });
  assert.ok(hasPendingEdits());
  await done;
  assert.ok(!hasPendingEdits());
});

test("manual retry waits for an active save and reports the final outcome", async () => {
  let attempts = 0;
  let unblock;
  const gate = new Promise(resolve => { unblock = resolve; });
  const queue = new Outbox({ put: async () => {}, remove: async () => {} }, async () => {
    if (++attempts === 1) throw Error("unavailable");
    await gate;
  }, () => {});
  queue.add({ key: "page", value: 8 });
  assert.equal(await queue.retry(), false);
  const automatic = queue.retry();
  const manual = queue.retry();
  unblock();
  assert.deepEqual(await Promise.all([automatic, manual]), [true, true]);
  assert.equal(attempts, 2);
  assert.equal(queue.pending.size, 0);
});

test("paused sync journals changes without warnings and replays only on resume", async () => {
  let allowed = false;
  const disk = new Map(), sent = [], failures = [];
  const queue = new Outbox({
    put: async edit => disk.set(edit.key, edit),
    remove: async key => disk.delete(key),
  }, async edit => { sent.push(edit.value); }, failed => failures.push(failed), () => allowed);
  queue.add({ key: "page", value: 8 });
  await queue.retry();
  assert.equal(disk.get("page").value, 8);
  assert.equal(queue.unsafe, false);
  assert.deepEqual(sent, []);
  assert.deepEqual(failures, []);
  allowed = true;
  assert.equal(await queue.retry(), true);
  assert.deepEqual(sent, [8]);
  assert.equal(disk.size, 0);
});

test("durable offline edits do not block updates while the server is down", async () => {
  let notify;
  const failed = new Promise(resolve => { notify = resolve; });
  const queue = new Outbox({ durable: true, put: async () => {}, remove: async () => {} },
    async () => { throw new Error("offline"); }, notify);
  queue.add({ key: "page", value: 42 });
  assert.ok(hasPendingEdits());
  await failed;
  assert.equal(queue.pending.size, 1);
  assert.ok(!hasPendingEdits());
});
