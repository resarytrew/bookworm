import { cpSync, mkdirSync } from "node:fs";
import { prepareAssets } from "./prototype/tts/assets.mjs";

// Keep the standalone test player and the reader on the same model and frontend.
const folder = "public/tts/v1/";
mkdirSync(folder, { recursive: true });
for (const [name, file] of await prepareAssets("prototype/tts/assets")) {
  cpSync(file, folder + name.slice(1));
}
cpSync("prototype/tts/worker.mjs", folder + "worker.mjs");
for (const file of ["ort.wasm.min.mjs", "ort-wasm-simd-threaded.mjs", "ort-wasm-simd-threaded.wasm"]) {
  cpSync("node_modules/onnxruntime-web/dist/" + file, folder + file);
}
