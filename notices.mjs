import { readFileSync, readdirSync, writeFileSync } from "node:fs";

const read = path => readFileSync(path, "utf8").replace(/\r\n?/g, "\n").replace(/[ \t]+$/gm, "").trim();
const manifest = JSON.parse(read("package.json"));
const lock = JSON.parse(read("package-lock.json"));
const lines = [
  "Bookworm — Third-party notices",
  "Generated with npm run notices from the installed direct dependencies.",
  "Versions and declared licenses follow package-lock.json.",
  "The PDF.js resources below are copied by pdf-assets.mjs.",
];
const texts = new Map();
function include(source, path) {
  const text = read(path);
  if (!texts.has(text)) texts.set(text, []);
  texts.get(text).push(source);
}

for (const group of ["dependencies", "devDependencies"]) {
  lines.push("", group === "dependencies" ? "Direct dependencies" : "Development tools and types", "");
  for (const name of Object.keys(manifest[group]).sort()) {
    const dir = "node_modules/" + name;
    const { version, license } = lock.packages[dir];
    if (JSON.parse(read(dir + "/package.json")).version !== version || !license)
      throw new Error("Check installation and license for " + name);
    const label = name + "@" + version;
    lines.push(label + " — " + license);
    const files = readdirSync(dir).filter(file => /^(license|notice)(\.md|\.txt)?$/i.test(file)).sort();
    for (const file of files) include(label + "/" + file, dir + "/" + file);
    if (!files.length) {
      lines.push("  Package metadata: https://www.npmjs.com/package/" + name + "/v/" + version);
      if (license === "Apache-2.0") include(label + " (Apache-2.0)", "node_modules/pdfjs-dist/LICENSE");
    }
  }
}

include("onnxruntime-web", "prototype/tts/LICENSE.onnxruntime");
lines.push("", "Tiny Voca English (Apache-2.0) and CMUdict notices: tts/v1/LICENSE and tts/v1/LICENSE.cmudict");
for (const dir of ["cmaps", "standard_fonts", "wasm"]) {
  const path = "pdfjs-dist/" + dir;
  for (const file of readdirSync("node_modules/" + path).sort()) {
    if (file.startsWith("LICENSE")) include(path + "/" + file, "node_modules/" + path + "/" + file);
  }
}
for (const [text, sources] of texts) lines.push("", "=".repeat(72), ...sources, "", text);
writeFileSync("public/third-party-notices.txt", lines.join("\n") + "\n");
