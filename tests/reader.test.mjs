import { readerRoute } from "../src/lib/client/readerRoute.ts";
import { ReadingTrail } from "../src/lib/client/readingTrail.ts";
import { resolveWrite, revise, versionOf } from "../src/lib/client/conflicts.ts";
import { readablePdfWords, textAnchor } from "../src/lib/client/pdf.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { setImmediate as tick } from "node:timers/promises";
import { Outbox, overlay } from "../src/lib/client/outbox.ts";
import { backup, restore, fingerprint } from "../src/lib/client/backup.ts";
import { regionAt } from "../src/lib/client/smartZoom.ts";
import { mapBlock } from "../src/lib/client/bookMap.ts";
import { lightEffects, LIGHTS, sanitize, SOUND_CHANNELS, soundLevel } from "../src/lib/client/settings.ts";
import { dragTurn, gutterX, hinge, pageBow, pageHeight, pageSpan, pageStacks, turnBatches } from "../src/lib/three/pageShape.ts";
import { adjustScan } from "../src/lib/client/scans.ts";
import { bookHash, source, chunkSize } from "../src/lib/client/bookSource.ts";
import { archiveReader, archiveWriter } from "../src/lib/client/archiveFile.ts";
import { changeGroup, compareSeries, facets, labels, matches, volume } from "../src/lib/client/classification.ts";
import { filterAnnotations } from "../src/lib/client/annotationFilters.ts";

test("reader routes keep book IDs and imported page numbers in their own URL components", () => {
  assert.equal(readerRoute(true, "a/b?#", 12), "/read/?id=a%2Fb%3F%23#page=12");
  assert.equal(readerRoute(false, "a/b?#", 12), "/read/a%2Fb%3F%23#page=12");
  assert.equal(readerRoute(false, "book"), "/read/book");
  for (const page of [0, -1, 1.5, Infinity, "3", "3#other", null]) {
    assert.throws(() => readerRoute(true, "book", page), /Invalid page/);
  }
  assert.throws(() => readerRoute(false, ".."), /Invalid book ID/);
});

test("broken PDF font mappings do not hide readable headings or multilingual text", () => {
  const good = "МОГУТ ЛИ РОБОТЫ ЭТО ДЕЛАТЬ? bibliothèque Straße español città déjà vu".split(" ").map(t => ({ t }));
  assert.deepEqual(readablePdfWords([...good, { t: "¼ÂÓ×ÑÓÂÊÃÇÉ¾" }, { t: "ÆÉÛÝ" }]), good);
  assert.deepEqual(readablePdfWords([...good, { t: "���" }]), good);
  assert.deepEqual(readablePdfWords(good), good);
});

test("library categories combine without losing existing tags or series numbers", () => {
  const book = { title: "River", series: "Tides", seriesIndex: 2, collections: ["Travel"],
    tags: labels([" Water, SKY; water ", "Sky"]), genres: ["Adventure"] };
  assert.deepEqual(book.tags, ["Water", "SKY"]);
  assert.equal(matches(book, { collections: "travel", tags: "sky" }, "advent"), true);
  assert.equal(matches(book, { series: "Tides", genres: "Poetry" }, ""), false);
  assert.deepEqual(changeGroup(book, "tags", "water", true), { tags: ["SKY"] });
  assert.deepEqual(changeGroup(book, "series", "TIDES", false), {});
  assert.deepEqual(changeGroup(book, "series", "Winds", false), { series: "Winds", seriesIndex: null });
  assert.deepEqual(facets([book, { tags: ["sky"] }, {}], "tags", "en"),
    [{ name: "SKY", count: 2 }, { name: "Water", count: 1 }]);
});

test("volumes sort numerically, including zero, fractional and missing numbers", () => {
  const books = ["10", "0", "2.5", "", "2"].map(n => ({ title: n, series: "Atlas", seriesIndex: volume(n) }));
  books.push({ title: "Other" });
  assert.deepEqual(books.sort((a,b) => compareSeries(a,b,"en")).map(b => b.title), ["0","2","2.5","10","","Other"]);
  assert.equal(volume("invalid"), null);
});

test("the default lamp is centered and steady, and even lighting ignores motion preferences", () => {
  const settings = sanitize({});
  assert.equal(LIGHTS[settings.light].pos[0], 0);
  assert.deepEqual(lightEffects(settings), { follow: false, flicker: 0 });
  const custom = sanitize({ followLamp: true, flickering: true });
  assert.equal(lightEffects(custom).follow, true);
  assert.deepEqual(lightEffects({ ...custom, light: "even" }), { follow: false, flicker: 0 });
  for (const light of ["candle", "fire"]) {
    const lit = { ...custom, light };
    assert.ok(lightEffects(lit).flicker > 0);
    assert.equal(lightEffects({ ...lit, flickering: false }).flicker, 0);
    assert.equal(lightEffects({ ...lit, reducedMotion: true }).flicker, 0);
  }
});

test("scan settings recolor paper, strengthen faded print and optionally retain the illustration", () => {
  const input = [220,220,220,255, 128,128,128,255, 217,20,30,255];
  const apply = options => {
    const pixels = new Uint8ClampedArray(input);
    adjustScan(pixels, 3, sanitize(options), "#f6edda");
    return [...pixels];
  };
  assert.deepEqual(apply({}).slice(0, 4), [246,237,218,255]);
  assert.ok(apply({ scanContrast: 1.8 })[4] < apply({ scanContrast: .8 })[4]);
  assert.deepEqual(apply({ scanBackground: "#111827" }).slice(0, 4), [17,24,39,255]);
  assert.deepEqual(apply({}).slice(-4), input.slice(-4));
  assert.notDeepEqual(apply({ scanColors: false }).slice(-4), input.slice(-4));
  assert.equal(sanitize({ scanContrast: 10 }).scanContrast, 2);
  assert.equal(sanitize({ scanBackground: "red" }).scanBackground, "");
  assert.equal(sanitize({}).scanEnabled, false);
});

test("a library archive verifies the password, each record, and the end of the file", async () => {
  const writer = await archiveWriter("bookworm-test");
  await writer.json({ count: 1 });
  await writer.append(new Uint8Array([3,7,9]));
  const file = writer.finish();
  const open = await archiveReader(file, "bookworm-test");
  const reader = open();
  assert.deepEqual(await reader.json(), { count: 1 });
  assert.throws(reader.finish);
  assert.deepEqual([...await reader.read()], [3,7,9]);
  reader.finish();
  const wrong = await archiveReader(file, "wrong");
  await assert.rejects(wrong().json());
  const truncated = (await archiveReader(file.slice(0, -1), "bookworm-test"))();
  await truncated.json();
  await assert.rejects(truncated.read());
  const data = new Uint8Array(await file.arrayBuffer());
  data[data.length - 1] ^= 1;
  const corrupt = (await archiveReader(new Blob([data]), "bookworm-test"))();
  await corrupt.json();
  await assert.rejects(corrupt.read());
});

test("archive verification streams complete chunks, binds their order and rejects a short tail", async () => {
  const data = new Uint8Array(2 * chunkSize + 23);
  data[chunkSize] = 8;
  data[data.length - 1] = 19;
  const writer = await archiveWriter("chunked-books");
  const input = source(new Blob([data]));
  const sizes = [];
  const hash = await bookHash(input, async part => {
    sizes.push(part.length);
    await writer.append(part);
  });
  assert.deepEqual(sizes, [chunkSize, chunkSize, 23]);
  assert.equal(hash, await fingerprint(data));
  const file = writer.finish();
  const open = await archiveReader(file, "chunked-books");
  const verify = async (reader, size) => {
    const result = await bookHash({ size, parts: reader.parts(size) });
    reader.finish();
    return result;
  };
  assert.equal(await verify(open(), data.length), hash);
  await assert.rejects(verify(open(), data.length + 1));
  await assert.rejects(verify(open(), data.length - 23));
  const start = 26, next = start + chunkSize + 20, end = next + chunkSize + 20;
  const reordered = new Blob([file.slice(0, start), file.slice(next, end), file.slice(start, next), file.slice(end)]);
  await assert.rejects(verify((await archiveReader(reordered, "chunked-books"))(), data.length));
});

test("the original BOOKWORM01 writer's single-record books remain readable", async () => {
  const fixture = Buffer.from("Qk9PS1dPUk0wMXgI6ago+bi5XSNT/K+dxeEAAAAb1SevNVbIcH3U2NYEWbhBbckWt4qpNtuSiqonAAAAEzgN1P9AspuBf6GAlrAUwIv+quc=", "base64");
  const reader = (await archiveReader(new Blob([fixture]), "test-legacy"))();
  assert.deepEqual(await reader.json(), { count: 1 });
  assert.deepEqual(await Array.fromAsync(reader.parts(3)), [new Uint8Array([1, 3, 7])]);
  reader.finish();
});

test("the edge contains one leaf for each pair of pages including an odd last page", () => {
  for (const pages of [1, 2, 3, 7, 33, 34, 35, 300, 1025]) {
    const total = Math.ceil(pages / 2);
    const first = pageStacks(pages, 0);
    assert.equal(first.thL, 0);
    assert.equal(first.right, total);
    for (let page = 1; page <= pages; page++) {
      const turned = Math.floor(page / 2);
      const { left, right, thL, thR } = pageStacks(pages, turned);
      assert.equal(left, turned);
      assert.equal(right, total - turned);
      assert.ok(Math.abs(thL + thR - first.thR) < 1e-10);
      assert.ok(Math.abs(thL / first.thR - turned / total) < 1e-10);
      if (page === pages) assert.equal(right, pages % 2);
    }
  }
  assert.equal(pageStacks(34, 17).thR, 0);
});

test("the same lifted leaf is counted once during hover, forward and backward turns", () => {
  const turning = pageStacks(34, 1, [{ dir: 1, t: 0.5, leaves: 1 }]);
  assert.equal(turning.left, 0);
  assert.equal(turning.right, 16);
  assert.deepEqual(pageStacks(34, 0, [], 1), turning);
  assert.deepEqual(pageStacks(34, 1, [], -1), turning);
  assert.deepEqual(pageStacks(34, 0, [{ dir: -1, t: 0.5, leaves: 1 }]), turning);
});

test("long jumps keep the full page range and transfer only the leaves between the two spreads", () => {
  for (const [from, target] of [[0, 17], [17, 0], [4, 14], [13, 2], [1, 2], [7, 6]]) {
    const dir = Math.sign(target - from);
    const batches = turnBatches(from, target);
    assert.equal(batches.length, Math.min(6, Math.abs(target - from)));
    let cursor = from;
    for (const batch of batches) {
      const next = cursor + dir * batch.leaves;
      assert.equal(batch.frontPage, Math.min(cursor, next) * 2 + 1);
      assert.equal(batch.backPage, Math.max(cursor, next) * 2);
      cursor = next;
    }
    assert.equal(cursor, target);
    let lastLeft = from;
    for (let i = 0; i <= 20; i++) {
      const t = dir === 1 ? i / 20 : 1 - i / 20;
      const active = batches.map(({ leaves }) => ({ dir, leaves, t }));
      const { left, right } = pageStacks(34, target, active);
      assert.equal(left + right + active.length, 17);
      assert.ok(left >= 0 && right >= 0);
      assert.ok(dir * (left - lastLeft) >= 0);
      if (i === 0) assert.equal(left, from - (dir < 0 ? active.length : 0));
      if (i === 20) assert.equal(left, target - (dir > 0 ? active.length : 0));
      lastLeft = left;
    }
  }
});

test("an empty inside cover stays flat, without an artificial page block", () => {
  for (const open of [0, 0.25, 1]) {
    for (const s of [0, 0.1, 0.5, 1]) {
      assert.equal(pageHeight(s, 0, 0.5, open), 0);
      assert.equal(pageBow(s, open, 0), 0);
    }
  }
});

test("page blocks meet at the binding and fold flat at either end of a book", () => {
  for (const left of [0.012, 0.091, 0.17]) {
    const right = 0.182 - left;
    const closed = hinge(left, right, 0);
    assert.equal(Math.abs(closed.x), 0);
    assert.equal(closed.front, left);
    assert.equal(closed.back, right);
    const opened = hinge(left, right, 1);
    assert.ok(Math.abs(opened.front - opened.back) < 1e-10);
    assert.equal(opened.x + gutterX(right, left, 1), 0);
    for (let i = 0; i <= 72; i++) {
      const s = i / 72;
      assert.equal(pageBow(s, 0, left), 0);
      assert.equal(pageSpan(s, left, 0), s);
      assert.equal(pageHeight(s, left, 0.5, 0), left);
      assert.ok(pageHeight(s, left, -0.5, 1) >= 0);
      if (i) assert.ok(pageSpan(s, left, 1) > pageSpan((i - 1) / 72, left, 1));
    }
  }
});

test("grabbing a flying page preserves progress and a drag works in both directions", () => {
  for (const t of [0, 0.2, 0.5, 0.69, 1]) {
    assert.ok(Math.abs(dragTurn(t, 0, 0.9) - t) < 1e-9);
    assert.ok(dragTurn(t, 0.1, 0.9) >= t);
    assert.ok(dragTurn(t, -0.1, 0.9) <= t);
    assert.equal(dragTurn(t, 2, 0), 1);
    assert.equal(dragTurn(t, -2, 0), 0);
  }
});

test("master and group switches preserve individual levels and mute both effects and ambience", () => {
  const s = sanitize({ volume: 0.5, ambience: "rain", mix: {
    flip: { level: 0.3, muted: true }, highlight: { level: 0.8 }, rain: { level: 0.4 },
  } });
  assert.equal(soundLevel(s, "flip"), 0);
  assert.equal(soundLevel(s, "open"), 0.5);
  assert.equal(soundLevel(s, "rain"), 0.2);
  assert.equal(soundLevel(s, "fire"), 0);
  assert.equal(soundLevel(s, "underline"), 0.5);
  assert.equal(soundLevel(s, "highlight"), 0.4);
  assert.equal(soundLevel({ ...s, toolSound: false }, "highlight"), 0);
  for (const channel of SOUND_CHANNELS) {
    assert.equal(soundLevel({ ...s, audioEnabled: false }, channel), 0);
    assert.equal(soundLevel({ ...s, volume: 0 }, channel), 0);
  }
  const saved = sanitize(JSON.parse(JSON.stringify(s)));
  saved.mix.flip.muted = false;
  assert.equal(soundLevel(saved, "flip"), 0.15);
});

test("legacy settings and malformed levels are safe", () => {
  assert.equal(soundLevel(sanitize({ sound: false }), "pen"), 0);
  const s = sanitize({ sound: false, toolSound: true, volume: 3, mix: {
    pen: { level: -1 }, pencil: { level: NaN },
  } });
  assert.equal(soundLevel(s, "open"), 0);
  assert.equal(soundLevel(s, "pen"), 0);
  assert.equal(soundLevel(s, "pencil"), 1);
});

test("book map preserves facing pages and covers every sheet once, including partial spreads", () => {
  for (const count of [1, 2, 15, 16, 17, 32, 99, 10000]) {
    const seen = [];
    for (let page = 1; page <= count;) {
      const { first, last, spreads } = mapBlock(page, count);
      assert.equal(first, page);
      assert.ok(spreads.length <= 8);
      assert.equal(mapBlock(last, count).first, first);
      for (const pair of spreads) {
        if (pair.length === 2) assert.equal(pair[0] % 2, 0);
        else assert.ok(pair[0] === 1 || pair[0] === count);
        seen.push(...pair);
      }
      page = last + 1;
    }
    assert.deepEqual(seen, Array.from({ length: count }, (_, i) => i + 1));
  }
});

function setup(send) {
  const disk = new Map(), status = [];
  const queue = new Outbox({
    put: async edit => disk.set(edit.key, edit),
    remove: async key => disk.delete(key),
  }, send, failed => status.push(failed));
  return { queue, disk, status };
}

test("failed progress survives retry and newer progress wins during a slow save", async () => {
  let release;
  const sent = [];
  const { queue, disk, status } = setup(async edit => {
    sent.push(edit.value);
    if (sent.length === 1) throw Error("offline");
    if (sent.length === 2) await new Promise(resolve => { release = resolve; });
  });
  const page = value => queue.add({ key: "page", value });
  page(45);
  await tick();
  assert.equal(status.at(-1), true);
  assert.equal(disk.get("page").value, 45);
  queue.retry();
  await tick();
  page(46);
  page(47);
  await tick();
  assert.equal(disk.get("page").value, 47);
  release();
  await tick();
  assert.deepEqual(sent, [45, 45, 47]);
  assert.equal(disk.size, 0);
  assert.equal(status.at(-1), false);
});

test("a remote snapshot cannot undo a failed edit or resurrect a pending deletion", async () => {
  const { queue, disk } = setup(async () => { throw Error("offline"); });
  queue.add({ key: "a", value: { id: "a", color: "red" } });
  queue.add({ key: "b", value: null });
  await tick();
  assert.deepEqual(overlay([{ id: "a" }, { id: "b" }, { id: "c" }], disk.values()),
    [{ id: "a", color: "red" }, { id: "c" }]);
});

const book = { id: crypto.randomUUID(), title: "Demo", pageCount: 20 };
const hash = await fingerprint(new Uint8Array([1, 2, 3]));
const marks = Object.entries({
  bookmark: { label: "Map" }, note: { x: .1, y: .2, text: "Check" },
  pen: { points: [[.1,.1],[.2,.2]], width: .01 }, pencil: { points: [[0,0]] },
  underline: { rects: [[0,.1,.3,.1]] }, highlight: { rects: [[.2,.2,.2,.2]], quote: "Hi" },
}).map(([type, data]) => ({ type, data, color: "#bb1122", page: 3, id: crypto.randomUUID(), createdAt: new Date().toISOString() }));
const copy = await backup(book, hash, 12, marks);

test("annotation filters combine type and trash without changing the remaining order", () => {
  const deleted = { ...marks[0], id: crypto.randomUUID(), deletedAt: new Date().toISOString() };
  const annotations = [...marks, deleted];
  assert.deepEqual(filterAnnotations(annotations), annotations.slice(0, -1));
  assert.deepEqual(filterAnnotations(annotations, "note"), [marks[1]]);
  assert.deepEqual(filterAnnotations(annotations, "bookmark"), [marks[0]]);
  assert.deepEqual(filterAnnotations(annotations, "all", true), [deleted]);
  assert.deepEqual(filterAnnotations(annotations, "highlight", true), []);
  assert.deepEqual(filterAnnotations(annotations, "pen", true), []);
});

test("round-trip every mark type, reimport after rename and preserve conflicts", async () => {
  const raw = JSON.stringify(copy);
  assert.deepEqual(await restore(raw, book, hash, []), { additions: copy.annotations, page: 12, conflicts: 0 });
  const other = { ...book, id: crypto.randomUUID(), title: "Renamed" };
  const { additions } = await restore(raw, other, hash, []);
  assert.equal(additions[0].id, marks[0].id);
  additions[0].color = "#000000";
  assert.deepEqual(await restore(raw, other, hash, additions), { additions: [], page: 12, conflicts: 1 });
});

test("reject mismatched books, corrupt geometry, unsupported versions and duplicate IDs", async () => {
  for (const change of [{ sha256: "wrong" }, { version: 2 }, { page: 0 }, { annotations: [...marks, marks[0]] },
    { annotations: [...marks, { ...marks[2], id: crypto.randomUUID(), data: { points: [[0,9]] } }] }])
    await assert.rejects(restore(JSON.stringify({ ...copy, ...change }), book, hash, []));
});

test("focus follows the chosen column, a raster figure, or the tap on a blank page", () => {
  const words = Array.from({ length: 10 }, (_, i) => [.08, .54].map(x =>
    ({ x, y: .4 + .02 * i, w: .38, h: .018 }))).flat();
  assert.ok(regionAt(words, undefined, .3, .5).x < .35);
  assert.ok(regionAt(words, undefined, .7, .5).x > .65);
  const mask = new Uint8Array(40000);
  for (let y = 50; y < 100; y++) mask.fill(1, y * 200 + 30, y * 200 + 90);
  const figure = regionAt([], mask, .25, .32);
  assert.equal(figure.height, .25);
  assert.equal(figure.x, .3);
  assert.equal(regionAt([], undefined, .23, .7).x, .23);
});

test("a second device cannot erase a concurrent edit or overwrite it on retry", () => {
  const base = copy.annotations[1];
  const a = { ...base, updatedAt: "2030-01-01T00:00:01Z", data: { ...base.data, text: "A" } };
  const b = { ...a, data: { ...base.data, text: "B" } };
  const remove = { ...base, deletedAt: "2030-01-01T00:00:02Z", updatedAt: "2030-01-01T00:00:02Z" };
  assert.equal(resolveWrite(base, a, [base.updatedAt]), "write");
  assert.equal(resolveWrite(a, b, [base.updatedAt]), "copy");
  assert.equal(resolveWrite(a, remove, [base.updatedAt]), "rejected");
  assert.equal(resolveWrite(remove, b, [base.updatedAt]), "draft");
  assert.equal(resolveWrite(a, a, [base.updatedAt]), "skip");
  assert.equal(resolveWrite(a, remove, [a.updatedAt]), "write");
});

test("checksum catches valid-looking edits, legacy files still load, tombstones never delete on import", async () => {
  await assert.rejects(restore(JSON.stringify({ ...copy, page: 11 }), book, hash, []));
  const legacy = { format: "bookworm", version: 1, title: book.title, bookId: book.id,
    pageCount: 20, page: 12, sha256: hash, annotations: marks };
  assert.deepEqual((await restore(JSON.stringify(legacy), book, hash, [])).additions, copy.annotations);
  const deleted = { ...marks[0], deletedAt: new Date().toISOString() };
  const raw = JSON.stringify(await backup(book, hash, 2, [deleted]));
  assert.deepEqual(await restore(raw, book, hash, marks), { additions: [], page: 2, conflicts: 1 });
  assert.equal((await restore(raw, book, hash, [])).additions[0].deletedAt, deleted.deletedAt);
  for (const invalid of [[marks[0], marks[0]], [{ ...marks[1], data: { x: 9, y: 1, text: "x" } }]]) {
    await assert.rejects(restore(JSON.stringify(await backup(book, hash, 1, invalid)), book, hash, []));
  }
});

test("reverse selections preserve surrounding text", () => {
  assert.deepEqual(textAnchor("before a b after".split(" ").map(t => ({ t })), 2, 1),
    { prefix: "before", quote: "a b", suffix: "after" });
});

test("editor retains opening revision despite a remote snapshot and equal device clocks", () => {
  const opened = copy.annotations[1];
  const remote = revise(opened, { ...opened, data: { ...opened.data, text: "remote" } });
  const mine = { ...revise(opened, opened), updatedAt: remote.updatedAt };
  assert.notEqual(versionOf(remote), versionOf(mine));
  assert.equal(resolveWrite(remote, mine, [versionOf(opened)]), "copy");
  assert.equal(resolveWrite(remote, revise(opened, null), [versionOf(opened)]), "rejected");
  const removed = revise(remote, null);
  assert.equal(resolveWrite(removed, mine, [versionOf(opened)]), "draft");
  assert.equal(resolveWrite(removed, mine, [versionOf(removed)]), "draft");
  assert.equal(resolveWrite(removed, mine, [versionOf(removed)], true), "write");
  assert.equal(resolveWrite(removed, mine, [versionOf(opened)], true), "rejected");
});

test("a rejected queued deletion schedules reconciliation after overlay removal", async () => {
  const { queue } = setup(async () => "rejected");
  const results = [];
  queue.onSettled = (edit, result) => results.push([queue.pending.has(edit.key), result]);
  queue.add({ key: marks[1].id, value: revise(marks[1], null), bases: [marks[1].createdAt] });
  await tick();
  assert.deepEqual(results, [[false, "rejected"]]);
});

test("page history survives reload, branches after back and keeps recent pages unique", () => {
  const trail = new ReadingTrail(500, 1, null);
  for (const page of [2, 3, 12, 3]) trail.visit(page);
  assert.deepEqual(trail.recent, [3, 12, 2, 1]);
  assert.equal(trail.move(-1), 12);
  const restored = new ReadingTrail(500, 12, JSON.stringify(trail));
  assert.equal(restored.move(1), 3);
  restored.move(-1);
  restored.visit(8);
  assert.equal(restored.move(1), undefined);
  assert.equal(restored.move(-1), 12);
  for (let n = 30; n < 150; n++) restored.visit(n);
  assert.equal(restored.pages.length, 60);
  assert.equal(restored.recent.length, 10);
  assert.equal(restored.current, 149);
});

test("pace is per page and ignores jumps, quick flips and long pauses", () => {
  const trail = new ReadingTrail(20, 5, null);
  trail.sample(1, 1);
  trail.sample(25, 4);
  trail.sample(301, 1);
  trail.sample(30, 1);
  trail.sample(60, 2);
  assert.equal(trail.minutes(20), null);
  trail.sample(180, 1);
  assert.equal(trail.minutes(20), 8);
  assert.equal(trail.minutes(9), 3);
  assert.equal(new ReadingTrail(20, 5, JSON.stringify(trail)).minutes(20), 8);
});

test("a synced page takes precedence over local resume and broken storage is ignored", () => {
  const trail = new ReadingTrail(20, 5, null);
  trail.visit(5, "text");
  trail.setAnchor({ page: 5, block: 4, fraction: .35 });
  const saved = JSON.stringify(trail);
  assert.deepEqual(new ReadingTrail(20, 5, saved).anchor, trail.anchor);
  assert.equal(new ReadingTrail(20, 5, saved).view, "text");
  assert.equal(new ReadingTrail(20, 9, saved).view, "book");
  assert.equal(new ReadingTrail(20, 9, saved).current, 9);
  assert.deepEqual(new ReadingTrail(20, 7, "{").pages, [7]);
  assert.deepEqual(new ReadingTrail(20, 7, '{"count":20,"pages":[0,90],"cursor":0}').pages, [7]);
});
