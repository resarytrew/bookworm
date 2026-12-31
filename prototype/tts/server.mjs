import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname } from "node:path";
import { prepareAssets } from "./assets.mjs";

const routes = await prepareAssets("assets");
for (const name of ["ort.wasm.min.mjs", "ort-wasm-simd-threaded.mjs", "ort-wasm-simd-threaded.wasm"]) {
  routes.set("/" + name, "node_modules/onnxruntime-web/dist/" + name);
}
routes.set("/", "index.html");
for (const file of ["app.mjs", "worker.mjs", "style.css"]) routes.set("/" + file, file);
const types = { ".html": "text/html", ".css": "text/css", ".mjs": "text/javascript", ".wasm": "application/wasm" };
const port = Number(process.env.PORT || 4178);
createServer(async (req, res) => {
  const path = routes.get(req.url);
  if (!path) return res.writeHead(404).end();
  try {
    const bytes = await readFile(path);
    res.writeHead(200, {
      "Content-Type": types[extname(path)] || "application/octet-stream",
      "Content-Security-Policy": "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; media-src blob:",
      "Cache-Control": "no-cache",
    }).end(bytes);
  } catch {
    res.writeHead(500).end();
  }
}).listen(port, "127.0.0.1", () => console.log("http://127.0.0.1:" + port));
