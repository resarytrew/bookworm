import { mkdir, readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { basename } from "node:path";

const revision = "fdc1245c29917d7fc71192ebf7103370ca2a3195";
const files = {
  "onnx/model.onnx": "2c84805b5982956c35f26095d3649449bbff40f4c6a018bc1e02354c716a7adf",
  "onnx/model.json": "b9dead564033c20ecddb0effcc34a1b6c0f1d272a8593cb9fa8b4463beb1a801",
  "phonemizer/lexicon.tsv": "3fc930345c6b3cabc533981c4b212fa309eec83913fcdbd42919338270d64b06",
  "LICENSE": "cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30",
  "phonemizer/LICENSE.cmudict": "bd4ce8e44170a5f9f481310ca85c51de3c4f851a65e679b40e603b143bd3542a",
};

export async function prepareAssets(directory) {
  const routes = new Map();
  await mkdir(directory, { recursive: true });
  for (const [path, hash] of Object.entries(files)) {
    const file = directory + "/" + basename(path);
    const valid = bytes => createHash("sha256").update(bytes).digest("hex") === hash;
    const local = await readFile(file).catch(() => null);
    if (!local || !valid(local)) {
      console.log("Downloading", path);
      const response = await fetch(`https://huggingface.co/oddadmix/tiny-voca-english/resolve/${revision}/${path}`);
      if (!response.ok) throw Error(response.statusText);
      const bytes = Buffer.from(await response.arrayBuffer());
      if (!valid(bytes)) throw Error("Checksum mismatch for " + path);
      await writeFile(file, bytes);
    }
    routes.set("/" + basename(path), file);
  }

  return routes;
}
