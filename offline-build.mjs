// Include lazy reader, PDF and cloud chunks even if no book was opened during installation.
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const pages = process.argv.includes("--pages");
const output = pages ? "site/out" : "public";
const next = pages ? "site/.next" : ".next";
const build = readFileSync(join(next, "BUILD_ID"), "utf8").trim();
function files(root, extensions) {
  return readdirSync(root, { recursive: true }).filter(p => extensions.test(p))
    .map(p => p.replaceAll("\\", "/")).sort();
}
const assets = [
  "", pages ? "read/" : "read", "manifest.webmanifest", "bookworm-192.png", "bookworm-512.png",
  "binding.webp", "cabinet.webp", "study.webp", "walnut.png", "morning.webp", "morning.glb", "morning.hdr", "morning-light.jpg",
  "demo.pdf", "demo-en.pdf",
  "fir.webp", "bauble.webp", "star.webp", "gift.webp",
  ...files(join(output, "ocr"), /\.(js|gz)$/).map(p => "ocr/" + p),
  ...files(join(output, "pdfjs"), /\.(bcmap|pfb|ttf|wasm|m?js)$/).map(p => "pdfjs/" + p),
  ...files(pages ? "site/out/_next/static" : ".next/static", /\.(js|css|woff2?|wasm)$/)
    .map(p => "_next/static/" + p),
];
const worker = readFileSync("offline-worker.js", "utf8")
  .replace('"PRIVATE_EDITION"', JSON.stringify(String(pages && process.env.BOOKWORM_PRIVATE === "true")))
  .replace('"BUILD_ID"', JSON.stringify(build))
  .replace('["ASSETS"]', JSON.stringify(assets));
writeFileSync(join(output, "sw.js"), worker);
if (pages && process.env.BOOKWORM_PRIVATE === "true") {
  const base = process.env.BOOKWORM_BASE_PATH ?? "";
  if (!/^(?:\/[a-zA-Z0-9._-]+)*$/.test(base)) throw Error("Invalid base path");
  writeFileSync(join(output, "_headers"), base + "/sw.js\n  Content-Security-Policy: default-src 'none'; script-src 'self'; connect-src 'self'\n  Referrer-Policy: no-referrer\n");
}
console.log("Offline files:", assets.length);
