"use client";

import ScanTools from "./ScanTools";
import { useLanguage } from "@/lib/client/i18n";
import { KIND, markQuote } from "@/lib/client/markLabels";
import { History, Download, Pin, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { PageStore } from "@/lib/client/pageStore";
import { findRange, OutlineItem, Rect, rectsForRange, type Word } from "@/lib/client/pdf";
import type { Annotation } from "@/lib/types";

export type SideTab = "toc" | "marks" | "notes" | "search";

function Excerpt({ mark, store }: { mark: Annotation; store: PageStore }) {
  const { tr } = useLanguage();
  const preview = useRef<HTMLCanvasElement>(null);
  const [quote, setQuote] = useState(() => markQuote(mark, store.cachedWords(mark.page)));
  useEffect(() => {
    const canvas = preview.current;
    if (!canvas) return;
    let stopped = false;
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(e => e.isIntersecting)) return;
      observer.disconnect();
      void store.getWords(mark.page).then(words => {
        if (stopped) return;
        const text = markQuote(mark, words);
        if (text) setQuote(text);
        else return store.markPreview(mark, canvas);
      }).catch(() => { if (!stopped) canvas.hidden = true; });
    }, { rootMargin: "160px" });
    observer.observe(canvas);
    return () => { stopped = true; observer.disconnect(); };
  }, [mark, store]);

  if (quote) return <span className="line-clamp-3 break-words font-['PT_Serif'] text-sm leading-5" title={quote}>{quote}</span>;
  if (mark.data.text) return null;
  return <canvas ref={preview} width={240} height={48} aria-label={tr("Фрагмент страницы {0}", mark.page)}
    className="max-h-32 w-full rounded-md object-contain object-left" />;
}

interface Result {
  page: number;
  before: string;
  match: string;
  after: string;
  rects: Rect[];
}

function Search({ store, pages, onJump, onClose }: { onClose: () => void; pages: number[]; store: PageStore; onJump: (page: number, rects: Rect[]) => void }) {
  const { tr } = useLanguage();
  const [q, setQ] = useState("");
  const language = useSyncExternalStore(store.scans.subscribe, store.scanLanguage);
  return <>
    <input autoFocus className="field mb-3" placeholder={tr("Искать в книге…")} value={q}
      onChange={e => setQ(e.target.value)} />
    {store.canScan && <ScanTools store={store} pages={pages} onClose={onClose} />}
    {q.trim().length >= 2 && <SearchResults key={language + ":" + q} store={store} q={q} onJump={onJump} />}
  </>;
}

function SearchResults({ store, q, onJump }: {
  store: PageStore; q: string; onJump: (page: number, rects: Rect[]) => void;
}) {
  const { tr } = useLanguage();
  const [results, setResults] = useState<Result[]>([]);
  const [scanned, setScanned] = useState(0);

  useEffect(() => {
    let dead = false;
    const query = q.trim().toLowerCase();
    const found = new Map<number, Result>();
    let visited = 0;
    function match(page: number, words: Word[]) {
      const range = findRange(words, query);
      if (!range) return found.delete(page);
      if (found.size >= 120 && !found.has(page)) return;
      const join = (a: number, b: number) => words.slice(Math.max(0, a), b).map(w => w.t).join(" ");
      found.set(page, {
        page,
        before: join(range[0] - 5, range[0]),
        match: join(range[0], range[1] + 1),
        after: join(range[1] + 1, range[1] + 7),
        rects: rectsForRange(words, range[0], range[1]),
      });
      return true;
    }
    const show = () => setResults([...found.values()].sort((a, b) => a.page - b.page));
    // Recheck only pages the search already passed before OCR finished.
    const unsubscribe = store.scans.subscribe(page => {
      if (page && page <= visited && match(page, store.cachedWords(page))) show();
    });
    const timer = setTimeout(async () => {
      for (let n = 1; n <= store.count && !dead && found.size < 120; n++) {
        const words = await store.getWords(n);
        if (dead) return;
        match(n, words);
        visited = n;
        if (n % 8 === 0) {
          setScanned(n);
          show();
        }
      }
      if (!dead) {
        show();
        setScanned(store.count);
      }
    }, 300);
    return () => {
      dead = true;
      unsubscribe();
      clearTimeout(timer);
    };
  }, [q, store]);

  return (
    <>
      <p className="mb-2 text-xs text-white/40">
        {scanned < store.count ? tr("Просмотрено {0} из {1}…", scanned, store.count) : results.length ? tr("Найдено страниц: {0}", results.length) : tr("Совпадений нет.")}
      </p>
      {results.map((r) => (
        <button key={r.page} className="mb-1 block w-full cursor-pointer rounded-xl p-2 text-left text-sm hover:bg-white/8" onClick={() => onJump(r.page, r.rects)}>
          <span className="text-xs text-[#c4a362]">{tr("стр.")} {r.page}</span>
          <span className="block font-['PT_Serif'] text-white/70">
            …{r.before} <mark className="bg-[#d8bc7a]/40 text-white">{r.match}</mark> {r.after}…
          </span>
        </button>
      ))}
    </>
  );
}

export default function SidePanel({
  tab,
  onTab,
  onClose,
  store,
  outline,
  annotations,
  title,
  onJump,
  onUpdate,
  onDelete,
  onHistory,
  onBackup,
  onRestore,
  held,
  onPin,
  visiblePages,
}: {
  tab: SideTab;
  onTab: (t: SideTab) => void;
  onClose: () => void;
  store: PageStore;
  outline: OutlineItem[];
  annotations: Annotation[];
  title: string;
  onJump: (page: number, rects?: Rect[]) => void;
  onUpdate: (a: Annotation) => void;
  onDelete: (a: Annotation) => void;
  onHistory: (a: Annotation) => void;
  onBackup: () => void;
  onRestore: (file: File) => Promise<void>;
  held: number | null;
  onPin: (page: number | null) => void;
  visiblePages: number[];
}) {
  const { tr } = useLanguage();
  const marks = annotations.filter((a) => a.type === "bookmark").sort((a, b) => a.page - b.page);
  const notes = annotations.filter((a) => a.type !== "bookmark").sort((a, b) => a.page - b.page);

  const exportNotes = async () => {
    const lines = [`# ${title}`, ""];
    for (const a of [...annotations].sort((x, y) => x.page - y.page)) {
      const quote = a.data.quote || (a.type !== "note" && a.type !== "bookmark" && markQuote(a, await store.getWords(a.page)));
      if (!quote && (a.type === "pen" || a.type === "pencil")) continue;
      lines.push(tr("## Стр. {0} — {1}", a.page, tr(KIND[a.type])));
      if (quote) lines.push(`> ${quote}`);
      if (a.data.text || a.data.label) lines.push(a.data.text ?? a.data.label ?? "");
      lines.push("");
    }
    const url = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/markdown" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = tr("{0} — заметки.md", title.slice(0, 60));
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <aside className="glass slidein absolute bottom-3 left-3 top-3 z-30 flex w-[min(340px,calc(100vw-24px))] flex-col rounded-3xl">
      <div className="flex flex-wrap items-center gap-1 p-2">
        {(
          [
            ["toc", tr("Главы")],
            ["marks", tr("Закладки")],
            ["notes", tr("Заметки")],
            ["search", tr("Поиск")],
          ] as const
        ).map(([k, label]) => (
          <button key={k} onClick={() => onTab(k)} className={`cursor-pointer rounded-full px-1.5 py-1.5 text-[13px] ${tab === k ? "bg-white/15" : "text-white/55"}`}>
            {label}
          </button>
        ))}
        <button className="icon-btn ml-auto" onClick={onClose} aria-label={tr("Закрыть")}>
          <X size={20} />
        </button>
      </div>
      <div className="thin-scroll flex-1 overflow-y-auto px-3 pb-4">
        {tab === "toc" &&
          (outline.length ? (
            outline.map((o, i) => (
              <button
                key={i}
                className="flex w-full cursor-pointer items-baseline gap-2 rounded-lg py-2 pr-2 text-left font-['PT_Serif'] text-sm hover:bg-white/8"
                style={{ paddingLeft: 8 + o.level * 16 }}
                onClick={() => onJump(o.page)}
              >
                <span className="flex-1">{o.title}</span>
                <span className="text-white/35">{o.page}</span>
              </button>
            ))
          ) : (
            <>
              <p className="mb-3 text-sm text-white/45">{tr("В книге нет оглавления. Перейдите по страницам:")}</p>
              <div className="grid grid-cols-5 gap-1">
                {Array.from({ length: Math.min(store.count, 500) }, (_, i) => (
                  <button key={i} className="cursor-pointer rounded-md bg-white/5 py-2 text-xs hover:bg-white/15" onClick={() => onJump(i + 1)}>
                    {i + 1}
                  </button>
                ))}
              </div>
            </>
          ))}

        {tab === "marks" && (
          <div className="mb-3 rounded-xl bg-[#d8bc7a]/10 p-3">
            <p className="mb-2 text-sm text-[#ebd4a1]">{tr("Виртуальный палец")}</p>
            <p className="mb-3 text-xs text-white/70">{tr("Закрепите страницу. Удерживайте Q или нажмите на булавку вверху, чтобы заглянуть.")}</p>
            <div className="flex flex-wrap gap-2">
              {visiblePages.map(n => (
                <button key={n} className="btn-ghost !px-2 !py-1 text-xs" onClick={() => onPin(held === n ? null : n)}>
                  {held === n ? tr("Открепить стр. {0}", n) : tr("Закрепить стр. {0}", n)}
                </button>
              ))}
            </div>
          </div>
        )}
        {tab === "marks" &&
          (marks.length ? (
            marks.map((m) => (
              <div key={m.id} className="mb-2 flex items-center gap-2 rounded-xl bg-white/5 p-2">
                <button className="h-10 w-9 flex-none cursor-pointer rounded-md text-xs font-bold text-white" style={{ background: m.color }} onClick={() => onJump(m.page)}>
                  {m.page}
                </button>
                <input
                  className="min-w-0 flex-1 bg-transparent text-sm outline-none"
                  placeholder={tr("Подпишите закладку")}
                  defaultValue={m.data.label ?? ""}
                  maxLength={100}
                  onBlur={(e) => e.target.value !== (m.data.label ?? "") && onUpdate({ ...m, data: { ...m.data, label: e.target.value } })}
                />
                <button className="icon-btn !h-8 !w-8" data-on={held === m.page}
                  onClick={() => onPin(held === m.page ? null : m.page)}
                  aria-label={held === m.page ? tr("Открепить стр. {0}", m.page) : tr("Закрепить стр. {0}", m.page)}>
                  <Pin size={15} />
                </button>
                <button className="icon-btn !h-8 !w-8" onClick={() => onDelete(m)} aria-label={tr("Удалить")}>
                  <Trash2 size={15} />
                </button>
              </div>
            ))
          ) : (
            <p className="text-sm text-white/45">{tr("Нажмите на значок закладки или клавишу B — шёлковый флажок появится на обрезе книги.")}</p>
          ))}

        {tab === "notes" && (
          <>
            <div className="mb-3 grid grid-cols-2 gap-2 text-center text-xs">
              <button className="btn-ghost" onClick={onBackup}>{tr("Сохранить JSON")}</button>
              <button className="btn-ghost" onClick={() => {
                const input = document.createElement("input");
                input.type = "file";
                input.accept = ".json,application/json";
                input.onchange = () => {
                  const file = input.files?.[0];
                  if (file) void onRestore(file);
                };
                input.click();
              }}>{tr("Загрузить JSON")}</button>
            </div>
            <p className="mb-3 text-xs text-white/60">{tr("JSON содержит позицию и пометки без шифрования. Сохраните книгу отдельно.")} {tr("В копию входят и удалённые пометки.")}</p>
            {annotations.length > 0 && (
              <button className="btn-ghost mb-3 flex w-full items-center justify-center gap-2 text-sm" onClick={exportNotes}>
                <Download size={15} /> {tr("Выгрузить пометки книги")}
              </button>
            )}
            {notes.length === 0 && <p className="text-sm text-white/45">{tr("Здесь появятся выделения, заметки и рисунки.")}</p>}
            {notes.map((a) => (
              <div key={a.id} className="mb-2 flex gap-2 rounded-xl bg-white/5 p-2">
                <span className="w-1 flex-none rounded-full" style={{ background: a.color }} />
                <button className="min-w-0 flex-1 cursor-pointer text-left" onClick={() => onJump(a.page, a.data.rects)}>
                  <Excerpt key={a.revision ?? a.updatedAt} mark={a} store={store} />
                  {a.data.text && <span className="block whitespace-pre-wrap font-['Caveat'] text-xl leading-6">{a.data.text}</span>}
                  <span className="mt-1 block text-xs text-white/55">
                    {tr("стр.")} {a.page} · {tr(KIND[a.type])}
                  </span>
                </button>
                {a.type === "note" && <button className="icon-btn !h-8 !w-8" aria-label={tr("История изменений")}
                  title={tr("История изменений")} onClick={() => onHistory(a)}><History size={16} /></button>}
                <button className="icon-btn !h-8 !w-8" onClick={() => onDelete(a)} aria-label={tr("Удалить")}>
                  <Trash2 size={15} />
                </button>
              </div>
            ))}
          </>
        )}

        {tab === "search" && <Search onClose={onClose} pages={visiblePages} store={store} onJump={onJump} />}
      </div>
    </aside>
  );
}
