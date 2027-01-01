import { paragraphs, type Word } from "./pdf";
import type { PageStore } from "./pageStore";

export type Spoken = { page: number; from: number; to: number };
type Sentence = Spoken & { text: string };

export function sentences(words: Word[], page: number): Sentence[] {
  const segmenter = new Intl.Segmenter("en", { granularity: "sentence" });
  const result: Sentence[] = [];
  for (const { text, spans } of paragraphs(words)) {
    let cursor = 0;
    for (const { segment, index } of segmenter.segment(text)) {
      const end = index + segment.length;
      while (cursor < spans.length && spans[cursor].end <= index) cursor++;
      const first = spans[cursor];
      const latin = segment.match(/[a-z]+/gi) ?? [];
      if (!first || !latin.some(word => word.length >= 2) ||
        /^\s*[IVXLCDM\s.\-–—:()]+$/.test(segment) ||
        (segment.match(/[а-яё]/gi)?.length ?? 0) > latin.join("").length) continue;
      while (cursor + 1 < spans.length && spans[cursor + 1].start < end) cursor++;
      result.push({ page, from: first.index, to: spans[cursor].index, text: segment.trim() });
    }
  }
  return result;
}

// One request at a time. The worker can split a long sentence into several
// waveforms, but the reader keeps the same highlight for all of them.
export class Narration {
  private audio = new AudioContext();
  private worker: Worker;
  private rate = 0;
  private failed = false;
  private cancel?: () => void;
  private closed = false;
  private source?: AudioBufferSourceNode;
  private ready: Promise<void>;

  constructor(path: string, readonly voice: number, readonly speed: number) {
    try {
      this.worker = new Worker(path + "/tts/v1/worker.mjs", { type: "module" });
    } catch (error) {
      void this.audio.close();
      throw error;
    }
    this.ready = new Promise<void>((resolve, reject) => {
      this.cancel = reject;
      this.worker.onerror = () => { this.failed = true; this.cancel?.(); };
      this.worker.onmessage = ({ data }) => {
        this.rate = data.ready;
        resolve();
      };
    });
  }

  pause() { return this.audio.suspend(); }
  resume() { return this.audio.resume(); }

  close() {
    if (this.closed) return;
    this.closed = true;
    this.cancel?.();
    this.source?.stop();
    this.worker.terminate();
    void this.audio.close();
  }

  private synthesize(text: string) {
    return new Promise<AudioBuffer>((resolve, reject) => {
      if (this.closed || this.failed) return reject();
      this.cancel = reject;
      const parts: Float32Array[] = [];
      this.worker.onmessage = ({ data }) => {
        if (data.error) return reject();
        parts.push(data.samples);
        if (data.index !== data.total) return;
        const length = parts.reduce((n, part) => n + part.length, 0);
        const buffer = this.audio.createBuffer(1, length, this.rate);
        let offset = 0;
        for (const part of parts) {
          buffer.getChannelData(0).set(part, offset);
          offset += part.length;
        }
        resolve(buffer);
      };
      this.worker.postMessage({ text, voice: this.voice, speed: this.speed });
    });
  }

  private play(buffer: AudioBuffer) {
    const node = this.source = this.audio.createBufferSource();
    node.buffer = buffer;
    node.connect(this.audio.destination);
    const done = new Promise<void>(resolve => { node.onended = () => resolve(); });
    node.start();
    return done;
  }

  async read(store: PageStore, start: number, show: (line: Spoken) => Promise<void>, from = 0) {
    await Promise.all([this.ready, this.resume()]);
    let previous = Promise.resolve();
    let spoken = false;
    for (let page = start; page <= store.count && !this.closed; page++) {
      const words = await store.getWords(page);
      if (this.closed) return;
      for (const line of sentences(words, page)) {
        if (page === start && line.to < from) continue;
        // Only retain the playing sentence and one sentence of lookahead.
        const [buffer] = await Promise.all([this.synthesize(line.text), previous]);
        if (this.closed) return;
        await show(line);
        if (this.closed) return;
        spoken = true;
        previous = this.play(buffer);
      }
    }
    await previous;
    return spoken;
  }
}
