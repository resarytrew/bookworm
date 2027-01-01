"use client";

import type { BookSource } from "./bookSource";
import type { PDFDocumentProxy } from "pdfjs-dist";

export async function openPdf(file: BookSource): Promise<PDFDocumentProxy> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const path = process.env.NEXT_PUBLIC_BOOKWORM_PATH || "";
  pdfjs.GlobalWorkerOptions.workerSrc = path + "/pdfjs/pdf.worker.min.mjs";
  const rangeChunkSize = 512 * 1024;
  const initial = await file.read(0, Math.min(rangeChunkSize, file.size));
  const range = new pdfjs.PDFDataRangeTransport(file.size, initial, true);
  let stopped = false;
  range.abort = () => { stopped = true; };
  range.requestDataRange = (begin, end) => {
    void file.read(begin, end - begin).then(bytes => {
      if (!stopped) range.onDataRange(begin, bytes);
    }).catch(() => { if (!stopped) void task.destroy(); });
  };
  const task = pdfjs.getDocument({
    range, rangeChunkSize, disableAutoFetch: true, disableStream: true,
    cMapUrl: path + "/pdfjs/cmaps/",
    cMapPacked: true,
    standardFontDataUrl: path + "/pdfjs/standard_fonts/",
    wasmUrl: path + "/pdfjs/wasm/",
  });
  try { return await task.promise as unknown as PDFDocumentProxy; }
  catch (error) {
    await task.destroy().catch(() => {});
    throw error;
  }
}

export interface Word {
  heading?: boolean;
  first?: boolean;
  t: string;
  x: number;
  y: number;
  w: number;
  h: number;
  line: number;
}

export type Rect = [number, number, number, number];

// Broken PDF character maps can leave headings intact but turn the body
// into long runs of Latin-1 symbols. Check across word boundaries too.
export function readablePdfWords(words: Word[]) {
  const suspect = /[\u00a1-\u00ff\uFFFD\uE000-\uF8FF\u0080-\u009F]/gu;
  const damaged = new Set<number>();
  for (let i = 0; i < words.length;) {
    const start = i;
    let size = 0, unusual = 0, invalid = 0;
    while (i < words.length) {
      const t = words[i].t;
      const count = t.match(suspect)?.length ?? 0;
      if (!count || count * 2 < t.length) break;
      size += t.length;
      unusual += count;
      invalid += t.match(/[\uFFFD\uE000-\uF8FF\u0080-\u009F]/gu)?.length ?? 0;
      i++;
    }
    if (invalid >= 3 || (unusual >= 8 && unusual >= size * .7)) {
      for (let j = start; j < i; j++) damaged.add(j);
    }
    if (i === start) i++;
  }
  return damaged.size ? words.filter((_, i) => !damaged.has(i)) : words;
}

export interface OutlineItem {
  title: string;
  page: number;
  level: number;
}

export async function readOutline(doc: PDFDocumentProxy) {
  const out: OutlineItem[] = [];
  const walk = async (items: Awaited<ReturnType<PDFDocumentProxy["getOutline"]>>, level: number) => {
    for (const item of items ?? []) {
      if (out.length > 400) return;
      try {
        const dest = typeof item.dest === "string" ? await doc.getDestination(item.dest) : item.dest;
        if (dest) {
          const ref = dest[0];
          const index = typeof ref === "number" ? ref : await doc.getPageIndex(ref);
          out.push({ title: item.title, page: index + 1, level });
        }
      } catch {
        /* битая ссылка в оглавлении */
      }
      if (level < 2) await walk(item.items, level + 1);
    }
  };
  await walk(await doc.getOutline(), 0);
  return out;
}

/** Прямоугольники выделения для диапазона слов: по одному на строку. */
export function rectsForRange(words: Word[], a: number, b: number): Rect[] {
  const rects: Rect[] = [];
  let line = -1;
  for (let i = Math.min(a, b); i <= Math.max(a, b); i++) {
    const w = words[i];
    if (!w) continue;
    const last = rects[rects.length - 1];
    if (w.line === line && last && Math.max(w.x - last[0] - last[2], last[0] - w.x - w.w) < 2 * w.h) {
      const right = Math.max(last[0] + last[2], w.x + w.w);
      const bottom = Math.max(last[1] + last[3], w.y + w.h);
      last[0] = Math.min(last[0], w.x);
      last[1] = Math.min(last[1], w.y);
      last[2] = right - last[0];
      last[3] = bottom - last[1];
    } else {
      rects.push([w.x, w.y, w.w, w.h]);
      line = w.line;
    }
  }
  return rects;
}

export function selectionData(words: Word[], a: number, b: number) {
  return {
    rects: rectsForRange(words, a, b),
    ...textAnchor(words, a, b),
    wordRange: [Math.min(a, b), Math.max(a, b)] as [number, number],
  };
}

export function textAnchor(words: Word[], a: number, b: number) {
  const start = Math.min(a, b), end = Math.max(a, b) + 1;
  return {
    quote: quoteForRange(words, a, b),
    prefix: words.slice(Math.max(0, start - 12), start).map(w => w.t).join(" "),
    suffix: words.slice(end, end + 12).map(w => w.t).join(" "),
  };
}

export const quoteForRange = (words: Word[], a: number, b: number) =>
  words
    .slice(Math.min(a, b), Math.max(a, b) + 1)
    .map((w) => w.t)
    .join(" ");

/** Допуск передаётся в координатах страницы из текущей проекции камеры. */
export function wordAt(words: Word[], x: number, y: number, padX: number, padY: number) {
  let best: number | null = null;
  let score = Infinity;
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const dx = Math.max(w.x - x, 0, x - w.x - w.w);
    const dy = Math.max(w.y - y, 0, y - w.y - w.h);
    const tx = Math.min(padX, w.w * 0.42);
    const ty = Math.min(padY, w.h * 0.23);
    if (dx > tx || dy > ty) continue;
    // Буквы под указателем всегда приоритетнее соседнего слова или строки.
    const distance = Math.hypot(dx / padX, dy / padY);
    const center = Math.abs(y - w.y - w.h / 2) / w.h + 0.1 * Math.abs(x - w.x - w.w / 2) / w.w;
    const d = (distance ? 1 + distance : 0) + center * 0.05;
    if (d < score) {
      score = d;
      best = i;
    }
  }
  return best;
}

export function findRange(words: Word[], query: string): [number, number] | null {
  const q = query.toLowerCase().replace(/\s+/g, " ").trim();
  if (!q) return null;
  let text = "";
  const starts = words.map((w) => {
    const at = text.length;
    text += `${w.t.toLowerCase()} `;
    return at;
  });
  const at = text.indexOf(q);
  if (at < 0) return null;
  const end = at + q.length - 1;
  let a = 0;
  let b = 0;
  starts.forEach((s, i) => {
    if (s <= at) a = i;
    if (s <= end) b = i;
  });
  return [a, b];
}

/** Восстановление абзацев из строк PDF для режима чтения. */
export function paragraphs(words: Word[]) {
  const lines: { from: number; to: number; text: string; x: number; y: number; h: number; right: number }[] = [];
  let current = -1;
  for (const [index, w] of words.entries()) {
    const last = lines[lines.length - 1];
    if (w.line !== current || !last) {
      lines.push({ from: index, to: index, text: w.t, x: w.x, y: w.y, h: w.h, right: w.x + w.w });
      current = w.line;
    } else {
      last.to = index;
      last.text += ` ${w.t}`;
      last.right = Math.max(last.right, w.x + w.w);
    }
  }
  if (!lines.length) return [];
  const lefts = lines.map((l) => l.x).sort((a, b) => a - b);
  const rights = lines.map((l) => l.right).sort((a, b) => a - b);
  const left = lefts[Math.floor(lefts.length * 0.2)];
  const right = rights[Math.floor(rights.length * 0.85)];
  const heights = lines.map((l) => l.h).sort((a, b) => a - b);
  const median = heights[Math.floor(heights.length / 2)];

  const out: { text: string; heading: boolean; spans: { index: number; start: number; end: number }[] }[] = [];
  lines.forEach((l, i) => {
    const word = words[l.from];
    if (word.first === undefined && /^\s*[-–—]?\s*\d{1,4}\s*[-–—]?\s*$/.test(l.text) && (l.y > 0.88 || l.y < 0.08)) return;
    const prev = lines[i - 1];
    const heading = word.heading ?? l.h > median * 1.12;
    const last = out[out.length - 1];
    const fresh = !last || (word.first ?? (
      !prev ||
      last.heading !== heading ||
      l.y - prev.y > Math.max(prev.h, l.h) * 1.9 ||
      l.y < prev.y - prev.h ||
      l.x - left > 0.025 ||
      prev.right < right - 0.12));
    if (fresh) out.push({ text: "", heading, spans: [] });
    const block = out[out.length - 1];
    const joined = word.first === undefined && /\p{L}-$/u.test(block.text) && /^\p{Ll}/u.test(l.text);
    if (joined) {
      block.text = block.text.slice(0, -1);
      block.spans.at(-1)!.end--;
    }
    for (let index = l.from; index <= l.to; index++) {
      if (block.text && !(joined && index === l.from)) block.text += " ";
      const start = block.text.length;
      block.text += words[index].t;
      block.spans.push({ index, start, end: block.text.length });
    }
  });
  return out;
}
