"use client";

import { useLanguage } from "@/lib/client/i18n";
import {
  Bookmark,
  BookOpenText,
  ChevronLeft,
  ChevronRight,
  CornerUpLeft,
  Lightbulb,
  LayoutGrid,
  List,
  Pin,
  FileText,
  Headphones,
  Plus,
  Redo2,
  Search,
  Settings,
  Undo2,
} from "lucide-react";
import { approval, authorized } from "@/lib/client/privacy";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { basePath, cloudCode, watchCloud, getBook as readSnapshot, navigate, patchBook } from "@/lib/client/api";
import { versionOf } from "@/lib/client/conflicts";
import { UpdateIndicator } from "../AppUpdate";
import { useOnline } from "../OfflineApp";
import { remoteLibrary } from "@/lib/client/storage";
import { createJournal } from "@/lib/client/journal";
import { overlay, type Outbox } from "@/lib/client/outbox";
import { releaseReader, restoreScanNavigation, takeScan } from "@/lib/client/backgroundScans";
import { openFromShelf, showCover } from "@/lib/client/bookOpening";
import { downloadBackup, restore } from "@/lib/client/backup";
import { ensureFonts } from "@/lib/client/fonts";
import { markQuote } from "@/lib/client/markLabels";
import type { PageStore } from "@/lib/client/pageStore";
import { loadLinen } from "@/lib/client/binding";
import { rememberCover } from "@/lib/client/coverArt";
import { openBook, bookOutline } from "@/lib/client/books";
import { selectionData, OutlineItem, Rect } from "@/lib/client/pdf";
import { soundLevel, LIGHTS, localSettings, Settings as Prefs } from "@/lib/client/settings";
import { applyMix, startAmbience } from "@/lib/client/sound";
import { useSettings } from "@/lib/client/useSettings";
import type { BookScene, Tool } from "@/lib/three/BookScene";
import type { Annotation, BookMeta } from "@/lib/types";
import { INK_COLORS, MARK_COLORS, NoteEditor, type NoteDraft } from "./Popovers";
import ReadingHistory, { HistoryButton, loadTrail, useReadingTrail } from "./ReadingHistory";
import type { ReadingTrail } from "@/lib/client/readingTrail";
import ReadingMode from "./ReadingMode";
import ReadAloud from "./ReadAloud";
import type { Spoken } from "@/lib/client/narration";
import NoteHistory from "../NoteHistory";
import SinglePage from "./SinglePage";
import HeldPage from "./HeldPage";
import BookMap from "./BookMap";
import BookTabs from "./BookTabs";
import SettingsPanel, { SoundButton } from "./SettingsPanel";
import { ScanBadge } from "./ScanTools";
import SidePanel, { SideTab } from "./SidePanel";
import ToolTray, { TOOL_KEYS } from "./ToolTray";
import { FullscreenButton, PanelsButton } from "./ViewControls";
import { useAnnotations } from "./useAnnotations";

const UNDERLINE_COLORS = ["#c0392b", ...MARK_COLORS];
const BOOKMARK_COLORS = ["#b3262f", "#1f6b5a", "#2d4a8a", "#a86a12", "#6d2f7a"];

export default function Reader({ id }: { id: string }) {
  const { tr } = useLanguage();
  const router = useRouter();
  const online = useOnline();
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<BookScene | null>(null);
  const [settings, update] = useSettings(id);
  const [book, setBook] = useState<BookMeta | null>(null);
  const [store, setStore] = useState<PageStore | null>(null);
  const [outline, setOutline] = useState<OutlineItem[]>([]);
  const coverHost = useRef<HTMLDivElement>(null);
  const [error, setError] = useState("");
  const [toast, setToast] = useState("");
  const [page, setPage] = useState(1);
  const [held, setHeld] = useState<number | null>(null);
  const [mapOpen, setMapOpen] = useState(false);
  const [peek, setPeek] = useState<"hold" | "click" | null>(null);
  const pin = useCallback((target: number | null) => {
    setPeek(null);
    setHeld(target);
    const key = "bookworm.pin." + id;
    try {
      if (target) sessionStorage.setItem(key, String(target));
      else sessionStorage.removeItem(key);
    } catch { /* Keep the in-memory pin if tab storage is unavailable. */ }
    setToast(target ? tr("Закреплена стр. {0} · Удерживайте Q", target) : tr("Страница откреплена"));
  }, [id, tr]);
  const [spread, setSpread] = useState(0);
  const [single, setSingle] = useState(false);
  const [ui, setUi] = useState(true);
  const [side, setSide] = useState<SideTab | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [reading, setReading] = useState(false);
  const [narrating, setNarrating] = useState(false);
  const [spoken, setSpoken] = useState<Spoken | null>(null);
  const [tool, setTool] = useState<Tool>("hand");
  const [toolOptions, setToolOptions] = useState(false);
  const [colors, setColors] = useState<Record<Tool, string>>({
    hand: "#d9b995",
    pen: "#1d3a8a",
    pencil: "#2b2b2b",
    highlight: "#f7d648",
    underline: UNDERLINE_COLORS[0],
    note: "#f7d648",
    eraser: "#eceae4",
  });
  const [width, setWidth] = useState(0.004);
  // Underline style for new marks (straight or wavy), remembered in this browser.
  const [wavy, setWavy] = useState(() => {
    try { return localStorage.getItem("bookworm.underlineWavy") === "1"; } catch { return false; }
  });
  const pickWavy = useCallback((on: boolean) => {
    setWavy(on);
    try { localStorage.setItem("bookworm.underlineWavy", on ? "1" : "0"); } catch { /* Session only */ }
  }, []);
  const refreshMarks = useRef<() => void>(() => {});
  const [historyNote, setHistoryNote] = useState<Annotation | null>(null);
  const [note, setNote] = useState<NoteDraft | null>(null);
  const [returnTo, setReturnTo] = useState<number | null>(null);
  const [remote, setRemote] = useState<{ page: number } | null>(null);
  const [leaving, setLeaving] = useState(false);
  const [scrub, setScrub] = useState<number | null>(null);
  const seen = useRef("");
  const flashTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const outbox = useRef<Outbox | null>(null);
  const [failed, setFailed] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [unsafe, setUnsafe] = useState(false);
  const digest = useRef("");
  const position = useRef(1);
  const notes = useAnnotations(outbox);
  const [trail, setTrail] = useState<ReadingTrail | null>(null);
  const [resumeZoom, setResumeZoom] = useState(false);
  const [textVersion, setTextVersion] = useState(0);
  const { open: historyOpen, setOpen: showHistory, skip } = useReadingTrail(id, trail, scene, page,
    reading ? "text" : sheetOpen ? "sheet" : "book",
    !!(mapOpen || side || peek || note || showSettings || historyNote || scrub !== null), leaving);
  const { create, update: commit, step, snapshot } = notes;

  const settingsRef = useRef<Prefs>(settings);
  const createMark = useCallback((mark: Parameters<typeof create>[0]) => {
    if (mark.type === "underline" && wavy) mark = { ...mark, data: { ...mark.data, style: "wavy" } };
    const quote = store && !mark.data.quote && markQuote(mark, store.cachedWords(mark.page));
    create(quote ? { ...mark, data: { ...mark.data, quote } } : mark);
  }, [store, create, wavy]);
  const createRef = useRef(createMark);
  const commitRef = useRef(commit);
  useEffect(() => {
    settingsRef.current = settings;
    createRef.current = createMark;
    commitRef.current = commit;
  }, [settings, createMark, commit]);

  useLayoutEffect(() => {
    if (coverHost.current) showCover(id, coverHost.current);
  }, [id]);

  /* ---------- загрузка книги и запуск сцены ---------- */
  useEffect(() => {
    let dead = false;
    let pages: PageStore | null = null;
    let engine: BookScene | null = null;
    (async () => {
      // Let a cancelled mount leave the prepared file for the live reader.
      await Promise.resolve();
      if (dead) return;
      const [{ data, input, hash, PageStore, BookScene }, { queue, edits }] = await Promise.all([
        openFromShelf(id), createJournal(id, (failed, unsafe) => { setFailed(failed); setUnsafe(unsafe); }, stamp => { seen.current = stamp; }),
        ensureFonts(), loadLinen(), restoreScanNavigation(),
      ]);
      if (dead) return;
      outbox.current = queue;
      for (const edit of edits) {
        if (typeof edit.value === "number") data.book.lastPage = edit.value;
        queue.add(edit, true);
      }
      position.current = data.book.lastPage;
      let savedPin = 0;
      try { savedPin = Number(sessionStorage.getItem("bookworm.pin." + id)); }
      catch { /* Tab storage is optional. */ }
      setHeld(Number.isInteger(savedPin) && savedPin > 0 && savedPin <= data.book.pageCount ? savedPin : null);
      setBook(data.book);
      seen.current = `${data.book.lastPage}|${data.book.lastDevice}`;
      digest.current = hash;
      pages = takeScan(id, digest.current) ?? null;
      if (!pages) {
        const doc = await openBook(input);
        if (dead || !host.current) return void doc.pdf?.loadingTask.destroy();
        pages = new PageStore(doc, data.book, settingsRef.current.paper ?? localSettings().paper);
        await pages.init(data.book.id, digest.current);
      }
      const doc = pages.doc;
      await pages.getWords(data.book.lastPage);
      if (dead || !host.current) return;
      const cover = await rememberCover(data.book.id, doc, data.book.coverJpeg);
      if (dead || !host.current) return;
      engine = new BookScene(
        host.current,
        pages,
        settingsRef.current,
        {
          onSpread: (spread, page, single) => {
            setSpread(spread);
            setSingle(single);
            setPage(page);
            setNote(null);
          },
          onNoteOpen: (a, x, y) => setNote({ x, y, page: a.page, existing: a }),
          onNotePlace: (p, px, py, x, y) => setNote({ x, y, page: p, px, py }),
          onCreate: (a) => createRef.current(a),
          onErase: (aid) => commitRef.current(aid, null),
          onJump: target => {
            if (dead || !engine) return;
            const from = engine.currentPage;
            if (target !== from) {
              skip();
              setReturnTo(old => old === target ? null : old ?? from);
            }
            setUi(true);
            engine.goTo(target);
            setPage(target);
          },
          onTapCenter: () => {
            setUi((v) => !v);
            setToolOptions(false);
            setNote(null);
          },
        },
        data.book,
        data.book.lastPage,
        cover,
      );
      scene.current = engine;
      snapshot()(overlay(data.annotations, edits));
      const requested = Number(location.hash.match(/^#page=(\d+)$/)?.[1]);
      const resume = loadTrail(id, pages.count, data.book.lastPage);
      if (Number.isInteger(requested) && requested >= 1 && requested <= pages.count) {
        if (requested !== data.book.lastPage) setReturnTo(data.book.lastPage);
        engine.goTo(requested);
        setPage(requested);
        history.replaceState(history.state, "", location.pathname + location.search);
      } else {
        setPage(data.book.lastPage);
        setReading(resume.view === "text");
        setSheetOpen(resume.view === "sheet");
        if (resume.view === "book" && resume.camera) {
          engine.restoreViewport(resume.camera);
          setResumeZoom(true);
        } else if (resume.view === "book" && data.book.lastPage > 1 && !settingsRef.current.reducedMotion) {
          const n = data.book.lastPage;
          pages.setFlash({ page: n, rects: [[n % 2 ? .974 : .012, .08, .014, .84]] });
          flashTimer.current = setTimeout(() => pages?.setFlash(null), 3000);
        }
      }
      setTrail(resume);
      setStore(pages);
      void bookOutline(doc).then((o) => !dead && setOutline(o));
      if (!remoteLibrary() || !data.book.lastOpenedAt)
        void patchBook(id, { lastOpenedAt: new Date().toISOString(), lastDevice: "opened" }).catch(() => {});
    })().catch((e) => !dead && setError((e as Error).message));
    return () => {
      dead = true;
      scene.current = null;
      engine?.dispose();
      if (pages) releaseReader(pages);
      clearTimeout(flashTimer.current);
    };
  }, [id, snapshot, skip]);

  useEffect(() => { store?.refreshEndpaper(); }, [store, tr]);
  useLayoutEffect(() => scene.current?.setReading(reading || sheetOpen), [reading, sheetOpen, store]);
  useEffect(() => scene.current?.applySettings(settings), [settings, store]);
  useLayoutEffect(() => scene.current?.setAnnotations(notes.list), [notes.list, store]);
  useEffect(() => scene.current?.setTool(tool, colors[tool], width), [tool, colors, width, store]);
  useEffect(() => {
    scene.current?.setInsets(narrating ? 130 : ui ? 62 : 8, ui ? 118 : 8);
  }, [ui, store, narrating]);

  useEffect(() => applyMix(settings), [settings]);
  const ambience = settings.ambience !== "none" && soundLevel(settings, settings.ambience) > 0
    ? settings.ambience : "none";
  useEffect(() => {
    if (ambience === "none") return;
    let stop: (() => void) | undefined;
    const begin = () => {
      stop ??= startAmbience(ambience);
    };
    // браузер разрешает звук только после действия пользователя
    if (navigator.userActivation?.hasBeenActive) begin();
    window.addEventListener("pointerdown", begin, { once: true });
    return () => {
      window.removeEventListener("pointerdown", begin);
      stop?.();
    };
  }, [ambience]);

  /* ---------- синхронизация ---------- */
  useEffect(() => {
    if (!store) return;
    let sequence = 0;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const queue = outbox.current!;
    const schedule = (ms: number) => {
      clearTimeout(timer);
      timer = setTimeout(poll, ms);
    };
    const poll = async () => {
      if (document.visibilityState !== "visible" || (!navigator.onLine && remoteLibrary())) return;
      const request = ++sequence;
      const apply = snapshot();
      try {
        const data = await readSnapshot(id);
        if (stopped || request !== sequence) return;
        apply(data.annotations);
        const stamp = `${data.book.lastPage}|${data.book.lastDevice}`;
        if (stamp !== seen.current) {
          seen.current = stamp;
          if (data.book.lastDevice === "sync" && data.book.lastPage !== position.current) setRemote({ page: data.book.lastPage });
        }
      } catch {
        if (!stopped && request === sequence) schedule(5000);
      }
    };
    // Snapshots can arrive while optimistic edits still mask the server result.
    // Reconcile after journal removal, including a rejected write with no new snapshot.
    queue.onSettled = (edit, result) => {
      if (result === "copy") setToast(tr("Сохранены обе версии. Копия доступна в заметках."));
      if (result === "draft") setToast(tr("Заметка удалена. Правка сохранена в истории корзины."));
      if (result === "rejected") setToast(tr("Пометка уже изменилась. Действие отменено."));
      if (result === "write" && typeof edit.value === "object" && edit.value?.deletedAt && cloudCode())
        setToast(tr("Пометка перемещена в общую корзину."));
      schedule(120);
    };
    refreshMarks.current = poll;
    void poll();
    const stop = watchCloud(id, poll, () => setToast(tr("Синхронизация прервана. Проверьте подключение.")));
    const interval = stop ? undefined : setInterval(poll, 5000);
    const changed = (e: StorageEvent) => { if (e.key === "bookworm.cloud.v1" || e.key === "folio.key" || (e.key === approval && e.newValue)) location.reload(); };
    window.addEventListener("storage", changed);
    document.addEventListener("visibilitychange", poll);
    window.addEventListener("focus", poll);
    window.addEventListener("online", poll);
    return () => {
      stop?.();
      stopped = true;
      queue.onSettled = undefined;
      clearTimeout(timer);
      clearInterval(interval);
      window.removeEventListener("storage", changed);
      document.removeEventListener("visibilitychange", poll);
      window.removeEventListener("focus", poll);
      window.removeEventListener("online", poll);
    };
  }, [id, store, snapshot, tr]);

  useLayoutEffect(() => {
    if (!store || position.current === page) return;
    position.current = page;
    outbox.current!.add({ key: "page", value: page, at: new Date().toISOString() });
  }, [page, store]);

  useEffect(() => {
    if (!store) return;
    const queue = outbox.current!;
    const retry = window.setInterval(queue.retry, 10000);
    const warn = (event: BeforeUnloadEvent) => {
      if (queue.unsafe || (queue.pending.size && (!remoteLibrary() || authorized()) && (navigator.onLine || !crypto.subtle))) event.preventDefault();
    };
    window.addEventListener("online", queue.retry);
    window.addEventListener("beforeunload", warn);
    return () => {
      window.clearInterval(retry);
      window.removeEventListener("online", queue.retry);
      window.removeEventListener("beforeunload", warn);
    };
  }, [store]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 3500);
    return () => clearTimeout(t);
  }, [toast]);

  /* ---------- действия ---------- */
  const jump = useCallback(
    (target: number, rects?: Rect[]) => {
      const s = scene.current;
      if (!s || !store) return;
      const from = page;
      if (target !== from) {
        skip();
        setReturnTo(old => old === target ? null : old ?? from);
      }
      s.goTo(target);
      setPage(target);
      if (rects?.length) {
        store.setFlash({ page: target, rects });
        clearTimeout(flashTimer.current);
        flashTimer.current = setTimeout(() => store.setFlash(null), 3200);
      }
      if (window.innerWidth < 700) setSide(null);
    },
    [store, page, skip],
  );

  const marksHere = notes.list.filter(
    (a) => a.type === "bookmark" && (a.page === page || (!single && (a.page === spread * 2 || a.page === spread * 2 + 1))),
  );

  const toggleBookmark = useCallback(() => {
    const s = scene.current;
    if (!s) return;
    const p = page;
    const existing = notes.ref.current.find((a) => !a.deletedAt && a.type === "bookmark" && a.page === p);
    if (existing) commit(existing.id, null);
    else {
      const n = notes.ref.current.filter((a) => a.type === "bookmark").length;
      create({ page: p, type: "bookmark", color: BOOKMARK_COLORS[n % BOOKMARK_COLORS.length], data: {} });
      setToast(tr("Закладка на стр. {0}", p));
    }
  }, [commit, create, notes.ref, page, tr]);

  const pickTool = useCallback(
    (t: Tool) => {
      setToolOptions(open => t === tool ? !open && t !== "hand" && t !== "eraser" : t === "underline");
      setTool(t);
    },
    [tool],
  );

  const leave = useCallback(() => {
    setLeaving(true);
    setSide(null);
    setShowSettings(false);
    if (scene.current) {
      trail?.setCamera(scene.current.viewport());
      scene.current.close(() => navigate(router, "/"));
    }
    else navigate(router, "/");
  }, [router, trail]);

  const zoomCycle = () => scene.current?.zoomBy(1.4);

  const openFocus = useCallback(() => {
    setSide(null);
    setShowSettings(false);
    setToolOptions(false);
    setSheetOpen(true);
  }, []);

  const togglePanels = useCallback(() => {
    setSide(null);
    setShowSettings(false);
    setToolOptions(false);
    setUi(v => !v);
  }, []);

  const closeReading = useCallback(() => {
    setReading(false);
    scene.current?.goTo(page);
  }, [page]);

  useEffect(() => {
    const release = (e: KeyboardEvent) => {
      if (e.code === "KeyQ") setPeek(mode => mode === "hold" ? null : mode);
    };
    const dismiss = () => setPeek(null);
    const hidden = () => { if (document.hidden) dismiss(); };
    window.addEventListener("keyup", release);
    window.addEventListener("blur", dismiss);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      window.removeEventListener("keyup", release);
      window.removeEventListener("blur", dismiss);
      document.removeEventListener("visibilitychange", hidden);
    };
  }, []);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const s = scene.current;
      if (!s || sheetOpen || peek || mapOpen || (e.target as HTMLElement).closest?.("input,textarea,select,[contenteditable],dialog")) return;
      const k = e.code;
      if (k === "KeyM" && !note && !e.ctrlKey && !e.metaKey && !e.altKey) {
        setMapOpen(true);
        return;
      }
      if (!note && !e.ctrlKey && !e.metaKey && !e.altKey && (k === "KeyF" || k === "KeyQ")) {
        e.preventDefault();
        if (e.repeat) return;
        if (k === "KeyF" || !held) pin(page);
        else setPeek("hold");
        return;
      }
      if (e.ctrlKey || e.metaKey) {
        if (k === "KeyZ") step(e.shiftKey);
        else if (k === "KeyF") setSide("search");
        else return;
        e.preventDefault();
        return;
      }
      if (k === "Escape") {
        if (note) {
          setNote(null);
        } else if (side || showSettings) {
          setSide(null);
          setShowSettings(false);
        } else if (reading) closeReading();
        else if (tool !== "hand") pickTool("hand");
        else if (!s.resetFocus()) leave();
        return;
      }
      if (k === "KeyT") return reading ? closeReading() : setReading(true);
      if (reading) return;
      if (!note && !e.altKey && !e.repeat && k === "KeyD") openFocus();
      else if (!note && !e.altKey && !e.repeat && k === "KeyI") togglePanels();
      else if (k === "ArrowRight" || k === "PageDown" || k === "Space") s.next();
      else if (k === "ArrowLeft" || k === "PageUp") s.prev();
      else if (k === "Home") jump(1);
      else if (k === "End") jump(store!.count);
      else if (TOOL_KEYS[k]) {
        if (!e.repeat) pickTool(TOOL_KEYS[k]);
      }
      else if (k === "KeyB") toggleBookmark();
      else if (k === "KeyR" && returnTo) jump(returnTo);
      else if (k === "Equal" || k === "NumpadAdd") s.zoomBy(1.3);
      else if (k === "Minus" || k === "NumpadSubtract") s.zoomBy(1 / 1.3);
      else if (k === "Digit0") s.zoomBy(0);
      else if (k === "KeyL") {
        const all = Object.keys(LIGHTS) as Prefs["light"][];
        const next = all[(all.indexOf(settingsRef.current.light) + 1) % all.length];
        update({ light: next });
        setToast(tr(LIGHTS[next].name));
      } else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [step, note, side, showSettings, reading, closeReading, tool, pickTool, leave, jump, store, toggleBookmark, returnTo, update, tr, peek, held, pin, page, mapOpen, sheetOpen, openFocus, togglePanels]);

  const saveNote = (text: string, color: string) => {
    if (!note) return;
    if (note.existing) {
      const source = note.existing;
      if (source.data.text !== text || source.color !== color) {
        commit(source.id, { ...source, color, data: { ...source.data, text } }, source);
      }
    } else create({ page: note.page, type: "note", color, data: { x: note.px, y: note.py, text } });
    setNote(null);
  };

  const editor = note && (
    <NoteEditor
      key={note.existing?.id ?? `${note.page}-${note.px}-${note.py}`}
      x={note.x}
      y={note.y}
      page={note.page}
      text={note.existing?.data.text ?? ""}
      color={note.existing?.color ?? colors.note}
      quote={note.existing?.data.quote}
      onSave={saveNote}
      onClose={() => setNote(null)}
      onDelete={
        note.existing
          ? () => {
              const original = note.existing!;
              const current = notes.ref.current.find(a => a.id === original.id);
              if (!current || current.deletedAt) {
                setToast(tr("Пометка уже изменилась. Действие отменено."));
              } else {
                if (versionOf(current) !== versionOf(original) &&
                    !window.confirm(tr("Заметка изменилась. Удалить обновлённый текст?") + "\n\n" + current.data.text)) return;
                commit(current.id, null, current);
              }
              setNote(null);
            }
          : undefined
      }
    />
  );
  async function retrySave() {
    const queue = outbox.current;
    if (!queue || retrying) return;
    setRetrying(true);
    try {
      const saved = await queue.retry();
      if (outbox.current === queue) setToast(saved ? tr("Изменения сохранены.") : tr("Повторная попытка не удалась. Изменения остаются в очереди."));
    } catch {
      setToast(tr("Повторная попытка не удалась. Изменения остаются в очереди."));
    } finally {
      setRetrying(false);
    }
  }
  const messages = (
    <>
      {!online && remoteLibrary() && authorized() && !unsafe ?
        <p role="status" className="glass pointer-events-none absolute bottom-24 left-1/2 z-50 w-max max-w-[95%] -translate-x-1/2 rounded-xl p-3 text-sm">
          {tr("Нет сети. После подключения правки отправятся автоматически.")}
        </p> : failed && <div role="alert" className="glass absolute bottom-32 left-1/2 z-50 flex w-max max-w-[95%] -translate-x-1/2 flex-wrap items-center justify-center gap-3 rounded-xl p-3 text-sm">
        {remoteLibrary() && !unsafe
          ? tr("Изменения сохранены на устройстве. Синхронизация пока не удалась.")
          : tr("Есть несохранённые изменения. Можно выгрузить JSON в заметках.")}
        <button className="btn-gold shrink-0" disabled={retrying} aria-busy={retrying} onClick={retrySave}>
          {retrying ? tr("Сохраняем данные чтения…") : remoteLibrary() && !unsafe ? tr("Повторить синхронизацию") : tr("Повторить запись")}
        </button>
      </div>}
      {toast && <div role="status" className={`glass rise pointer-events-none absolute left-1/2 ${narrating && !reading && !sheetOpen ? "top-36" : "top-16"} z-40 max-w-[94vw] w-max -translate-x-1/2 rounded-2xl px-4 py-2 text-center text-sm`}>{toast}</div>}
    </>
  );
  const tools = (
    <>
      <div className="mx-1">
        <ToolTray tool={tool} colors={colors} onPick={pickTool} />
      </div>
      <button className="icon-btn !hidden sm:!inline-flex" disabled={!notes.history.undo} onClick={() => step(false)} aria-label={tr("Отменить")} title={tr("Отменить (Ctrl+Z)")}>
        <Undo2 size={18} />
      </button>
      <button className="icon-btn !hidden md:!inline-flex" disabled={!notes.history.redo} onClick={() => step(true)} aria-label={tr("Повторить")} title={tr("Повторить")}>
        <Redo2 size={18} />
      </button>
    </>
  );
  const paletteColors = tool === "underline" ? UNDERLINE_COLORS :
    tool === "pen" || tool === "pencil" ? INK_COLORS : MARK_COLORS;
  const toolPalette = toolOptions && (
    <div className="glass rise flex items-center gap-3 rounded-full px-4 py-2 max-[380px]:gap-1.5 max-[380px]:px-2">
      {paletteColors.map((c) => (
        <button
          key={c}
          className={`h-7 w-7 cursor-pointer rounded-full border-2 ${colors[tool] === c ? "border-white" : "border-white/20"}`}
          style={{ background: c }}
          aria-pressed={colors[tool] === c}
          onClick={() => setColors((v) => ({ ...v, [tool]: c }))}
          aria-label={tr("Цвет")}
        />
      ))}
      {(tool === "pen" || tool === "pencil") && (
        <input type="range" className="!w-24" min={0.0015} max={0.012} step={0.0005} value={width} onChange={(e) => setWidth(Number(e.target.value))} aria-label={tr("Толщина")} />
      )}
      {tool === "underline" && ([false, true] as const).map((on) => (
        <button
          key={String(on)}
          className={`flex h-7 w-9 cursor-pointer items-center justify-center rounded-full border-2 ${wavy === on ? "border-white" : "border-white/20"}`}
          onClick={() => pickWavy(on)}
          aria-pressed={wavy === on}
          aria-label={tr(on ? "Волнистая линия" : "Прямая линия")}
          title={tr(on ? "Волнистая линия" : "Прямая линия")}
        >
          <svg viewBox="0 0 24 10" className="h-3 w-6" aria-hidden="true">
            <path d={on ? "M1 5q2.75-4 5.5 0t5.5 0 5.5 0 5.5 0" : "M1 5h22"} fill="none" stroke={colors.underline} strokeWidth="2" strokeLinecap="round" />
          </svg>
        </button>
      ))}
    </div>
  );

  const left = spread * 2;
  const historyButton = <HistoryButton onClick={() => showHistory(true)} />;
  const mapButton = (
    <button className="icon-btn" title={tr("Карта книги (M)")} aria-label={tr("Карта книги")}
      aria-haspopup="dialog" onClick={() => setMapOpen(true)}>
      <LayoutGrid size={18} />
    </button>
  );
  const pinLabel = held ? tr("Посмотреть стр. {0} (Q)", held) : tr("Закрепить страницу (F)");
  const pinButton = (
    <button className="icon-btn relative" data-on={!!held} aria-label={pinLabel} title={pinLabel}
      onClick={() => held ? setPeek("click") : pin(page)}>
      <Pin size={17} />
      {held && <span className="absolute -bottom-1 rounded-full bg-[#e3c789] px-1 text-[10px] leading-3 text-[#302416]">{held}</span>}
    </button>
  );
  const listen = <button className="icon-btn" data-on={narrating} title={tr("Читать вслух")}
    aria-label={tr("Читать вслух")} aria-expanded={narrating} onClick={() => setNarrating(v => !v)}>
    <Headphones size={18}/>
  </button>;
  const view = sheetOpen ? "sheet" : reading ? "text" : "book";
  const player = store && narrating && !leaving && <ReadAloud key={view} store={store} scene={scene}
    page={page} onPage={setPage} onLine={setSpoken} mode={view} close={() => setNarrating(false)} />;
  const counter = single
    ? `${page}`
    : [left, left + 1].filter((n) => n >= 1 && n <= (store?.count ?? 0)).join("–");
  const chrome = `transition-all duration-500 ${ui && !leaving ? "opacity-100" : "!pointer-events-none opacity-0 [&_*]:!pointer-events-none"}`;

  return (
    <main data-reduced-motion={!!settings.reducedMotion} className="fixed inset-0 select-none overflow-hidden bg-[#482a19]">
      <div ref={host} className="absolute inset-0" />
      {resumeZoom && !settings.reducedMotion && !reading && !sheetOpen &&
        <div aria-hidden="true" onAnimationEnd={() => setResumeZoom(false)}
          className="resume-line pointer-events-none absolute inset-x-1/4 top-1/2" />}

      {!store && (
        <div className="library-room absolute inset-0 isolate" data-lit="true"
          style={{ "--room-image": 'url("' + basePath + '/cabinet.webp")' } as React.CSSProperties}>
          <div aria-hidden="true" className="cabinet-light" />
          {error ? (
            <div className="glass absolute left-1/2 top-1/2 w-max max-w-[90%] -translate-1/2 rounded-2xl p-6 text-center">
              <p className="max-w-md text-red-200">{tr(error)}</p>
              <button className="btn-gold mt-5" onClick={() => navigate(router, "/")}>
                {tr("В библиотеку")}
              </button>
            </div>
          ) : (
            <>
              <div ref={coverHost} aria-hidden="true" className="absolute inset-0 [&_canvas]:size-full" />
              <button className="opening-cancel btn-ghost absolute bottom-6 left-1/2 -translate-x-1/2" onClick={() => navigate(router, "/")}>
                {tr("Отмена")}
              </button>
            </>
          )}
        </div>
      )}

      {store && book && (
        <>
          {!reading && !sheetOpen && !leaving && (
            <BookTabs annotations={notes.list} page={page} scene={scene} spread={single ? undefined : spread}
              onJump={mark => {
                const { x = .5, y = .5 } = mark.data;
                const h = .06 / store.aspect;
                setUi(true);
                setToolOptions(false);
                scene.current?.zoomBy(0);
                jump(mark.page, mark.type === "note" ? [[x - .03, y - h / 2, .06, h]] : undefined);
              }} />
          )}
          <div inert={!ui} className={`absolute left-3 top-3 z-20 ${chrome}`}>
            <div className="glass flex rounded-full p-0.5 [&>.icon-btn]:max-w-[calc(10vw-4px)]">
              <button className="icon-btn relative" onClick={leave} aria-label={tr("В библиотеку")} title={tr("В библиотеку")}>
                <ChevronLeft size={22} /><UpdateIndicator />
              </button>
              <button className="icon-btn" onClick={() => setSide((v) => (v ? null : "toc"))} aria-label={tr("Оглавление и заметки")} title={tr("Оглавление, закладки, заметки")}>
                <List size={20} />
              </button>
              <button className="icon-btn relative" onClick={() => setSide("search")} aria-label={tr("Поиск")} title={tr("Поиск")}>
                <Search size={19} />
                <ScanBadge store={store} />
              </button>
              {!reading && pinButton}
            </div>
          </div>

          <div className={`pointer-events-none absolute inset-x-0 top-3 z-10 hidden justify-center lg:flex ${chrome}`}>
            <span className="glass max-w-[38vw] truncate rounded-full px-5 py-2.5 font-['PT_Serif'] text-sm">{book.title}</span>
          </div>

          <div inert={!ui} className={`absolute right-3 top-3 z-20 ${chrome}`}>
            <div className="glass flex rounded-full p-0.5 [&>.icon-btn]:max-w-[calc(10vw-4px)]">
              <button className="icon-btn" data-on={marksHere.length > 0} onClick={toggleBookmark} aria-label={tr("Закладка")} title={tr("Закладка (B)")}>
                <Bookmark size={19} fill={marksHere[0]?.color ?? "none"} />
              </button>
              <button className="icon-btn" onClick={openFocus} aria-label={tr("Одна страница")} title={tr("Фокус · одна страница (D)")}>
                <FileText size={19} />
              </button>
              <button className="icon-btn" onClick={() => setReading(true)} aria-label={tr("Режим чтения")} title={tr("Режим чтения (T)")}>
                <BookOpenText size={19} />
              </button>
              <FullscreenButton />
              {!reading && <SoundButton s={settings} update={update} />}
              <button className="icon-btn" data-on={showSettings} onClick={() => setShowSettings((v) => !v)} aria-label={tr("Свет и настройки")} title={tr("Свет и настройки")}>
                {showSettings ? <Lightbulb size={19} /> : <Settings size={19} />}
              </button>
            </div>
          </div>

          {!ui && !reading && <PanelsButton visible={false} onToggle={togglePanels} />}
          <div inert={!ui} className={`pointer-events-none absolute inset-x-0 bottom-2 z-20 flex flex-col items-center gap-1 px-2 [&>*]:pointer-events-auto ${chrome} ${ui ? "" : "translate-y-6"}`}>
            {returnTo !== null && returnTo !== page && (
              <button className="glass rise flex cursor-pointer items-center gap-2 rounded-full px-4 py-2 text-sm" onClick={() => jump(returnTo)}>
                <CornerUpLeft size={15} /> {tr("Вернуться, где я читал") + " · " + tr("стр.")} {returnTo}
              </button>
            )}
            {!sheetOpen && toolPalette}
            <div className="flex w-[min(520px,92vw)] items-center gap-2 text-xs text-white/75">
              {mapButton}
              {!reading && !sheetOpen && historyButton}
              {!reading && !sheetOpen && listen}
              <input
                type="range"
                className="opacity-60 hover:opacity-100"
                min={1}
                max={store.count}
                value={scrub ?? page}
                onChange={(e) => setScrub(Number(e.target.value))}
                onPointerUp={() => {
                  if (scrub !== null) jump(scrub);
                  setScrub(null);
                }}
                onKeyUp={() => {
                  if (scrub !== null) jump(scrub);
                  setScrub(null);
                }}
                aria-label={tr("Страница")}
              />
              <span className="w-16 flex-none text-right">{scrub ?? Math.round((page / store.count) * 100) + "%"}</span>
              <PanelsButton visible onToggle={togglePanels} />
            </div>
            <div className="glass flex max-w-full items-center rounded-[28px] px-1 max-[410px]:[&>.icon-btn]:w-8">
              <button className="icon-btn" onClick={() => scene.current?.prev()} aria-label={tr("Назад")}>
                <ChevronLeft size={20} />
              </button>
              <span className="min-w-14 text-center text-sm tabular-nums max-[410px]:min-w-8 max-[410px]:text-xs">{counter}</span>
              <button className="icon-btn" onClick={() => scene.current?.next()} aria-label={tr("Вперёд")}>
                <ChevronRight size={20} />
              </button>
              {tools}
              <button className="icon-btn !hidden sm:!inline-flex" onClick={zoomCycle} aria-label={tr("Приблизить")} title={tr("Приблизить (+, 0 — сброс)")}>
                <Plus size={19} />
              </button>
            </div>
          </div>

          {!sheetOpen && player}
          {sheetOpen && (
            <SinglePage historyButton={<>{listen}{historyButton}</>} store={store} bookKey={book.sha256 || id} page={page} onPage={setPage}
              tools={{ tool, color: colors[tool], width, haptics: settings.haptics, marks: notes.list, spoken,
                onCreate: createMark, onErase: aid => commit(aid, null), onNote: setNote }}
              toolbar={<>
                {toolPalette && <div className="absolute bottom-16 z-10 min-[960px]:bottom-auto min-[960px]:top-16">{toolPalette}</div>}
                <div className="flex items-center">{tools}</div>
              </>}
              onTool={pickTool} onStep={step} editor={editor} onCancelNote={() => setNote(null)}
              onClose={() => {
                setSheetOpen(false);
                setToolOptions(false);
                scene.current?.goTo(page, true);
              }}>
              {player}
              {messages}
            </SinglePage>
          )}
          {reading && (
            <ReadingMode
              key={textVersion}
              trail={trail}
              spoken={spoken}
              pinButton={<>{pinButton}{mapButton}{historyButton}{listen}</>}
              store={store}
              start={page}
              settings={settings}
              update={update}
              annotations={notes.list}
              onClose={closeReading}
              onPage={setPage}
              onHighlight={(p, from, to, color) => {
                const words = store.cachedWords(p);
                create({ page: p, type: "highlight", color, data: selectionData(words, from, to) });
              }}
            />
          )}

          {side && (
            <SidePanel
              held={held}
              onPin={pin}
              visiblePages={single || reading ? [page] : [left, left + 1].filter(n => n >= 1 && n <= store.count)}
              tab={side}
              onTab={setSide}
              onClose={() => setSide(null)}
              store={store}
              outline={outline}
              annotations={notes.list}
              title={book.title}
              onBackup={() => {
                if (!digest.current) return setToast(tr("Для резервных копий откройте книгу через HTTPS или localhost."));
                void downloadBackup(book, digest.current, page, notes.ref.current)
                  .catch(() => setToast(tr("Не удалось сохранить JSON.")));
              }}
              onRestore={async file => {
                if (!digest.current) return setToast(tr("Для резервных копий откройте книгу через HTTPS или localhost."));
                try {
                  const current = notes.ref.current;
                  const plan = await restore(await file.text(), book, digest.current, current);
                  if (current !== notes.ref.current || !scene.current) {
                    setToast(tr("Пометки изменились. Повторите импорт."));
                    return;
                  }
                  if (!window.confirm(tr("Добавить пометки ({0}) и открыть стр. {1}? Конфликты ({2}) останутся без изменений.",
                    plan.additions.length, plan.page, plan.conflicts))) return;
                  for (const mark of plan.additions) commit(mark.id, mark);
                  setReading(false);
                  jump(plan.page);
                  setToast(tr("Добавлено пометок: {0}", plan.additions.length));
                } catch {
                  setToast(tr("Проверьте файл JSON и издание книги."));
                }
              }}
              onJump={(p, rects) => {
                setReading(false);
                jump(p, rects);
              }}
              onUpdate={(a) => commit(a.id, a, a)}
              onDelete={a => commit(a.id, null, a)}
              onHistory={setHistoryNote}
            />
          )}
          {historyOpen && trail && <ReadingHistory trail={trail} notes={notes.list} outline={outline}
            close={() => showHistory(false)} go={(target, mark) => {
              showHistory(false);
              setSide(null);
              setShowSettings(false);
              if (mark) {
                const { x = .5, y = .5 } = mark.data;
                setReading(false);
                setSheetOpen(false);
                scene.current?.zoomBy(0);
                jump(target, [[x - .03, y - .03, .06, .06]]);
              } else if (reading || sheetOpen) {
                skip();
                setPage(target);
                if (reading) setTextVersion(n => n + 1);
              } else jump(target);
            }} />}
          {mapOpen && <BookMap title={book.title} store={store} current={page} held={held} outline={outline}
            annotations={notes.list} onClose={() => setMapOpen(false)}
            onPin={n => { setMapOpen(false); pin(n); }}
            onJump={n => {
              setMapOpen(false);
              setSide(null);
              setReading(false);
              jump(n);
            }} />}
          {held && <HeldPage key={id + ":" + held} store={store} page={held} open={!!peek}
            onClose={() => setPeek(null)} onClear={() => pin(null)}
            onJump={() => {
              setPeek(null);
              setSide(null);
              setReading(false);
              jump(held);
            }} />}
          {showSettings && <SettingsPanel s={settings} update={update} onClose={() => setShowSettings(false)} />}
        </>
      )}

      {historyNote && <NoteHistory bookId={id} note={historyNote} onClose={() => setHistoryNote(null)}
        pending={() => !!outbox.current?.pending.has(historyNote.id)}
        onRestored={() => { refreshMarks.current(); setToast(tr("Версия восстановлена.")); }} />}
      {!sheetOpen && editor}

      {remote && (
        <div className="glass rise absolute left-1/2 top-16 z-40 flex w-[min(440px,94vw)] -translate-x-1/2 items-center gap-3 rounded-2xl p-3 text-sm">
          <span className="flex-1">
            {tr("На другом устройстве вы на стр. {0}", remote.page)}
          </span>
          <button
            className="btn-gold !px-4 !py-1.5"
            onClick={() => {
              setReading(false);
              setSheetOpen(false);
              jump(remote.page);
              setRemote(null);
            }}
          >
            {tr("Перейти")}
          </button>
          <button className="cursor-pointer text-white/50" onClick={() => setRemote(null)}>
            {tr("Нет")}
          </button>
        </div>
      )}

      {!sheetOpen && messages}
    </main>
  );
}
