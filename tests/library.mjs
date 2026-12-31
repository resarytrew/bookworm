// Run against the static export with disposable browser profiles.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright-core";
import { zipSync } from "fflate";

const base = "http://localhost/bookworm/";
const browser = await chromium.launch({ channel: "chrome", args: ["--enable-unsafe-swiftshader"] });
const errors = [];
const password = "Library test password";
const mime = { js: "text/javascript", mjs: "text/javascript", css: "text/css", html: "text/html",
  txt: "text/x-component", wasm: "application/wasm", woff2: "font/woff2", webp: "image/webp", png: "image/png" };
async function profile() {
  const page = await browser.newPage({ viewport: { width: 940, height: 680 }, reducedMotion: "reduce" });
  page.setDefaultTimeout(20000);
  page.on("pageerror", e => { errors.push(e.message); console.error(e.message); });
  await page.route("**/*", async route => {
    const url = route.request().url().split("?")[0];
    if (!url.startsWith(base)) return route.abort();
    const path = url.slice(base.length) + (url.endsWith("/") ? "index.html" : "");
    const body = await readFile("site/out/" + path).catch(() => null);
    return route.fulfill(body ? { body, contentType: mime[path.split(".").at(-1)] || "application/octet-stream" } : { status: 404 });
  });
  await page.goto(base);
  await page.getByText("Add sample book").waitFor();
  return page;
}
const button = (page, name) => page.getByRole("button", { name, exact: true });
async function snapshot(page) {
  return page.evaluate(async () => {
    const db = await new Promise(resolve => {
      const r = indexedDB.open("bookworm-library");
      r.onsuccess = () => resolve(r.result);
    });
    const data = {};
    for (const key of ["books", "files", "marks", "history"]) {
      data[key] = await new Promise(resolve => {
        const r = db.transaction(key).objectStore(key).getAll();
        r.onsuccess = () => resolve(r.result);
      });
    }
    data.files = await Promise.all(data.files.map(async file => Array.from(new Uint8Array(await file.arrayBuffer()))));
    data.books.sort((a,b) => a.title.localeCompare(b.title));
    data.prefs = JSON.parse(localStorage.getItem("bookworm.preferences." + data.books[0]?.id) ?? "{}");
    db.close();
    return data;
  });
}

try {
  const source = await profile();
  const png = Buffer.from(await source.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 480; c.height = 640;
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#ddd"; ctx.fillRect(0,0,480,640);
    ctx.fillStyle = "#e31a36"; ctx.fillRect(210,240,70,150);
    return c.toDataURL().split(",")[1];
  }), "base64");
  const scan = { name: "A.cbz", mimeType: "application/zip", buffer: Buffer.from(zipSync({ "1.png": png, "2.png": png })) };
  const text = { name: "B.txt", mimeType: "text/plain", buffer: Buffer.from("A chapter\n".repeat(80)) };
  const input = source.locator("input[type=file]").first();
  await source.evaluate(() => {
    navigator.storage.estimate = async () => ({ quota: 10000000, usage: 9999999 });
  });
  await input.setInputFiles(scan);
  await source.getByText(/enough browser storage/).waitFor();
  await button(source, "Done").click();
  assert.equal((await snapshot(source)).books.length, 0);
  await source.evaluate(() => { delete navigator.storage.estimate; });

  // A declared total over 1 GiB must fail before loading any page.
  const oversized = Buffer.from(scan.buffer);
  const dir = oversized.indexOf(Buffer.from([0x50, 0x4b, 1, 2]));
  assert.ok(dir > 0);
  oversized.writeUInt32LE(1024 ** 3, dir + 24);
  await input.setInputFiles({ ...scan, buffer: oversized });
  await source.getByText(/expanded archive is too large/).waitFor();
  await button(source, "Done").click();
  assert.equal((await snapshot(source)).books.length, 0);
  console.log("Storage preflight and expanded ZIP limit passed");
  await source.locator("input[type=file]").first().setInputFiles([
    text, { ...text, name: "Renamed.txt" }, { ...text, name: "empty.txt", buffer: Buffer.alloc(0) }, scan,
  ]);
  await source.getByText("Added 2 · Duplicates 1 · Skipped 1").waitFor();
  await button(source, "Done").click();
  console.log("Import continued after duplicate and empty file");
  await button(source, "Open book").click();
  await button(source, "Lighting and settings").click();
  await button(source, "Reading").click();
  await source.getByRole("switch", { name: "Enhance scans" }).click();
  await source.locator('input[type=color]').evaluate(input => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, "#c4ead2");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await source.keyboard.press("Escape");
  await source.keyboard.press("d");
  const sheet = source.getByRole("dialog").locator("canvas");
  await sheet.waitFor();
  await source.waitForFunction(() => {
    const c = document.querySelector("dialog canvas");
    if (!c || !c.width) return false;
    const color = x => [...c.getContext("2d").getImageData(c.width*x,c.height*.5,1,1).data].slice(0,3).join();
    return color(.5) === "227,26,54" && color(.25) === "196,234,210";
  });
  console.log("Scan background changed, illustration preserved");
  await source.goto(base);
  await source.getByText(/Open book|Continue reading/).first().waitFor();
  await source.evaluate(async () => {
    const db = await new Promise(resolve => {
      const r = indexedDB.open("bookworm-library");
      r.onsuccess = () => resolve(r.result);
    });
    const tx = db.transaction(["books", "marks", "history"], "readwrite");
    const req = tx.objectStore("books").getAll();
    req.onsuccess = () => {
      const book = req.result.find(b => b.title === "A");
      book.lastPage = 2; book.shelf = "Scans";
      book.publication = { publisher: "North" };
      book.catalogHistory = [{ date: new Date().toISOString(), source: "/books/OL12M",
        fields: [{ key: "publisher", before: "", after: "North" }] }];
      book.series = "Atlas"; book.seriesIndex = 2;
      book.collections = ["References"]; book.tags = ["Maps"]; book.genres = ["Travel"];
      tx.objectStore("books").put(book, book.id);
      const note = { id: crypto.randomUUID(), createdAt: new Date().toISOString(), type: "note", page: 2,
        color: "#ee9922", data: { x: .5, y: .5, text: "Current note" } };
      tx.objectStore("marks").put(note, [book.id, note.id]);
      tx.objectStore("history").put({ ...note, data: { ...note.data, text: "Past note" } }, [book.id, note.id, crypto.randomUUID()]);
    };
    await new Promise((ok, fail) => { tx.oncomplete = ok; tx.onabort = fail; });
    db.close();
  });
  await source.reload();
  await button(source, "List view").click();
  await button(source, "Edit · A").click();
  await source.getByRole("button", { name: /^Book formats/ }).click();
  const dialog = source.getByRole("dialog");
  await dialog.getByText("Link a book from the shelf").click();
  await dialog.getByRole("button", { name: /^B .*TXT/ }).click();
  await dialog.getByRole("radio", { name: /^TXT/, checked: true }).waitFor();
  const original = await snapshot(source);
  assert.deepEqual(original.books[0].linkedHashes, [original.books[1].sha256]);
  assert.equal(original.books[0].preferredHash, original.books[1].sha256);
  await dialog.locator("input[type=file]").setInputFiles({ ...text, buffer: Buffer.from("New text") });
  await dialog.getByText("This format is already on the book card.").waitFor();
  assert.equal((await snapshot(source)).books.length, 2);
  await source.keyboard.press("Escape");
  assert.equal(await source.locator("li .text-lg").count(), 1);
  await source.locator("li .text-lg").click();
  await source.waitForURL("**/read/?id=" + original.books[1].id);
  await source.goto(base);
  await button(source, "Book formats").click();
  await dialog.getByRole("radio", { name: /^CBZ/ }).click();
  await dialog.getByRole("radio", { name: /^CBZ/, checked: true }).waitFor();
  await source.keyboard.press("Escape");
  await source.getByRole("button", { name: /^(Open book|Continue reading)$/ }).click();
  await source.waitForURL("**/read/?id=" + original.books[0].id);
  await source.goto(base);
  await button(source, "Book formats").click();
  await dialog.getByRole("radio", { name: /^TXT/ }).click();
  await dialog.getByRole("radio", { name: /^TXT/, checked: true }).waitFor();
  await source.keyboard.press("Escape");
  console.log("Linked formats, rejected duplicate and opened each file");
  await source.setViewportSize({ width: 320, height: 640 });
  await source.locator(".case-toggle").waitFor();
  assert.ok(await source.locator(".library-tools").evaluate(el => el.scrollWidth <= el.clientWidth));
  await button(source, "Library backup").click();
  await source.getByLabel("Archive password").fill(password);
  await source.getByLabel("Confirm password").fill(password);
  const waiting = source.waitForEvent("download");
  await button(source, "Download archive").click();
  const download = await waiting;
  const file = await download.path();
  assert.ok(!(await readFile(file)).includes("Current note"));
  const dest = await profile();
  for (let i = 0; i < 2; i++) {
    await button(dest, "Library backup").click();
    await button(dest, "Restore").click();
    await dest.getByLabel("Bookworm archive").setInputFiles(file);
    if (!i) {
      await dest.getByLabel("Archive password").fill("bad");
      await button(dest, "Verify archive").click();
      await dest.getByRole("alert").waitFor();
      assert.equal((await snapshot(dest)).books.length, 0);
    }
    await dest.getByLabel("Archive password").fill(password);
    await button(dest, "Verify archive").click();
    await button(dest, "Restore library").click();
    await button(dest, "Done").click();
    const after = await snapshot(dest);
    assert.deepEqual(after.files.sort(), original.files.sort());
    assert.equal(after.books.length, 2);
    assert.equal(after.books[0].lastPage, 2);
    assert.equal(after.books[0].shelf, "Scans");
    for (const key of ["collections", "series", "seriesIndex", "genres", "tags", "publication", "catalogHistory", "format", "preferredHash", "linkedHashes"])
      assert.deepEqual(after.books[0][key], original.books[0][key]);
    assert.equal(after.prefs.scanBackground, "#c4ead2");
    assert.equal(after.marks.length, 1);
    assert.equal(after.marks[0].data.text, "Current note");
    assert.equal(after.history.length, 1);
    assert.equal(after.history[0].data.text, "Past note");
  }
  console.log("Encrypted export, wrong password, restore and repeat restore passed");
  await button(dest, "Book formats").click();
  await button(dest, "Detach TXT").click();
  await button(dest, "Detach TXT").waitFor({ state: "detached" });
  await dest.keyboard.press("Escape");
  await button(dest, "List view").click();
  assert.equal(await dest.locator("li .text-lg").count(), 2);
  const separated = await snapshot(dest);
  assert.equal(separated.books[0].lastPage, 2);
  assert.equal(separated.marks.length, 1);
  assert.equal(separated.books[0].preferredHash, undefined);
  await button(dest, "Edit · A").click();
  await dest.getByRole("button", { name: /^Book formats/ }).click();
  const fb2 = "<FictionBook><body><section><p>One chapter</p></section></body></FictionBook>";
  await dest.getByRole("dialog").locator("input[type=file]").setInputFiles({
    name: "Other.fb2", mimeType: "application/xml", buffer: Buffer.from(fb2),
  });
  await dest.getByRole("radio", { name: /^FB2/, checked: true }).waitFor();
  await dest.setViewportSize({ width: 320, height: 640 });
  assert.ok(await dest.getByRole("dialog").evaluate(el => el.scrollWidth <= el.clientWidth));
  console.log("Detached, added local FB2 and verified narrow layout");

  await dest.keyboard.press("Escape");
  await dest.goto(base);
  await dest.evaluate(async () => {
    const db = await new Promise(resolve => {
      const request = indexedDB.open("bookworm-library");
      request.onsuccess = () => resolve(request.result);
    });
    const book = await new Promise(resolve => {
      const request = db.transaction("books").objectStore("books").getAll();
      request.onsuccess = () => resolve(request.result.find(item => item.title === "A"));
    });
    const mark = { id: crypto.randomUUID(), createdAt: new Date().toISOString(), type: "highlight", page: 3,
      color: "#8fd98a", data: { quote: "Filter highlight" } };
    const tx = db.transaction("marks", "readwrite");
    tx.objectStore("marks").put(mark, [book.id, mark.id]);
    await new Promise((ok, fail) => { tx.oncomplete = ok; tx.onabort = fail; });
    db.close();
  });
  await dest.reload();
  await button(dest, "All annotations").click();
  const annotations = dest.getByRole("dialog");
  const type = annotations.getByLabel("Annotation type");
  await annotations.getByText("Current note").waitFor();
  await annotations.getByText("Filter highlight").waitFor();
  await type.selectOption("highlight");
  await annotations.getByText("Filter highlight").waitFor();
  assert.equal(await annotations.getByText("Current note").count(), 0);
  await type.selectOption("note");
  await annotations.getByText("Current note").waitFor();
  assert.equal(await annotations.getByText("Filter highlight").count(), 0);
  console.log("All annotations can be filtered by type");

  const catalog = await profile();
  let feeds = 0;
  await catalog.route("https://books.test/**", route => {
    const path = new URL(route.request().url()).pathname;
    const headers = { "access-control-allow-origin": "*" };
    if (path === "/feed") {
      feeds++;
      return route.fulfill({ headers, json: { publications: [{
        metadata: { title: "Dawn", identifier: "urn:sample:one" },
        links: ["fb2", "txt"].map(ext => ({ rel: "http://opds-spec.org/acquisition", href: "/book." + ext + "?v=" + feeds })),
      }] } });
    }
    if (path === "/book.txt") assert.ok(route.request().url().endsWith("?v=2"));
    return route.fulfill({ headers, body: path === "/book.fb2" ? fb2 : "Second format" });
  });
  await button(catalog, "Sources").click();
  await catalog.getByLabel("Catalog URL").fill("https://books.test/feed");
  await button(catalog, "Connect").click();
  await catalog.getByRole("checkbox").click();
  await button(catalog, "Add · 1").click();
  await button(catalog, "Edit cover and title").click();
  await catalog.getByRole("button", { name: /^Book formats/ }).click();
  await button(catalog, "Add TXT").click();
  await catalog.getByRole("radio", { name: /^TXT/, checked: true }).waitFor();
  assert.equal(feeds, 2);
  assert.equal((await snapshot(catalog)).books.length, 2);
  console.log("Loaded an alternative OPDS format with a refreshed download URL");
  const calibre = await profile();
  await calibre.evaluate(async contents => {
    const root = await navigator.storage.getDirectory();
    const folder = await root.getDirectoryHandle("Calibre", { create: true });
    const dir = await folder.getDirectoryHandle("Dawn", { create: true });
    for (const [name, data] of Object.entries(contents)) {
      const file = await dir.getFileHandle(name, { create: true });
      const stream = await file.createWritable();
      await stream.write(data);
      await stream.close();
    }
    window.showDirectoryPicker = async () => folder;
  }, { "metadata.opf": "<package><metadata><title>Dawn</title></metadata></package>",
    "Dawn.fb2": fb2, "Dawn.txt": "Calibre sample" });
  await button(calibre, "Sources").click();
  await button(calibre, "Calibre folder").click();
  await calibre.getByRole("checkbox").click();
  await button(calibre, "Add · 1").click();
  await button(calibre, "Edit cover and title").click();
  await calibre.getByRole("button", { name: /^Book formats/ }).click();
  await calibre.getByRole("button", { name: /^Add TXT/ }).click();
  await calibre.getByRole("radio", { name: /^TXT/, checked: true }).waitFor();
  assert.equal((await snapshot(calibre)).books.length, 2);
  console.log("Linked a second format from a Calibre folder");
  assert.deepEqual(errors, []);
} finally { await browser.close(); }
