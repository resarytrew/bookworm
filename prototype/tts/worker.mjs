import * as ort from "./ort.wasm.min.mjs";

ort.env.wasm.numThreads = 1;
const load = async name => {
  const response = await fetch(name);
  if (!response.ok) throw Error(name + " unavailable");
  return response;
};
const [config, dictionary, session] = await Promise.all([
  load("model.json").then(r => r.json()),
  load("lexicon.tsv").then(r => r.text()),
  ort.InferenceSession.create("./model.onnx", { executionProviders: ["wasm"] }),
]);
const lexicon = new Map(dictionary.trim().split(/\r?\n/).map(line => line.split("\t")));
const ids = new Map(config.symbols.map((s, i) => [s, i]));
const symbol = phone => phone.replace(/^[ˈˌ]/, "");
const isPhone = phone => ids.get(symbol(phone)) >= ids.get("p");
const digits = "zero one two three four five six seven eight nine".split(" ");

function encode(text, unknown) {
  const chunks = [];
  let phones = [];
  function flush() {
    if (phones.some(isPhone)) {
      chunks.push(["<bos>", ...phones, "<eos>"]);
    }
    phones = [];
  }
  const clean = text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
    .replace(/[’‘]/g, "'").replace(/[“”]/g, '"').replace(/–/g, "—")
    .replace(/\d/g, d => " " + digits[d] + " ");
  for (const part of clean.match(/[a-z]+(?:'[a-z]+)*|[.,?!;:()"—…]/g) || []) {
    if (!/[a-z]/.test(part)) {
      if (phones.at(-1) !== part) phones.push(part);
      if (phones.length >= 175) flush();
      continue;
    }
    let entry = lexicon.get(part);
    if (!entry) {
      unknown.add(part);
      entry = [...part.replaceAll("'", "")].map(c => c === "a" ? "ˈeɪ" : lexicon.get(c)).join(" ");
    }
    const word = entry.split(" ");
    if (word.length > 170) throw Error("Слишком длинное слово");
    if (phones.length + word.length >= 175) flush();
    if (phones.length && isPhone(phones.at(-1))) phones.push("<sp>");
    phones.push(...word);
  }
  flush();
  return chunks;
}

const scalar = value => new ort.Tensor("float32", Float32Array.of(value), [1]);
const ints = (values, shape) => new ort.Tensor("int64", BigInt64Array.from(values, BigInt), shape);
self.onmessage = async ({ data: { text, voice, speed } }) => {
  try {
    const unknown = new Set();
    const pieces = [...new Intl.Segmenter("en", { granularity: "sentence" }).segment(text)]
      .flatMap(s => encode(s.segment, unknown));
    if (!pieces.length) throw Error("Введите английский текст");
    for (const [i, phones] of pieces.entries()) {
      const start = performance.now();
      const shape = [1, phones.length];
      const tokens = phones.map(p => ids.get(symbol(p)));
      const stress = phones.map(p => p.startsWith("ˈ") ? 1 : p.startsWith("ˌ") ? 2 : 0);
      const { audio } = await session.run({
        tokens: ints(tokens, shape), stress: ints(stress, shape), voice: ints([voice], [1]),
        speed: scalar(speed), pitch_shift: scalar(0), pitch_range: scalar(1),
      });
      const samples = audio.data.slice();
      let peak = 0;
      for (const sample of samples) peak = Math.max(peak, Math.abs(sample));
      if (!Number.isFinite(peak) || !peak) throw Error("Ошибка генерации звука");
      for (let j = 0; j < samples.length; j++) samples[j] *= 0.92 / peak;
      self.postMessage({ samples, ms: performance.now() - start, index: i + 1,
        total: pieces.length, unknown: [...unknown] }, [samples.buffer]);
    }
  } catch (error) {
    self.postMessage({ error: error.message });
  }
};
self.postMessage({ ready: config.sample_rate });
