"use client";

import { BookScan, defaultScanLanguage, isScanLanguage, type ScanLanguage } from "./ocr";
import { openScanCache } from "./api";
import { decodeScan, type ScanCache } from "./scanCache";
import { translate as tr } from "@/lib/client/i18n";
import type { BookDocument } from "./books";
import * as THREE from "three";
import type { Annotation } from "@/lib/types";
import { readablePdfWords, type Rect, type Word } from "./pdf";
import { alignInk } from "./inkBounds";
import { markBounds } from "./markLabels";
import { PAPERS, Settings } from "./settings";
import { scanCanvas, type ScanOptions } from "./scans";
import { pageMask, regionAt } from "./smartZoom";
import { drawPageMark } from "./pageMarks";
import { hashString, makeCanvas, marbledPaper, ornament, rng, wrapText } from "./textures";

interface Entry {
  n: number;
  canvas: HTMLCanvasElement;
  texture: THREE.CanvasTexture;
  raw: HTMLCanvasElement | null;
  reversePrint?: HTMLCanvasElement;
  inked: { paper: string; canvas: HTMLCanvasElement } | null;
  dirty: boolean;
  used: number;
}

// Keep pending reads and writes attached to their original language even after a switch.
class TextLayer {
  words = new Map<number, Promise<Word[]>>();
  wordsNow = new Map<number, Word[]>();
  aligned = new Set<number>();
  recognized = new Set<number>();
  damaged = new Set<number>();
  unsaved = new Set<number>();
  saving = 0;
  constructor(readonly language: ScanLanguage, readonly cache?: ScanCache) {}
}

export class PageStore {
  readonly scans = new BookScan();
  private text = new TextLayer(defaultScanLanguage);
  private pendingLayers = new Map<ScanLanguage, TextLayer>();
  private bookId = "";
  private bookHash = "";
  scanLanguage = () => this.text.language;
  get savedCount() { return this.text.cache?.pages.size ?? 0; }
  get saveFailed() { return this.text.unsaved.size > 0; }

  private async saveScan(n: number, words: Word[]) {
    const layer = this.text;
    layer.saving++;
    try {
      if (!layer.cache) throw new Error("Storage unavailable");
      await layer.cache.save(n, JSON.stringify(words));
      layer.cache.pages.add(n);
      layer.unsaved.delete(n);
    } catch {
      layer.unsaved.add(n);
    } finally {
      layer.saving--;
      if (!layer.saving && !layer.unsaved.size) this.pendingLayers.delete(layer.language);
    }
  }

  get canScan() { return !!this.doc.pdf || this.doc.flow.hasImages; }

  async exportPdf(signal: AbortSignal, report: (completed: number) => void) {
    const { downloadSearchablePdf } = await import("./searchablePdf");
    await downloadSearchablePdf(this, this.doc.pdf, this.meta.title, signal, report);
  }

  hasScan(n: number) {
    return this.text.recognized.has(n);
  }

  async recognize(n: number, reader: import("./ocr").ScanReader, signal: AbortSignal) {
    const existing = await this.getWords(n);
    signal.throwIfAborted();
    if (this.text.unsaved.has(n)) await this.saveScan(n, existing);
    if (this.hasScan(n) || (existing.length && !this.text.damaged.has(n))) return existing;
    signal.throwIfAborted();
    // Bound pixels even for landscape books. Reuse a full-resolution render
    // when the reader already has this page on screen.
    const height = Math.round(Math.min(1900, Math.sqrt(2500000 * this.aspect)));
    const raw = (this.H >= height && this.W * this.H <= 2700000 && this.entries.get(n)?.raw)
      || await this.renderRaw(n, Math.round(height / this.aspect), height);
    signal.throwIfAborted();
    const words = await reader.read(raw, signal);
    signal.throwIfAborted();
    if (!words.length && existing.length) return existing;
    if (!this.disposed) {
      this.text.recognized.add(n);
      this.text.words.set(n, Promise.resolve(words));
      this.text.wordsNow.set(n, words);
      // OCR boxes already follow the ink.
      this.text.aligned.add(n);
      this.invalidate(n);
      await this.saveScan(n, words);
    }
    return words;
  }

  readonly count: number;
  aspect = 1.414;
  W = 1100;
  H = 1556;
  private entries = new Map<number, Entry>();
  private annotations: Annotation[] = [];
  private draft: Annotation | null = null;
  private flash: { page: number; rects: Rect[] } | null = null;
  private speech: { page: number; rects: Rect[] } | null = null;
  private pinned = new Set<number>();
  private prefetch?: number;
  private queue: number[] = [];
  private rendering = false;
  private clock = 0;
  private lining?: HTMLCanvasElement;
  private spreadPreview?: { left: number; image: HTMLCanvasElement; deferLining: boolean };
  setSpreadPreview(page: number, image: HTMLCanvasElement) {
    this.spreadPreview = {left:page - page%2, image, deferLining:true};
  }
  private disposed = false;
  maxAnisotropy = 8;

  constructor(
    readonly doc: BookDocument,
    private meta: { title: string; author: string },
    private paper: Settings["paper"],
  ) {
    this.count = doc.numPages;
  }

  async loadScanLanguage(language: ScanLanguage, remember = true) {
    // Bilingual pages written before language selection used the unmodified hash.
    const key = language === defaultScanLanguage ? this.bookHash : this.bookHash + ":" + language;
    const next = this.pendingLayers.get(language) ??
      new TextLayer(language, await openScanCache(this.bookId, key).catch(() => undefined));
    if (this.disposed) return;
    if (this.saveFailed || this.text.saving) this.pendingLayers.set(this.text.language, this.text);
    this.pendingLayers.delete(language);
    this.text = next;
    if (remember) {
      try { localStorage.setItem("bookworm.ocr." + this.bookId, language); } catch { /* Session only */ }
    }
    await Promise.all([...this.pinned].map(n => this.getWords(n)));
  }

  get identity() { return { id: this.bookId, hash: this.bookHash, title: this.meta.title }; }

  async init(id: string, hash: string) {
    if (this.canScan) {
      this.bookId = id;
      this.bookHash = hash;
      let saved = null;
      try { saved = localStorage.getItem("bookworm.ocr." + id); } catch { /* Session only */ }
      await this.loadScanLanguage(isScanLanguage(saved) ? saved : defaultScanLanguage, false);
    }
    if (this.doc.pdf) {
      const page = await this.doc.pdf.getPage(1);
      const v = page.getViewport({ scale: 1 });
      this.aspect = Math.min(1.7, Math.max(0.65, v.height / v.width));
    } else this.aspect = this.doc.flow.aspect;
    const big = Math.min(window.innerWidth, window.innerHeight) > 700;
    this.H = big ? 1900 : 1400;
    this.W = Math.round(this.H / this.aspect);
  }

  refreshEndpaper() {
    this.invalidate(this.count + 1);
  }

  private scan?: ScanOptions;
  private styleKey = "";

  setPaper(s: Settings) {
    const { paper, scanContrast, scanBackground, scanColors } = s;
    const scan = s.scanEnabled ? { scanContrast, scanBackground, scanColors } : undefined;
    const key = JSON.stringify([paper, scan]);
    if (this.styleKey === key) return;
    this.styleKey = key;
    this.scan = scan;
    this.paper = paper;
    this.entries.forEach(e => { e.inked = null; });
    this.invalidate();
  }

  setAnnotations(list: Annotation[]) {
    const affected = new Set<number>();
    const previous = new Map(this.annotations.map(a => [a.id, a]));
    for (const a of list) {
      const old = previous.get(a.id);
      if (old !== a) {
        affected.add(a.page);
        if (old) affected.add(old.page);
      }
      previous.delete(a.id);
    }
    for (const removed of previous.values()) affected.add(removed.page);
    this.annotations = list;
    affected.forEach(n => this.invalidate(n));
  }

  setDraft(draft: Annotation | null) {
    const prev = this.draft?.page;
    this.draft = draft;
    if (prev !== undefined) this.invalidate(prev);
    if (draft && draft.page !== prev) this.invalidate(draft.page);
  }

  setSpeech(value: { page: number; rects: Rect[] } | null) {
    this.invalidate(this.speech?.page ?? -1);
    this.speech = value;
    this.invalidate(value?.page ?? -1);
  }

  setFlash(flash: { page: number; rects: Rect[] } | null) {
    const prev = this.flash?.page;
    this.flash = flash;
    this.invalidate(prev ?? -1);
    this.invalidate(flash?.page ?? -1);
  }

  onVisibleChange?: () => void;

  private invalidate(n?: number) {
    if (n === undefined || this.pinned.has(n)) this.onVisibleChange?.();
    if (n === undefined) this.entries.forEach((e) => (e.dirty = true));
    else {
      const e = this.entries.get(n);
      if (e) e.dirty = true;
    }
  }

  texture(n: number): THREE.CanvasTexture {
    return this.entry(n).texture;
  }

  // A quick switch can precede the first PDF render. Never cache placeholder lines.
  printedLeaf(n: number) {
    const e = this.entries.get(n);
    if (!e || (!e.raw && n > 0 && n <= this.count)) return null;
    if (e.dirty) this.compose(e);
    return e.canvas;
  }

  private entry(n: number): Entry {
    n = Math.max(0, Math.min(n, this.count + 1));
    let e = this.entries.get(n);
    if (!e) {
      const canvas = makeCanvas(this.W, this.H);
      const texture = new THREE.CanvasTexture(canvas);
      // paperMaterial decodes the canvas after filtering the printed strokes.
      texture.colorSpace = THREE.NoColorSpace;
      texture.anisotropy = this.maxAnisotropy;
      e = { n, canvas, texture, raw: null, inked: null, dirty: true, used: 0 };
      this.entries.set(n, e);
      this.compose(e);
      if (n >= 1 && n <= this.count) this.enqueue(n);
    }
    e.used = ++this.clock;
    return e;
  }

  /** Страницы, видимые сейчас (pin), и соседние — для предварительной отрисовки. */
  want(visible: number[]) {
    this.pinned = new Set(visible);
    for (const n of visible) this.entry(n);
    for (const n of visible) if (n >= 1 && n <= this.count) void this.getWords(n);
    const neighbours = () => {
      for (const n of visible) for (const page of [n+2,n-2,n+1,n-1]) {
        if (page >= 0 && page <= this.count + 1 && !this.pinned.has(page)) this.entry(page);
      }
      this.evict();
    };
    clearTimeout(this.prefetch);
    const preview = this.spreadPreview;
    if (preview?.deferLining) {
      this.prefetch = window.setTimeout(() => {
        // Painting the full-size marbled endpaper is expensive. Do it after the switch.
        preview.deferLining = false;
        if (preview.left === 0) this.invalidate(0);
        if (preview.left + 1 > this.count) this.invalidate(this.count + 1);
        neighbours();
      }, 120);
    } else neighbours();
  }

  keepSpread() {
    clearTimeout(this.prefetch);
    this.queue = this.queue.filter(n => this.pinned.has(n));
    this.setDraft(null);
    this.setSpeech(null);
    this.setFlash(null);
    this.thumbnails.clear();
    this.evict(this.pinned.size);
  }

  private evict(limit = matchMedia("(pointer: coarse)").matches ? 8 : 16) {
    if (this.entries.size <= limit) return;
    const old = [...this.entries.values()].filter((e) => !this.pinned.has(e.n)).sort((a, b) => a.used - b.used);
    for (const e of old.slice(0, this.entries.size - limit)) {
      e.texture.dispose();
      // A held reference page can still be using e.raw after eviction.
      for (const canvas of [e.canvas, e.inked?.canvas, e.reversePrint]) {
        if (canvas) canvas.width = canvas.height = 1;
      }
      this.entries.delete(e.n);
    }
  }

  private enqueue(n: number) {
    if (!this.queue.includes(n)) this.queue.push(n);
    void this.pump();
  }

  private async pump() {
    if (this.rendering || this.disposed) return;
    this.rendering = true;
    while (this.queue.length && !this.disposed) {
      const i = Math.max(0, this.queue.findIndex((n) => this.pinned.has(n)));
      const [n] = this.queue.splice(i, 1);
      const e = this.entries.get(n);
      if (!e || e.raw) continue;
      try {
        const raw = await this.renderRaw(n, this.W, this.H);
        if (this.disposed || this.entries.get(n) !== e) continue;
        e.raw = raw;
        this.alignWords(n);
        // Мелкая копия печати видна с оборота, без пометок читателя.
        const print = makeCanvas(360, 360 * this.aspect);
        const ctx = print.getContext("2d")!;
        ctx.translate(print.width, 0);
        ctx.scale(-1, 1);
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(raw, 0, 0, print.width, print.height);
        e.reversePrint = print;
        this.invalidate(n % 2 ? n + 1 : n - 1);
        this.invalidate(n);
      } catch (err) {
        if (!this.disposed) console.warn(tr("Не удалось отрисовать страницу"), n, err);
      }
    }
    this.rendering = false;
  }

  // Keep small previews independent of the full-resolution WebGL working set.
  private thumbnails = new Map<number, HTMLCanvasElement>();

  async thumbnail(n: number, target: HTMLCanvasElement) {
    const w = 208, h = Math.round(w * this.aspect);
    const raw = this.thumbnails.get(n) ?? await this.renderRaw(n, w, h);
    if (this.disposed || !target.isConnected) return;
    this.thumbnails.delete(n);
    this.thumbnails.set(n, raw);
    if (this.thumbnails.size > 48) this.thumbnails.delete(this.thumbnails.keys().next().value!);
    target.width = w;
    target.height = h;
    const ctx = target.getContext("2d")!;
    ctx.drawImage(raw, 0, 0);
    ctx.scale(w / this.W, h / this.H);
    this.drawAnnotations(ctx, n, false, true);
  }

  private links = new Map<number, { rect: Rect; destination: unknown }[]>();

  internalLink(n: number, x: number, y: number) {
    const pdf = this.doc.pdf;
    const link = this.links.get(n)?.find(({ rect: [left, top, w, h] }) =>
      x >= left && x <= left + w && y >= top && y <= top + h);
    if (!pdf || !link) return;
    return (async () => {
      const dest = typeof link.destination === "string" ? await pdf.getDestination(link.destination) : link.destination;
      if (!Array.isArray(dest) || !dest.length) return;
      const index = typeof dest[0] === "number" ? dest[0] : await pdf.getPageIndex(dest[0]);
      if (Number.isInteger(index) && index >= 0 && index < this.count) return index + 1;
    })().catch(() => undefined);
  }

  async renderRaw(n: number, W: number, H: number) {
    if (!this.doc.pdf) return this.doc.flow.render(n, W, H);
    const page = await this.doc.pdf.getPage(n);
    const base = page.getViewport({ scale: 1 });
    const scale = Math.min(W / base.width, H / base.height);
    const viewport = page.getViewport({ scale });
    if (W === this.W && !this.links.has(n)) {
      // Only local PDF destinations. Never activate a URI, script or launch action.
      void page.getAnnotations({ intent: "display" }).then(items => {
        const links = [];
        for (const item of items) {
          if (item.subtype !== "Link" || !item.dest || !Array.isArray(item.rect)) continue;
          const [x, y] = viewport.convertToViewportPoint(item.rect[0], item.rect[1]);
          const [x2, y2] = viewport.convertToViewportPoint(item.rect[2], item.rect[3]);
          const rect: Rect = [(Math.min(x, x2) + (W - viewport.width) / 2) / W,
            (Math.min(y, y2) + (H - viewport.height) / 2) / H, Math.abs(x - x2) / W, Math.abs(y - y2) / H];
          links.push({ rect, destination: item.dest });
        }
        if (!this.disposed) this.links.set(n, links);
      }).catch(() => {});
    }
    const inner = makeCanvas(viewport.width, viewport.height);
    try { await page.render({ canvas: inner, viewport }).promise; }
    finally { page.cleanup(); }
    const out = makeCanvas(W, H);
    const ctx = out.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, W, H);
    ctx.drawImage(inner, Math.round((W - inner.width) / 2), Math.round((H - inner.height) / 2));
    inner.width = inner.height = 1;
    return out;
  }

  /** Вызывается из цикла рендера: перерисовывает только изменившиеся страницы. */
  flush() {
    this.entries.forEach((e) => {
      if (e.dirty && (!this.scan || this.pinned.has(e.n))) this.compose(e);
    });
  }

  // Render the held sheet without moving the scene or evicting visible textures.
  async referencePage(n: number) {
    const raw = this.entries.get(n)?.raw ?? await this.renderRaw(n, this.W, this.H);
    const sheet = { n, raw, canvas: makeCanvas(this.W, this.H), dirty: true, inked: null };
    let lastMarks: Annotation[] | undefined;
    let lastDraft: Annotation | null = null;
      let lastSpeech = this.speech;
    let lastPaper: string | undefined;
    return () => {
        if (lastMarks !== this.annotations || lastPaper !== this.styleKey || lastDraft !== this.draft || lastSpeech !== this.speech) {
          lastSpeech = this.speech;
        if (lastPaper !== this.styleKey) sheet.inked = null;
        this.compose(sheet);
        lastDraft = this.draft;
        lastMarks = this.annotations;
        lastPaper = this.styleKey;
      }
      return sheet.canvas;
    };
  }

  // A short-lived store for a neighbouring volume needs no WebGL textures or OCR.
  async deskLeaf(n: number) {
    const canvas = makeCanvas(this.W,this.H);
    const raw = n>=1 && n<=this.count ? await this.renderRaw(n,this.W,this.H) : null;
    this.compose({ n, canvas, raw, inked: null, dirty:true });
    return canvas;
  }

  private compose(e: Omit<Entry, "texture" | "used"> & { texture?: THREE.CanvasTexture }) {
    e.dirty = false;
    const { W, H } = this;
    const p = PAPERS[this.paper];
    const ctx = e.canvas.getContext("2d")!;
    const left = e.n % 2 === 0;
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    const preview = this.spreadPreview;
    if (!e.raw && preview && e.n - e.n%2 === preview.left &&
        (preview.deferLining || (e.n > 0 && e.n <= this.count))) {
      // Includes marks and paper shading. Replace the whole preview when the original arrives.
      const { image } = preview;
      ctx.drawImage(image,left ? 0 : image.width/2,0,image.width/2,image.height,0,0,W,H);
      if (e.texture) e.texture.needsUpdate = true;
      return;
    }
    ctx.fillStyle = p.paper;
    ctx.fillRect(0, 0, W, H);

    if (!p.dark && e.n > 0 && e.n <= this.count) {
      const reverse = this.entries.get(left ? e.n - 1 : e.n + 1)?.reversePrint;
      if (reverse) {
        ctx.globalCompositeOperation = "multiply";
        ctx.globalAlpha = 0.027 + 0.02 * p.age;
        ctx.drawImage(reverse, 0, 0, W, H);
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = "source-over";
      }
    }

    if (e.n === 0 || e.n > this.count) this.endpaper(ctx, e.n === 0);
    else if (e.raw) {
      if (this.scan) {
        e.inked ??= { paper: this.paper, canvas: scanCanvas(e.raw, this.scan, p.paper) };
        ctx.drawImage(e.inked.canvas, 0, 0);
      } else if (p.dark) {
        if (e.inked?.paper !== this.paper) {
          const c = makeCanvas(W, H);
          const x = c.getContext("2d")!;
          x.drawImage(e.raw, 0, 0);
          x.globalCompositeOperation = "difference";
          x.fillStyle = "#fff";
          x.fillRect(0, 0, W, H);
          x.globalCompositeOperation = "multiply";
          x.fillStyle = p.ink;
          x.fillRect(0, 0, W, H);
          e.inked = { paper: this.paper, canvas: c };
        }
        ctx.globalCompositeOperation = "screen";
        ctx.drawImage(e.inked.canvas, 0, 0);
      } else {
        ctx.globalCompositeOperation = "multiply";
        ctx.drawImage(e.raw, 0, 0);
      }
      ctx.globalCompositeOperation = "source-over";
    } else {
      // пока страница печатается — «тени» строк
      ctx.fillStyle = p.dark ? "rgba(255,255,255,0.05)" : "rgba(70,45,20,0.07)";
      for (let y = H * 0.1; y < H * 0.9; y += H * 0.032) ctx.fillRect(W * 0.12, y, W * 0.76, H * 0.01);
    }

    this.drawAnnotations(ctx, e.n, p.dark);

    const gx = left ? W : 0;
    const dir = left ? -1 : 1;
    const g = ctx.createLinearGradient(gx, 0, gx + dir * W * 0.14, 0);
    g.addColorStop(0, "rgba(32,17,6,0.58)");
    g.addColorStop(0.09, "rgba(42,25,10,0.29)");
    g.addColorStop(0.34, "rgba(51,29,9,0.12)");
    g.addColorStop(1, "rgba(30,15,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(left ? W * 0.86 : 0, 0, W * 0.14, H);

    // Светлый торец и тонкая затенённая кромка у свободного края.
    const rim = ctx.createLinearGradient(W - gx, 0, W - gx - dir * W * 0.025, 0);
    rim.addColorStop(0, "rgba(255,251,232,0.55)");
    rim.addColorStop(0.08, "rgba(91,59,28,0.15)");
    rim.addColorStop(1, "rgba(103,67,32,0)");
    ctx.fillStyle = rim;
    ctx.fillRect(left ? 0 : W * 0.975, 0, W * 0.025, H);
    if (e.texture) e.texture.needsUpdate = true;
  }

  private endpaper(ctx: CanvasRenderingContext2D, first: boolean) {
    const { W, H } = this;
    const p = PAPERS[this.paper];
    this.lining ??= marbledPaper(W, H, hashString(this.meta.title));
    ctx.save();
    ctx.globalAlpha = p.dark ? 0.42 : 0.96;
    ctx.drawImage(this.lining, 0, 0, W, H);
    ctx.globalAlpha = 1;
    const w = W * 0.7;
    const h = H * (first ? 0.59 : 0.36);
    ctx.translate(W / 2, H * 0.48);
    ctx.rotate(first ? -0.007 : 0.006);
    ctx.shadowColor = "rgba(22,10,4,0.55)";
    ctx.shadowBlur = W * 0.011;
    ctx.shadowOffsetY = W * 0.006;
    ctx.fillStyle = p.paper;
    ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.shadowColor = "transparent";
    const ink = p.dark ? p.ink : "#533626";
    ctx.fillStyle = ctx.strokeStyle = ink;
    ctx.globalAlpha = 0.76;
    for (const inset of [0.018, 0.025]) {
      const margin = inset * Math.min(W, H);
      ctx.lineWidth = inset < 0.02 ? W * 0.002 : W * 0.0009;
      ctx.strokeRect(-w / 2 + margin, -h / 2 + margin, w - margin * 2, h - margin * 2);
    }
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const unit = Math.min(W, H * 0.82);
    if (first) {
      ctx.font = `italic ${unit * 0.043}px 'Old Standard TT', serif`;
      ctx.fillText("Ex libris", 0, -h * 0.333);
      ctx.fillRect(-w * 0.12, -h * 0.27, w * 0.24, 1.5);
      ctx.font = `${unit * 0.048}px 'Old Standard TT', serif`;
      const lines = wrapText(ctx, this.meta.title, w * 0.78, 5);
      const spacing = Math.min(unit * 0.064, h * 0.35 / lines.length);
      const center = this.meta.author ? -0.07 * h : 0;
      lines.forEach((line, i) => ctx.fillText(line, 0, center + (i - (lines.length - 1) / 2) * spacing, w * 0.82));
      ctx.font = `italic ${unit * 0.033}px 'Old Standard TT', serif`;
      ctx.fillText(this.meta.author, 0, 0.17 * h, w * 0.82);
    } else {
      ctx.font = `italic ${unit * 0.064}px 'Old Standard TT', serif`;
      ctx.fillText(tr("Конец"), 0, -h * 0.105);
    }
    ornament(ctx, 0, h * (first ? 0.326 : 0.17), Math.min(h * 0.085, W * 0.068), ink);
    ctx.restore();
  }

  private previewSource?: { page: number; image: Promise<HTMLCanvasElement> };

  async markPreview(mark: Annotation, target: HTMLCanvasElement) {
    const bounds = markBounds(mark);
    if (!bounds) return;
    const { W, H } = this;
    const [x, y, w, h] = bounds;
    const width = Math.min(W, Math.max(.24, w + .08) * W);
    const height = Math.min(H, Math.max(.05 * H, h * H + .05 * W));
    const left = Math.max(0, Math.min(W - width, (x + w / 2) * W - width / 2));
    // Keep the line above a hand-drawn underline within the crop.
    const underline = mark.type !== "highlight" && h < .018 && w > .05;
    const top = Math.max(0, Math.min(H - height, (y + h / 2) * H - height * (underline ? .74 : .5)));
    let raw = this.entries.get(mark.page)?.raw;
    if (!raw) {
      if (this.previewSource?.page !== mark.page)
        this.previewSource = { page: mark.page, image: this.renderRaw(mark.page, W, H) };
      raw = await this.previewSource.image;
    }
    if (this.disposed || !target.isConnected) return;
    const scale = Math.min(2, 520 / width, 260 / height);
    target.width = Math.round(width * scale);
    target.height = Math.round(height * scale);
    const ctx = target.getContext("2d")!;
    ctx.scale(scale, scale);
    ctx.translate(-left, -top);
    ctx.drawImage(raw, 0, 0);
    this.drawAnnotations(ctx, mark.page, false, true, [mark]);
  }

  private drawAnnotations(ctx: CanvasRenderingContext2D, n: number, dark: boolean, preview = false,
    list = this.annotations.filter(a => a.page === n)) {
    const { W, H } = this;
    if (!preview && this.draft?.page === n) list.push(this.draft);
    let note = 0;
    for (const a of list) {
      ctx.save();
      const d = a.data;
      if (a.type === "highlight") {
        ctx.globalCompositeOperation = dark ? "screen" : "multiply";
        ctx.globalAlpha = dark ? 0.32 : 0.62;
        ctx.fillStyle = a.color;
        for (const [x, y, w, h] of d.rects ?? []) {
          // След скошенного фетрового наконечника, с более влажными кромками.
          const top = y * H, bottom = (y + h) * H;
          const l = x * W, r = (x + w) * W;
          const slope = Math.min(4, h * H * 0.09, w * W * 0.1);
          const tint = ctx.createLinearGradient(0, top, 0, bottom);
          for (const [pos, alpha] of [[0, "ed"], [0.1, "ff"], [0.22, "d5"], [0.65, "e9"], [0.92, "cb"], [1, "ff"]] as const)
            tint.addColorStop(pos, a.color + alpha);
          ctx.fillStyle = tint;
          ctx.globalAlpha = dark ? 0.34 : 0.72;
          ctx.beginPath();
          ctx.moveTo(l, top);
          ctx.quadraticCurveTo((l + r) / 2, top - 1.4, r + slope, top);
          ctx.lineTo(r, bottom);
          ctx.quadraticCurveTo((l + r) / 2, bottom + 2, l - slope, bottom);
          ctx.closePath();
          ctx.fill();
        }
      }
      if (a.type === "underline") {
        ctx.strokeStyle = a.color;
        ctx.lineWidth = H * 0.0022;
        ctx.lineCap = "round";
        for (const [x, y, w, h] of d.rects ?? []) {
          const baseline = (y + h + 0.0014) * H;
          ctx.lineWidth = Math.min(H * 0.0022, Math.max(2, h * H * 0.105));
          ctx.beginPath();
          if (d.style === "wavy") {
            // Wavy underline; the wave scales with the line height.
            const amp = Math.max(1.5, h * H * 0.09), half = Math.max(3.5, h * H * 0.25);
            const left = x * W, right = (x + w) * W, base = baseline + amp * 0.6;
            ctx.lineWidth *= 0.8;
            ctx.lineJoin = "round";
            ctx.moveTo(left, base);
            for (let px = left, up = true; px < right - 0.5; px += half, up = !up) {
              const nx = Math.min(right, px + half);
              ctx.quadraticCurveTo((px + nx) / 2, base + (up ? -2 : 2) * amp * (nx - px) / half, nx, base);
            }
          } else {
            ctx.moveTo(x * W, baseline);
            ctx.bezierCurveTo((x + w * 0.32) * W, baseline + 1.8, (x + w * 0.72) * W, baseline - 1, (x + w) * W, baseline);
          }
          ctx.stroke();
        }
      }
      if ((a.type === "pen" || a.type === "pencil" || a.type === "highlight") && d.points?.length) {
        const marker = a.type === "highlight";
        ctx.strokeStyle = a.color;
        ctx.lineCap = marker ? "butt" : "round";
        ctx.lineJoin = "round";
        const width = (d.width ?? 0.004) * W;
        const passes = a.type === "pencil" ? 3 : 1;
        const seed = Math.round(d.points[0][0] * W + d.points[0][1] * H);
        if (a.type === "pencil") ctx.globalAlpha = 0.4;
        for (let k = 0; k < passes; k++) {
          const r = rng(seed + 97 * k);
          ctx.lineWidth = a.type === "pencil" ? width * 0.55 : width;
          ctx.beginPath();
          const pts = d.points;
          const j = () => (a.type === "pencil" ? (r() - 0.5) * width * 0.8 : 0);
          ctx.moveTo(pts[0][0] * W, pts[0][1] * H);
          for (let i = 1; i < pts.length - 1; i++) {
            const mx = ((pts[i][0] + pts[i + 1][0]) / 2) * W;
            const my = ((pts[i][1] + pts[i + 1][1]) / 2) * H;
            ctx.quadraticCurveTo(pts[i][0] * W + j(), pts[i][1] * H + j(), mx, my);
          }
          const last = pts[pts.length - 1];
          ctx.lineTo(last[0] * W + 0.1, last[1] * H);
          ctx.stroke();
        }
      }
      if (a.type === "note") note++;
      if (a.type === "note" || a.type === "bookmark") drawPageMark(ctx,a,W,H,n%2===0,note);
      ctx.restore();
    }
    if (!preview && this.speech?.page === n) {
      ctx.save();
      ctx.globalCompositeOperation = dark ? "screen" : "multiply";
      ctx.fillStyle = dark ? "#876829" : "#ffe07d";
      for (const [x, y, w, h] of this.speech.rects) ctx.fillRect(x * W - 2, y * H - 1, w * W + 4, h * H + 2);
      ctx.restore();
    }
    if (!preview && this.flash?.page === n) {
      ctx.save();
      ctx.globalCompositeOperation = dark ? "screen" : "multiply";
      ctx.fillStyle = dark ? "#2f6f8f" : "#7fd4ff";
      for (const [x, y, w, h] of this.flash.rects) ctx.fillRect(x * W - 3, y * H - 2, w * W + 6, h * H + 4);
      ctx.restore();
    }
  }

  zoomRegion(n: number, x: number, y: number) {
    const raw = this.entries.get(n)?.raw;
    return regionAt(this.cachedWords(n), raw ? pageMask(raw) : undefined, x, y);
  }

  cachedWords(n: number) {
    return this.text.wordsNow.get(n) ?? [];
  }

  getWords(n: number): Promise<Word[]> {
    const layer = this.text;
    let p = layer.words.get(n);
    if (!p) {
      p = this.extract(n, layer).catch(() => [] as Word[]);
      layer.words.set(n, p);
      void p.then((w) => {
        layer.wordsNow.set(n, w);
        if (layer === this.text) this.alignWords(n);
      });
    }
    return p;
  }

  private alignWords(n: number) {
    const page = this.entries.get(n)?.raw;
    const words = this.text.wordsNow.get(n);
    if (!page || !words || this.text.aligned.has(n)) return;
    this.text.aligned.add(n);
    alignInk(words, page);
  }

  private async extract(n: number, layer: TextLayer): Promise<Word[]> {
    if (n < 1 || n > this.count) return [];
    if (layer.cache?.pages.has(n)) {
      try {
        const json = await layer.cache.load(n);
        if (json) {
          const words = decodeScan(json);
          layer.recognized.add(n);
          layer.aligned.add(n);
          return words;
        }
      } catch { /* Fall back to the original page if the cache is unreadable. */ }
      layer.cache.pages.delete(n);
    }
    if (!this.doc.pdf) return this.doc.flow.words(n);
    const page = await this.doc.pdf.getPage(n);
    const base = page.getViewport({ scale: 1 });
    const { W, H } = this;
    const scale = Math.min(W / base.width, H / base.height);
    const vp = page.getViewport({ scale });
    const ox = Math.round((W - Math.round(vp.width)) / 2);
    const oy = Math.round((H - Math.round(vp.height)) / 2);
    const content = await page.getTextContent();
    const measure = makeCanvas(1, 1).getContext("2d")!;
    const words: Word[] = [];
    let line = 0;
    let lastY: number | null = null;
    let separated = true;
    for (const item of content.items) {
      if (!("str" in item)) continue;
      if (!item.str.trim()) {
        separated = true;
        if (item.hasEOL) lastY = null;
        continue;
      }
      const [a, b, c, d, e, f] = item.transform;
      const m = vp.transform;
      const x = m[0] * e + m[2] * f + m[4] + ox;
      const y = m[1] * e + m[3] * f + m[5] + oy;
      const style = content.styles[item.fontName];
      const h = (Math.hypot(c, d) || Math.hypot(a, b)) * scale;
      if (!h || !item.width) continue;
      const angle = Math.atan2(m[1] * a + m[3] * b, m[0] * a + m[2] * b);
      const cos = Math.cos(angle), sin = Math.sin(angle);
      if (lastY === null || Math.abs(y - lastY) > h * 0.45) line++;
      lastY = item.hasEOL ? null : y;
      measure.font = '100px "' + item.fontName + '", ' + (style?.fontFamily || "serif");
      const ascent = Math.min(0.92, Math.max(0.72, style?.ascent || 0.8));
      const descent = Math.min(0.24, Math.max(0.14, -(style?.descent || -0.2)));
      const total = measure.measureText(item.str).width || 1;
      const k = item.width * scale / total;
      for (const match of item.str.matchAll(/\S+/gu)) {
        const part = match[0];
        const start = measure.measureText(item.str.slice(0, match.index)).width;
        const stop = measure.measureText(item.str.slice(0, match.index + part.length)).width;
        const advance = (item.dir === "rtl" ? total - stop : start) * k;
        const length = (stop - start) * k;
        const depth = (ascent + descent) * h;
        const wx = x + advance * cos + ascent * h * sin + Math.min(0, length * cos) + Math.min(0, -depth * sin);
        const wy = y + advance * sin - ascent * h * cos + Math.min(0, length * sin) + Math.min(0, depth * cos);
        const ww = Math.abs(length * cos) + Math.abs(depth * sin);
        const wh = Math.abs(length * sin) + Math.abs(depth * cos);
        const prev = words.at(-1);
        if (!separated && !match.index && prev?.line === line && cos > 0.99 && Math.abs(wx - (prev.x + prev.w) * W) < h * 0.1) {
          prev.t += part;
          prev.w = Math.max(prev.w, (wx + ww) / W - prev.x);
        } else if (ww > 0 && wh > 0) {
          words.push({ t: part, x: wx / W, y: wy / H, w: ww / W, h: wh / H, line });
        }
      }
      separated = item.hasEOL || /\s$/.test(item.str);
    }
    const readable = readablePdfWords(words);
    if (readable.length !== words.length) layer.damaged.add(n);
    return readable;
  }

  releaseGraphics() {
    clearTimeout(this.prefetch);
    this.queue = [];
    this.pinned.clear();
    this.annotations = [];
    this.flash = this.draft = null;
    this.lining = this.previewSource = undefined;
    this.spreadPreview = undefined;
    this.entries.forEach((e) => e.texture.dispose());
    this.entries.clear();
    this.thumbnails.clear();
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.onVisibleChange = undefined;
    this.scans.stop();
    this.releaseGraphics();
    void this.doc.pdf?.loadingTask.destroy();
  }
}
