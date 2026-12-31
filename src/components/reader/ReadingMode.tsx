"use client";

import { useLanguage } from "@/lib/client/i18n";
import { Type, X } from "lucide-react";
import type { ReadingTrail } from "@/lib/client/readingTrail";
import { ReactNode, useLayoutEffect, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { PageStore } from "@/lib/client/pageStore";
import type { Spoken } from "@/lib/client/narration";
import { findRange, paragraphs, type Word } from "@/lib/client/pdf";
import { toolTouch } from "@/lib/client/sound";
import { FONTS, PAPERS, Settings } from "@/lib/client/settings";
import type { Annotation } from "@/lib/types";
import { SoundButton, SoundControls, PaperSwatches, ScanControls, TypographyControls } from "./SettingsPanel";
import { scanCanvas } from "@/lib/client/scans";

type Block = ReturnType<typeof paragraphs>[number];
type SelectionPart = { page: number; from: number; to: number };

// Для старых пометок без номера слова используем позицию сохранённого прямоугольника.
function textRange(a: Annotation, words: Word[]): [number, number] | null {
  const { quote, wordRange, rects } = a.data;
  if (wordRange) return wordRange;
  if (!quote) return null;
  const rect = rects?.[0];
  const parts = quote.trim().split(/\s+/);
  let best = Infinity;
  let index = -1;
  for (let i = 0; i < words.length; i++) {
    if (words[i].t !== parts[0] || !parts.every((part, j) => words[i + j]?.t === part)) continue;
    const d = rect ? Math.hypot(words[i].x - rect[0], words[i].y - rect[1]) : i;
    if (d < best) { best = d; index = i; }
  }
  return index < 0 ? findRange(words, quote) : [index, index + parts.length - 1];
}

function marked(block: Block, notes: { a: Annotation; range: [number, number] }[], spoken?: Spoken): ReactNode[] {
  const { text, spans } = block;
  const ranges = notes.flatMap(({ a, range }) => {
    const covered = spans.filter(s => s.index >= range[0] && s.index <= range[1]);
    return covered.length ? [{ at: covered[0].start, end: covered.at(-1)!.end, a }] : [];
  });
  const activeWords = spoken && spans.filter(s => s.index >= spoken.from && s.index <= spoken.to);
  const speech = activeWords?.length ? [activeWords[0].start, activeWords.at(-1)!.end] : [];
  const cuts = [...new Set([0, text.length, ...speech, ...ranges.flatMap(r => [r.at, r.end])])].sort((a, b) => a - b);
  return cuts.slice(1).map((end, i) => {
    const start = cuts[i];
    const active = ranges.filter(r => r.at <= start && r.end >= end);
    const highlight = active.findLast(r => r.a.type === "highlight");
    const line = active.findLast(r => r.a.type === "underline");
    const value = text.slice(start, end);
    const playing = start >= speech[0] && end <= speech[1];
    if (!line && !highlight && !playing) return value;
    return (
      <mark key={start} data-spoken={playing || undefined} style={{
        background: playing ? "#f6bd3c80" : highlight ? highlight.a.color + "77" : "none", color: "inherit", borderRadius: 3,
        textDecoration: line ? "underline " + (line.a.data.style === "wavy" ? "wavy 1.5px " : "2px ") + line.a.color : undefined,
        textUnderlineOffset: 4,
      }}>{value}</mark>
    );
  });
}

// DOM-диапазон может начинаться внутри существующей пометки или идти справа налево.
function selectedWords(root: HTMLElement, range: Range, store: PageStore) {
  const result: SelectionPart[] = [];
  for (const section of root.querySelectorAll<HTMLElement>("[data-page]")) {
    if (!range.intersectsNode(section)) continue;
    const page = Number(section.dataset.page);
    const blocks = paragraphs(store.cachedWords(page));
    let from: number | undefined, to = 0;
    for (const el of section.querySelectorAll<HTMLElement>("[data-block]")) {
      if (!range.intersectsNode(el)) continue;
      const block = blocks[Number(el.dataset.block)];
      if (!block) continue;
      const offset = (node: Node, index: number, fallback: number) => {
        if (!el.contains(node)) return fallback;
        const prefix = document.createRange();
        prefix.selectNodeContents(el);
        prefix.setEnd(node, index);
        return prefix.toString().length;
      };
      const start = offset(range.startContainer, range.startOffset, 0);
      const end = offset(range.endContainer, range.endOffset, block.text.length);
      for (const span of block.spans) {
        if (span.end <= start || span.start >= end) continue;
        from ??= span.index;
        to = span.index;
      }
    }
    if (from !== undefined) result.push({ page, from, to });
  }
  return result;
}

function PageText({ n, store, notes, settings, spoken }: { n: number; store: PageStore; notes: Annotation[]; settings: Settings; spoken?: Spoken }) {
  const { tr } = useLanguage();
  const [blocks, setBlocks] = useState<Block[] | null>(null);
  const [image, setImage] = useState<HTMLCanvasElement>();
  const page = useRef<HTMLCanvasElement>(null);
  const section = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (spoken) section.current?.querySelector("[data-spoken]")?.scrollIntoView({ block: "center" });
  }, [spoken, blocks]);
  const { scanEnabled, scanColors, scanContrast, scanBackground, paper } = settings;
  useEffect(() => {
    if (!image || !page.current) return;
    const source = scanEnabled ? scanCanvas(image, { scanColors, scanContrast, scanBackground }, PAPERS[paper].paper) : image;
    page.current.getContext("2d")!.drawImage(source, 0, 0);
  }, [image, scanEnabled, scanColors, scanContrast, scanBackground, paper]);

  useEffect(() => {
    let dead = false;
    const unsubscribe = store.scans.subscribe(page => {
      if (page !== n || !store.hasScan(n)) return;
      const text = paragraphs(store.cachedWords(n));
      if (text.length) setBlocks(text);
    });
    void store.getWords(n).then(async (words) => {
      const p = paragraphs(words);
      if (dead) return;
      setBlocks(p);
      if (!p.length) {
        const c = await store.renderRaw(n, 1100, Math.round(1100 * store.aspect));
        if (!dead) setImage(c);
      }
    });
    return () => {
      dead = true;
      unsubscribe();
    };
  }, [n, store]);

  const words = store.cachedWords(n);
  const marks = notes.flatMap(a => {
    const range = textRange(a, words);
    return range ? [{ a, range }] : [];
  });
  return (
    <section ref={section} data-page={n} data-ready={!!blocks?.length || !!image} className="min-h-40">
      {blocks === null && <p className="animate-pulse opacity-30">{tr("Перепечатываем страницу…")}</p>}
      {blocks?.map((b, i) =>
        b.heading ? (
          <h3 data-block={i} key={i} className="mb-4 mt-8 text-center text-[1.3em] font-semibold leading-snug">
            {marked(b, marks, spoken)}
          </h3>
        ) : (
          <p data-block={i} key={i} className="indent-[1.6em]" style={{ hyphens: "auto" }}>
            {marked(b, marks, spoken)}
          </p>
        ),
      )}
      {image && !blocks?.length && <canvas ref={page} width={image.width} height={image.height} aria-label={tr("Страница {0}", n)}
        className={scanEnabled ? "w-full rounded" : "w-full rounded mix-blend-multiply"} />}
      {notes
        .filter((a) => a.type === "note")
        .map((a) => (
          <aside key={a.id} className="my-3 border-l-4 pl-3 font-['Caveat'] text-[1.2em] leading-tight" style={{ borderColor: a.color }}>
            {a.data.text}
          </aside>
        ))}
      <div className="my-6 flex items-center gap-3 text-xs opacity-35">
        <span className="h-px flex-1 bg-current" />
        {n}
        <span className="h-px flex-1 bg-current" />
      </div>
    </section>
  );
}

export default function ReadingMode({
  spoken,
  trail,
  pinButton,
  store,
  start,
  settings,
  update,
  annotations,
  onClose,
  onPage,
  onHighlight,
}: {
  spoken: Spoken | null;
  store: PageStore;
  start: number;
  trail: ReadingTrail | null;
  pinButton: React.ReactNode;
  settings: Settings;
  update: (p: Partial<Settings>) => void;
  annotations: Annotation[];
  onClose: () => void;
  onPage: (n: number) => void;
  onHighlight: (page: number, from: number, to: number, color: string) => void;
}) {
  const { tr } = useLanguage();
  const [resume] = useState(() => trail?.anchor?.page === start ? trail.anchor : null);
  const [from, setFrom] = useState(resume ? Math.max(1, start - 1) : start);
  const restoring = useRef(!!resume);
  const language = useSyncExternalStore(store.scans.subscribe, store.scanLanguage);
  const [to, setTo] = useState(Math.min(store.count, start + 3));
  const [page, setPage] = useState(start);
  const [panel, setPanel] = useState(false);
  const [sel, setSel] = useState<SelectionPart[]>([]);
  const scroller = useRef<HTMLDivElement>(null);
  const paper = PAPERS[settings.paper];
  // A short page can be entirely visible without generating a scroll event.
  // Keep it mounted and retain the spoken page number after stopping playback.
  if (spoken && spoken.page !== page) setPage(spoken.page);
  if (spoken && spoken.page > to) setTo(Math.min(store.count, spoken.page + 2));

  useEffect(() => {
    const change = () => {
      const selection = window.getSelection();
      const root = scroller.current;
      setSel(root && selection?.rangeCount && !selection.isCollapsed && selection.toString().trim()
        ? selectedWords(root, selection.getRangeAt(0), store) : []);
    };
    document.addEventListener("selectionchange", change);
    return () => document.removeEventListener("selectionchange", change);
  }, [store]);

  // Wait for the asynchronous text or scan above the anchor before measuring.
  useLayoutEffect(() => {
    if (!resume) return;
    const el = scroller.current!;
    const restore = () => {
      const section = el.querySelector<HTMLElement>('[data-page="' + resume.page + '"]');
      if (!section || section.dataset.ready !== "true" ||
          section.previousElementSibling?.getAttribute("data-ready") === "false") return;
      const block = section.querySelector<HTMLElement>('[data-block="' + resume.block + '"]') ?? section;
      const rect = block.getBoundingClientRect();
      el.scrollTop += rect.top + rect.height * resume.fraction - el.getBoundingClientRect().top - el.clientHeight * .3;
      restoring.current = false;
      block.classList.add("resume-block");
      observer.disconnect();
    };
    const observer = new MutationObserver(restore);
    observer.observe(el, { subtree: true, attributes: true, attributeFilter: ["data-ready"], childList: true });
    restore();
    return () => observer.disconnect();
  }, [resume]);

  const scroll = () => {
    if (restoring.current) return;
    const el = scroller.current!;
    if (el.scrollTop + el.clientHeight > el.scrollHeight - 900) setTo((t) => Math.min(store.count, Math.max(t, from) + (el.querySelector(".animate-pulse") ? 0 : 2)));
    const line = el.getBoundingClientRect().top + el.clientHeight * 0.3;
    for (const s of el.querySelectorAll<HTMLElement>("[data-page]")) {
      const r = s.getBoundingClientRect();
      if (r.top > line || r.bottom <= line || s.dataset.ready !== "true") continue;
      const n = Number(s.dataset.page);
      if (spoken) break;
      setPage(n);
      onPage(n);
      if (trail) {
        const block = Array.from(s.querySelectorAll<HTMLElement>("[data-block]")).find(b => {
          const box = b.getBoundingClientRect();
          return box.top <= line && box.bottom > line;
        });
        const box = block?.getBoundingClientRect() ?? r;
        trail.setAnchor({ page: n, block: block ? Number(block.dataset.block) : -1, fraction: (line - box.top) / box.height });
      }
      break;
    }
  };

  const earlier = () => {
    const el = scroller.current!;
    const height = el.scrollHeight;
    const top = el.scrollTop;
    setFrom((f) => Math.max(1, f - 2));
    setTimeout(() => (el.scrollTop = top + el.scrollHeight - height), 250);
  };

  return (
    <div className="rise absolute inset-0 z-20" style={{ background: paper.paper, color: paper.ink }}>
      <div
        ref={scroller}
        onScroll={scroll}
        className="h-full overflow-y-auto px-5 pb-32 pt-20"
        style={{ filter: `brightness(${Math.min(1.08, 0.55 + settings.brightness * 0.45)})` }}
      >
        <article
          className="mx-auto select-text"
          style={{
            fontFamily: FONTS[settings.font].css,
            fontSize: settings.fontSize,
            lineHeight: settings.lineHeight,
            maxWidth: `${settings.measure}ch`,
            textAlign: settings.justify ? "justify" : "left",
          }}
        >
          {from > 1 && (
            <button className="mx-auto mb-6 block cursor-pointer text-sm underline opacity-60" onClick={earlier}>
              {tr("Показать предыдущие страницы")}
            </button>
          )}
          {Array.from({ length: to - from + 1 }, (_, i) => from + i).map((n) => (
            <PageText key={language + n} n={n} store={store} settings={settings} spoken={spoken?.page === n ? spoken : undefined} notes={annotations.filter((a) => a.page === n)} />
          ))}
          {to < store.count ? (
            <button className="mx-auto block cursor-pointer text-sm underline opacity-60" onClick={() => setTo((t) => Math.min(store.count, t + 3))}>
              {tr("Читать дальше")}
            </button>
          ) : (
            <p className="text-center text-2xl opacity-50">❦</p>
          )}
        </article>
      </div>

      <div className="pointer-events-none absolute inset-x-0 top-0 flex justify-between p-3 max-[420px]:p-1 max-[420px]:[&_.icon-btn]:w-[9vw]">
        <div className="glass pointer-events-auto flex rounded-full">
          <button className="icon-btn" onClick={onClose} aria-label={tr("Вернуться к книге")} title={tr("Вернуться к книге (T)")}>
            <X size={20} />
          </button>
          {pinButton}
        </div>
        <span className="glass rounded-full px-4 py-2 text-sm text-white max-[360px]:px-1 max-[360px]:text-xs">
          {spoken?.page ?? page} / {store.count}
        </span>
        <div className="glass pointer-events-auto flex rounded-full">
          <SoundButton s={settings} update={update} />
          <button className="icon-btn" data-on={panel} onClick={() => setPanel((v) => !v)} aria-label={tr("Шрифт и цвет")}>
            <Type size={19} />
          </button>
        </div>
      </div>

      {panel && (
        <div className="glass slidein thin-scroll absolute right-3 top-16 max-h-[75%] w-[min(330px,calc(100vw-24px))] overflow-y-auto rounded-3xl p-4 text-[#f1ece2]">
          <TypographyControls s={settings} update={update} />
          <div className="mt-4">
            <PaperSwatches s={settings} update={update} />
            <ScanControls s={settings} update={update} />
            <details className="mt-4">
              <summary className="cursor-pointer text-sm">{tr("Звук и отклик")}</summary>
              <SoundControls s={settings} update={update} />
            </details>
          </div>
        </div>
      )}

      {sel.length > 0 && (
        <div className="glass absolute bottom-6 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-full px-4 py-2 text-sm text-white">
          {tr("Выделить:")}
          {["#f7d648", "#8fd98a", "#ff8fb4", "#8ec5ff"].map((c) => (
            <button
              key={c}
              className="h-7 w-7 cursor-pointer rounded-full"
              style={{ background: c }}
              aria-label={tr("Выделить цветом {0}", c)}
              onPointerDown={(e) => {
                e.preventDefault();
                toolTouch("highlight");
                if (settings.haptics && e.pointerType === "touch") navigator.vibrate?.(8);
                for (const part of sel) onHighlight(part.page, part.from, part.to, c);
                window.getSelection()?.removeAllRanges();
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
}
