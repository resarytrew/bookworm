// Usage: node tests/release-privacy.mjs archive.zip [--disabled]
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname } from "node:path";
import { unzipSync, strFromU8 } from "fflate";
import { chromium, firefox } from "playwright-core";

const privateEdition = process.argv.includes("--private");
const disabled = privateEdition || process.argv.includes("--disabled");
const files = new Map();
for (const [name, data] of Object.entries(unzipSync(await readFile(process.argv[2])))) {
  const path = name.replace(/^\.\//, "");
  if (path.endsWith("/") || !path) continue;
  assert.doesNotMatch(path, /(^\/|\\|(?:^|\/)\.|\.(?:map|env|pem|key|sqlite|log|bak|pfx|sql)$)/i);
  assert.ok(!files.has(path));
  files.set(path, data);
}
const sw = strFromU8(files.get("sw.js"));
const assets = JSON.parse(sw.match(/const assets = (.*);/)[1]);
const allowed = new Set(["index.html", "read/index.html", "sw.js", "icon.svg", "third-party-notices.txt",
  "library.png", "bookworm-demo.mp4", "404.html", "404/index.html", "_not-found/index.html",
  "read/__next.read/__PAGE__.txt", "_not-found/__next._not-found/__PAGE__.txt", "ocr/worker.min.js.LICENSE.txt"]);
if (privateEdition) {
  allowed.add("_headers");
  assert.match(strFromU8(files.get("_headers")), /^\/sw\.js\n  Content-Security-Policy: default-src 'none'; script-src 'self'; connect-src 'self'\n/);
  assert.match(sw, /const privateBuild = "true"/);
}
// Read-aloud files ship in every edition and are cached only on first use.
for (const name of ["LICENSE", "LICENSE.cmudict", "lexicon.tsv", "model.json", "model.onnx",
  "ort.wasm.min.mjs", "ort-wasm-simd-threaded.mjs", "ort-wasm-simd-threaded.wasm", "worker.mjs"]) {
  const path = "tts/v1/" + name;
  assert.ok(files.get(path)?.length, path);
  assert.ok(!assets.includes(path), path);
  allowed.add(path);
}
for (const asset of assets) {
  const file = !asset || asset.endsWith("/") ? asset + "index.html" : asset;
  assert.ok(files.get(file)?.length, file);
  allowed.add(file);
}
for (const [path, data] of files) {
  assert.ok(allowed.has(path) || /^(?:pdfjs|ocr)\/(?:\w+\/)?LICENSE[\w]*$/.test(path) || /^_next\/static\/media\/icon\.[\w-]+\.svg$/.test(path) || /^(?:(?:read|_not-found|404)\/)?(?:index|__next[\w.-]+)\.txt$/.test(path) ||
    /^_next\/static\/[\w-]+\/[\w.-]+\.json$/.test(path), path);
  if (privateEdition) assert.doesNotMatch(Buffer.from(data).toString("latin1"), /firestore|openlibrary\.org|api\.github\.com/i, path);
  if (/\.(?:html|m?js|txt|json)$/.test(path)) {
    const text = strFromU8(data);
    if (/\.m?js$/.test(path)) {
      assert.doesNotMatch(text, /firestore\.googleapis\.com|bookworm-sync-4ffc308|cleardot\.gif/, path);
      if (privateEdition) assert.doesNotMatch(text, /openlibrary\.org|api\.github\.com|\/api\/(?:sync-key|books|zlibrary)|opds-spec\.org|127\.0\.0\.1:8080/, path);
    }
    assert.doesNotMatch(text, /-----BEGIN [A-Z ]*PRIVATE KEY-----|(?:ghp_|github_pat_)[a-zA-Z0-9_]{30,}|postgres(?:ql)?:\/\/[^\s/]+:[^\s/]+@|[A-Z]:\\+Users\\+/i, path);
  }
}

const types = { ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css",
  ".html": "text/html", ".webmanifest": "application/manifest+json", ".txt": "text/x-component" };
const server = createServer((req, res) => {
  const path = new URL(req.url, "http://localhost").pathname.slice(1);
  const file = !path || path.endsWith("/") ? path + "index.html" : path;
  const data = files.get(file);
  if (!data) return res.writeHead(404).end();
  if (privateEdition && file === "sw.js") {
    for (const line of strFromU8(files.get("_headers")).trim().split("\n").slice(1)) {
      const [name, value] = line.trim().split(": ");
      res.setHeader(name, value);
    }
  }
  res.writeHead(200, { "Content-Type": types[extname(file)] ?? "application/octet-stream" }).end(data);
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const origin = "http://127.0.0.1:" + server.address().port;
const browser = process.argv.includes("--firefox") ? await firefox.launch() : await chromium.launch({ channel: "chrome", args: [
  "--enable-unsafe-swiftshader", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1",
] });
try {
  const context = await browser.newContext({ locale: "en-US", viewport: { width: 412, height: 860 }, hasTouch: true });
  const external = [];
  context.on("request", req => {
    const url = new URL(req.url());
    if (/^https?:$/.test(url.protocol) && url.origin !== origin) external.push(url.origin);
  });
  await context.addInitScript(off => {
    if (off) localStorage.setItem("bookworm.releases.v2:", JSON.stringify({ auto: true }));
    window.probes = 0;
    new MutationObserver(records => {
      for (const record of records) for (const node of record.addedNodes) {
        // No inline frame should start before the user requests a check, regardless of host.
        if (node instanceof HTMLIFrameElement && node.hasAttribute("srcdoc")) window.probes++;
      }
    }).observe(document, { childList: true, subtree: true });
  }, disabled);
  const page = await context.newPage();
  await page.goto(origin + "/?private=test");
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  await page.getByRole("button", { name: "About Bookworm" }).click();
  await page.getByText("Bookworm is ready for offline use").waitFor();
  const toggle = page.getByRole("checkbox", { name: "Check automatically" });
  assert.equal(await toggle.count(), disabled ? 0 : 1);
  if (!disabled) assert.ok(!await toggle.isChecked());
  assert.equal(await page.getByRole("button", { name: "Check for updates" }).count(), disabled ? 0 : 1);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await page.getByText("What’s new").click();
  await page.getByText("Privacy", { exact: true }).waitFor();
  if (privateEdition) await page.getByText("Bookworm Private", { exact: true }).waitFor();
  assert.equal(await page.evaluate(() => window.probes), 0);
  assert.deepEqual(external, []);
  const keys = await page.evaluate(async () => {
    const cache = await caches.open((await caches.keys()).find(k => k.startsWith("bookworm-shell:")));
    return (await cache.keys()).map(req => req.url);
  });
  assert.deepEqual(keys.sort(), assets.map(asset => origin + "/" + asset).sort());
  assert.equal(await page.getByRole("button", { name: "Sync devices", exact: true }).count(), 0);
  await page.keyboard.press("Escape");
  const click = name => page.getByRole("button", { name, exact: true }).click();
  await click("Add sample book");
  await page.getByRole("button", { name: "Open book", exact: true }).waitFor();
  await page.evaluate(() => localStorage.setItem("unrelated", "keep"));
  await click("About Bookworm");
  await page.getByText("Manage data deletion").click();
  const wipe = "Erase all Bookworm libraries on this device";
  page.once("dialog", d => d.dismiss());
  await click(wipe);
  assert.ok(await page.getByText("Manage data deletion").isVisible());
  page.once("dialog", d => d.accept("DELETE"));
  await Promise.all([page.waitForEvent("load"), click(wipe)]);
  await page.getByRole("button", { name: "Add sample book", exact: true }).waitFor();
  assert.equal(await page.evaluate(() => localStorage.getItem("unrelated")), "keep");
  assert.deepEqual(external, []);
  console.log(process.argv[2], files.size, "files,", keys.length, "cache entries, no external requests on startup or About");
} finally {
  await browser.close();
  server.close();
}
