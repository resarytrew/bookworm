"use client";

import { LanguageSwitch } from "./Language";
import { deskEnabled, deskPath } from "@/lib/client/deskStore";
import { LampDesk } from "lucide-react";
import { useLanguage } from "@/lib/client/i18n";
import {
  ArrowUpDown,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  FolderInput,
  HardDriveDownload,
  Info,
  Lamp,
  List,
  MonitorSmartphone,
  NotebookTabs,
  Pencil,
  Plus,
  Rotate3D,
  RotateCcw,
  Search,
  ShelvingUnit,
  Trash2,
  Tags,
  FolderSync,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { keepCover, startOpening } from "@/lib/client/bookOpening";
import LibraryScans from "./LibraryScans";
import LampPull from "./LampPull";
import { NewYear, NewYearSetting, useNewYear } from "./NewYear";
import { Bookcase, MoveDialog } from "./Bookcase";
import { moveBooks, shelfNames } from "@/lib/client/shelves";
import Notebook from "./Notebook";
import { ImportQueue, useImportQueue } from "./ImportQueue";
import { BackupReminder, useBackupReminder } from "./StorageProtection";
import { createJournal, withPending } from "@/lib/client/journal";
import { Privacy } from "./Privacy";
import { canSync, authorized, savedCode, privateEdition, approval } from "@/lib/client/privacy";
import { AppUpdate, UpdateIndicator } from "./AppUpdate";
import { ReleaseIndicator } from "./Releases";
import { InstallApp, useOnline } from "./OfflineApp";
import LibraryBackup from "./LibraryBackup";
import { droppedBooks, type ImportItem } from "@/lib/client/importBooks";
import { compareSeries, keyOf, matches, seriesLabel, type Filters } from "@/lib/client/classification";
import { readingStates, BulkClassification, CollectionFilters, EditClassification, editDetails } from "./Collections";
import Sources, { useSources } from "./Sources";
import CloudDialog from "./CloudDialog";
import { cloudCode, basePath, readerPath, isStatic, listBooks, deleteBook, navigate, normalizeKey, patchBook, libraryKey } from "@/lib/client/api";
import { ensureFonts } from "@/lib/client/fonts";
import { loadLinen } from "@/lib/client/binding";
import Duplicates from "./Duplicates";
import Metadata from "./Metadata";
import Publication from "./Publication";
import { shelfCover } from "@/lib/client/coverArt";
import { COVER_COLORS } from "@/lib/client/textures";
import type { ShelfScene } from "@/lib/three/ShelfScene";
import { BookMeta } from "@/lib/types";
import Modal from "./Modal";
import Formats from "./Formats";
import { groupFormats } from "@/lib/client/formats";
import ServerSyncDialog from "./SyncDialog";

const SyncDialog = isStatic ? CloudDialog : ServerSyncDialog;

const SORTS = {
  recent: "Недавно читанные",
  added: "Недавно добавленные",
  title: "По названию",
  author: "По автору",
  series: "По серии и номеру",
} as const;

const progress = (b: BookMeta) => (b.lastOpenedAt ? Math.round((b.lastPage / b.pageCount) * 100) : 0);

export default function Library({ choose }: { choose?: (id?: string) => void }) {
  const { tr, language } = useLanguage();
  const router = useRouter();
  const reminder = useBackupReminder();
  const host = useRef<HTMLDivElement>(null);
  const shelf = useRef<ShelfScene | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [records, setRecords] = useState<BookMeta[] | null>(null);
  const groups = useMemo(() => groupFormats(records ?? []), [records]);
  const books = records ? groups.cards : null;
  const files = useRef(groups.selected);
  useEffect(() => { files.current = groups.selected; }, [groups]);
  const [archived, setArchived] = useState<BookMeta[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [sort, setSort] = useState<keyof typeof SORTS>("recent");
  const [query, setQuery] = useState<string | null>(null);
  const [panel, setPanel] = useState<null | "notes" | "info" | "sync" | "backup" | "edit" | "delete" | "collections" | "sources" | "metadata" | "formats" | "duplicates" | "bulk">(null);
  const sources = useSources();
  const [dirtyEdit, setDirtyEdit] = useState(false);
  const [filters, setFilters] = useState<Filters>({});
  const [bulkIds, setBulkIds] = useState<string[]>([]);
  const filterText = filters.name || [filters.collections, filters.series, filters.genres, filters.tags,
    filters.reading && tr(readingStates[filters.reading]), filters.days && tr("Добавлены за дни") + " · " + filters.days]
    .filter(Boolean).join(" · ");
  const [clock, setClock] = useState(0);
  useEffect(() => {
    if (!filters.days) return;
    const timer = setInterval(() => setClock(Date.now()), 60000);
    return () => clearInterval(timer);
  }, [filters.days]);
  const [syncInput, setSyncInput] = useState("");
  const online = useOnline();
  const [cloud, setCloud] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);
  const [view, setView] = useState<"book" | "case" | "list" | null>(null);
  const [listLimit, setListLimit] = useState(100);
  const [scope, setScope] = useState<string | null>(null);
  const [moveIds, setMoveIds] = useState<string[] | null>(null);
  const [moving, setMoving] = useState(false);
  const [moveError, setMoveError] = useState("");
  const [revision, setRevision] = useState(0);
  const [lamp, setLamp] = useState(true);
  const holidays = useNewYear();
  const [collecting, setCollecting] = useState(false);
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);
  const [scene, setScene] = useState<ShelfScene | null>(null);
  const ready = !!scene;
  const [opening, setOpening] = useState(false);
  const [inspection, setInspection] = useState<string | null>(null);
  const inspectButton = useRef<HTMLButtonElement>(null);
  const closeInspection = useRef<HTMLButtonElement>(null);

  const toggleLamp = () => {
    setLamp(!lamp);
    try { localStorage.setItem("bookworm.shelf.lamp", lamp ? "off" : "on"); } catch { /* Session only */ }
  };

  const request = useRef(0);
  const refresh = useCallback(async () => {
    const sequence = ++request.current;
    try {
      const all = await listBooks();
      if (!navigator.onLine || (savedCode() && !authorized())) {
        for (const book of all) await withPending({ book, annotations: [] });
      }
      if (sequence !== request.current) return;
      setArchived(all.filter(b => b.archivedAt));
      const list = all.filter(b => !b.archivedAt);
      setRecords((prev) => (JSON.stringify(prev) === JSON.stringify(list) ? prev : list));
      setView(prev => prev ?? (list.length > 16 ? "case" : "book"));
    } catch (e) {
      if (sequence === request.current) setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    const receiveLink = () => {
      const link = location.hash.match(isStatic ? /^#sync=([a-f0-9]{64})$/i : /^#sync=((?:[A-Z0-9]{16}){1,2})$/i);
      if (link) {
        history.replaceState(null, "", location.pathname);
        const code = isStatic ? link[1].toLowerCase() : normalizeKey(link[1]);
        if (canSync && code && code !== (isStatic ? cloudCode() : libraryKey())) { setSyncInput(code); setPanel("sync"); }
      }
    };
    window.addEventListener("hashchange", receiveLink);
    const initial = window.setTimeout(() => {
      try { setLamp(localStorage.getItem("bookworm.shelf.lamp") !== "off"); } catch { /* Use default light */ }
      receiveLink();
      setCloud(authorized());
      void refresh();
    }, 0);
    const reload = (e: StorageEvent) => { if (e.key === "bookworm.cloud.v1" || e.key === "folio.key" || e.key === approval) location.reload(); };
    window.addEventListener("storage", reload);
    const timer = setInterval(() => {
      if (document.visibilityState === "visible" && (isStatic || navigator.onLine)) void refresh();
    }, 6000);
    window.addEventListener("focus", refresh);
    window.addEventListener("offline", refresh);
    window.addEventListener("online", refresh);
    window.addEventListener("bookworm:synced", refresh);
    return () => {
      window.clearTimeout(initial);
      window.removeEventListener("hashchange", receiveLink);
      window.removeEventListener("storage", reload);
      clearInterval(timer);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("offline", refresh);
      window.removeEventListener("online", refresh);
      window.removeEventListener("bookworm:synced", refresh);
    };
  }, [refresh]);

  const names = useMemo(() => shelfNames(books ?? [], language), [books, language]);
  const activeScope = names.some(([name]) => name === scope) ? scope : null;
  const queue = useImportQueue(async id => {
    await refresh();
    void sources.refresh();
    if (!id) return;
    setSort("added");
    setSelected(id);
    setScope(null);
    setFilters({});
    setQuery(null);
    setView(shelf.current || view !== "list" ? "book" : "list");
  });
  const importing = !!queue.batch || collecting;
  const empty = books !== null && books.length === 0;
  const caseView = view === "case" && !empty && ready;
  const listView = view === "list";
  const searched = useMemo(() => {
    const q = keyOf(query ?? "");
    return (books ?? []).filter(b => (activeScope === null || (b.shelf ?? "") === activeScope) &&
      (!q || matches(b, {}, q)));
  }, [books, query, activeScope]);
  const visible = useMemo(() => {
    const list = searched.filter(b => matches(b, filters, "", clock || undefined));
    return list.sort((a, b) => {
      if (sort === "series") return compareSeries(a, b, language);
      if (sort === "title") return a.title.localeCompare(b.title, language);
      if (sort === "author") return a.author.localeCompare(b.author, language);
      if (sort === "added") return b.createdAt.localeCompare(a.createdAt);
      return (b.lastOpenedAt ?? b.createdAt).localeCompare(a.lastOpenedAt ?? a.createdAt);
    });
  }, [searched, filters, sort, language, clock]);

  const selectedId = groups.owner.get(selected ?? "") ?? selected;
  const current = visible.find(b => b.id === selectedId) ?? visible[0] ?? null;
  // Changing format can move a card out of the active reading-progress filter.
  const formatCard = panel === "formats" && groups.cards.find(b => b.id === selectedId);
  if (panel === "formats" && !formatCard) setPanel(null);
  const members = current ? groups.members.get(current.id)! : [];
  const activeFormat = current && groups.selected.get(current.id)?.format?.toUpperCase();
  const index = current ? visible.indexOf(current) : -1;
  const inspecting = !caseView && inspection !== null && inspection === (current?.id ?? "") && (empty || !listView);

  useEffect(() => {
    let dead = false;
    void Promise.all([import("@/lib/three/ShelfScene"), ensureFonts(), loadLinen()]).then(([mod]) => {
      if (dead || !host.current) return;
      try {
        shelf.current = new mod.ShelfScene(
          host.current,
          (id) => setSelected(id),
          (id, canvas, lit) => {
            const file = files.current.get(id)?.id ?? id;
            if (choose) return choose(file);
            keepCover(file, canvas, lit);
            navigate(router, readerPath(file));
          },
          () => fileInput.current?.click(),
          (id) => {
            setOpening(true);
            if (choose || (!navigator.onLine && navigator.serviceWorker?.controller)) return;
            const file = files.current.get(id)?.id ?? id;
            startOpening(file);
            router.prefetch(readerPath(file));
          },
        );
        setScene(shelf.current);
      } catch {
        setView("list");
        setError("3D недоступно в этом браузере (нужен WebGL).");
      }
    });
    return () => {
      dead = true;
      shelf.current?.dispose();
      shelf.current = null;
    };
  }, [router, choose]);

  useEffect(() => {
    if (!ready || !shelf.current || caseView) return;
    shelf.current.setBooks(visible, current?.id ?? null, books?.length === 0);
    if (!current || listView) return;
    let active = true;
    const timer = setTimeout(() => {
      void shelfCover(current).then(cover => {
        if (active && cover) shelf.current?.setCover(current.id, cover);
      }).catch(() => {});
    }, 180);
    return () => { active = false; clearTimeout(timer); };
  }, [ready, visible, current, books, listView, caseView]);

  useEffect(() => shelf.current?.setLamp(lamp), [lamp, ready]);

  useEffect(() => {
    shelf.current?.setInspecting(inspecting);
    if (inspecting) closeInspection.current?.focus({ preventScroll: true });
  }, [inspecting, ready]);

  const finishInspection = useCallback(() => {
    setInspection(null);
    requestAnimationFrame(() => inspectButton.current?.focus({ preventScroll: true }));
  }, []);

  const open = useCallback(
    (id: string) => {
      if (choose) return choose(files.current.get(id)?.id ?? id);
      if (!caseView && !listView && id === current?.id && shelf.current?.openSelected(id)) return;
      navigate(router, readerPath(files.current.get(id)?.id ?? id));
    },
    [caseView, listView, current?.id, router, choose],
  );

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (choose && e.key === "Escape" && !panel && !importing && !inspecting && !moveIds && query === null) {
        choose();
        return;
      }
      if (importing || panel || moveIds || caseView || opening || e.metaKey || e.altKey || e.ctrlKey) return;
      if (inspecting) {
        if (e.key === "Escape") finishInspection();
        else if (e.key === "ArrowLeft") shelf.current?.rotate(-Math.PI / 6);
        else if (e.key === "ArrowRight") shelf.current?.rotate(Math.PI / 6);
        else if (e.key === "ArrowUp") shelf.current?.rotate(0, -.25);
        else if (e.key === "ArrowDown") shelf.current?.rotate(0, .25);
        else if (e.key === "Home") shelf.current?.resetRotation();
        else return;
        e.preventDefault();
        return;
      }
      if ((e.target as HTMLElement).closest("input, textarea, select") || !visible.length) return;
      if (e.key === "Enter" && (e.target as HTMLElement).closest("button, a")) return;
      if (e.key === "ArrowRight") setSelected(visible[Math.min(index + 1, visible.length - 1)].id);
      if (e.key === "ArrowLeft") setSelected(visible[Math.max(index - 1, 0)].id);
      if (e.key === "Enter" && current) open(current.id);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [visible, index, current, panel, open, opening, inspecting, finishInspection, caseView, moveIds, importing, choose, query]);

  const startImport = (files: ImportItem[]) => {
    setPanel(null);
    setError("");
    setInspection(null);
    void queue.start(files, activeScope ?? "");
  };
  const addFiles = (files: File[]) => startImport(files.map(file => ({ name: file.name, load: async () => ({ file }) })));
  const organize = (ids: string[]) => { setBulkIds(ids); setPanel("bulk"); };

  const addDemo = async () => {
    setCollecting(true);
    try {
      const res = await fetch(basePath + (language === "ru" ? "/demo.pdf" : "/demo-en.pdf"));
      if (!res.ok) throw new Error("demo");
      addFiles([new File([await res.blob()], tr("Искусство медленного чтения.pdf"), { type: "application/pdf" })]);
    } catch {
      setError(tr("Не удалось загрузить демо-книгу."));
    } finally { setCollecting(false); }
  };

  const saveEdit = async (form: FormData) => {
    if (!current) return;
    await patchBook(current.id, {
      title: form.get("title"),
      author: form.get("author"),
      color: form.get("color"),
      ...editDetails(form),
    }).catch((e) => setError((e as Error).message));
    setPanel(null);
    await refresh();
  };

  const move = async (name: string) => {
    if (moving || !moveIds) return;
    setMoving(true);
    setMoveError("");
    const ids = moveIds.filter(id => (books?.find(b => b.id === id)?.shelf ?? "") !== name);
    const failed = await moveBooks(ids, id => patchBook(id, { shelf: name }));
    await refresh();
    setMoving(false);
    if (failed.length) {
      setMoveIds(failed);
      setMoveError(tr("Не удалось переместить книг: {0}. Повторите попытку.", failed.length));
      return;
    }
    setMoveIds(null);
    setSelected(moveIds[0]);
    setScope(name);
    setQuery(null);
    setRevision(r => r + 1);
  };

  return (
    <main
      className="library-room relative isolate flex h-dvh flex-col overflow-hidden bg-black"
      style={{ "--room-image": 'url("' + basePath + '/cabinet.webp")', "--case-wood": 'url("' + basePath + '/walnut.png")' } as React.CSSProperties}
      data-lit={lamp}
      data-case={caseView}
      data-inspecting={inspecting}
      data-opening={opening && !listView}
      data-dim={listView && !empty}
      onDragOver={(e) => {
        e.preventDefault();
        if (!importing && !panel) setDragging(true);
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        if (importing || panel || moveIds) return;
        setCollecting(true);
        void droppedBooks(e.dataTransfer).then(files => {
          if (files.length) addFiles(files);
          else setError(tr("Поддерживаются PDF, EPUB, FB2, TXT и CBZ."));
        }).catch(() => setError(tr("Не удалось прочитать содержимое книги."))).finally(() => setCollecting(false));
      }}
    >
      <div className="contents" inert={importing || !!panel}>
      <div aria-hidden="true" className="cabinet-light" />
      <header inert={opening || inspecting} className="library-tools relative z-20 flex items-center justify-between gap-1 p-2 sm:p-3">
        <div className="flex items-center gap-1">
          {choose && <button className="btn-ghost flex items-center gap-1" onClick={() => choose()}>
            <ChevronLeft size={18} />{tr("К столу")}</button>}
          {deskEnabled && !choose && <button className="btn-ghost hidden items-center gap-2 lg:flex"
            title={tr("Мой стол")} aria-label={tr("Мой стол")} onClick={() => navigate(router, deskPath())}>
            <LampDesk size={19}/><span className="hidden xl:inline">{tr("Мой стол")}</span>
          </button>}
          {ready && !empty && <button className="case-toggle" data-on={caseView} aria-pressed={caseView}
            aria-label={tr("Полки")} title={tr("Книжный шкаф")} onClick={() => {
              setView(caseView ? "book" : "case");
              setSortOpen(false);
              if (caseView && !current) { setScope(null); setQuery(null); }
            }}><ShelvingUnit size={20} /><span>{tr("Полки")}</span></button>}
          <button className="icon-btn" data-on={listView} onClick={() => setView(listView ? "book" : "list")} aria-label={tr("Список")} title={tr("Список")}>
            <List size={20} />
          </button>
          <button className="icon-btn collection-trigger relative" data-on={!!filterText}
            aria-label={tr("Коллекции")} title={filterText || tr("Коллекции")}
            onClick={() => { setSortOpen(false); setPanel(empty ? "sources" : "collections"); }}>
            <Tags size={18} /><span className="max-w-32 truncate">{filterText || tr("Коллекции")}</span>
            {!!sources.count && <b className="source-count">{sources.count}</b>}
          </button>
          <button className="icon-btn source-trigger relative" aria-label={tr("Источники")} title={tr("Источники")}
            onClick={() => { setSortOpen(false); setPanel("sources"); }}><FolderSync size={19} />
            {!!sources.count && <b className="source-count">{sources.count}</b>}
          </button>
          <button className="icon-btn" onClick={() => setQuery((q) => (q === null ? "" : null))} aria-label={tr("Поиск")} title={tr("Поиск")}>
            <Search size={20} />
          </button>
          <div className="relative">
            <button className="icon-btn" onClick={() => setSortOpen((v) => !v)} aria-label={tr("Сортировка")} title={tr("Сортировка")}>
              <ArrowUpDown size={20} />
            </button>
            {sortOpen && (
              <div className="glass rise absolute left-0 top-12 w-56 rounded-2xl p-1">
                {Object.entries(SORTS).map(([k, label]) => (
                  <button
                    key={k}
                    className={`block w-full cursor-pointer rounded-xl px-3 py-2 text-left text-sm hover:bg-white/10 ${sort === k ? "text-[#f3d99a]" : ""}`}
                    onClick={() => {
                      setSort(k as keyof typeof SORTS);
                      setSortOpen(false);
                    }}
                  >
                    {tr(label)}
                  </button>
                ))}
              </div>
            )}
          </div>
          {query !== null && (
            <input
              autoFocus
              className="field slidein absolute inset-x-3 top-full !w-[calc(100%-24px)] !rounded-full !py-2 text-sm min-[1500px]:static min-[1500px]:!w-64"
              placeholder={tr("Название, автор, серия, жанр или тег")}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === "Escape" && setQuery(null)}
            />
          )}
        </div>
        <LanguageSwitch />
        <div className="flex items-center gap-1">
          <button className="icon-btn" onClick={() => setPanel("notes")} aria-label={tr("Все пометки")} title={tr("Все пометки")}>
            <NotebookTabs size={19} />
          </button>
          <button className="icon-btn" onClick={() => setPanel("backup")} aria-label={tr("Копия библиотеки")} title={tr("Копия библиотеки")}>
            <HardDriveDownload size={19} />
          </button>
          <button className="icon-btn relative" onClick={() => setPanel("info")} aria-label={tr("О приложении")} title={tr("О приложении")}>
            <Info size={20} /><UpdateIndicator /><ReleaseIndicator />
          </button>
          <button className="icon-btn" data-on={lamp} aria-pressed={lamp} onClick={toggleLamp} aria-label={tr("Лампа")} title={tr(lamp ? "Выключить лампу" : "Включить лампу")}>
            <Lamp size={20} />
          </button>
          <button className="icon-btn" onClick={() => fileInput.current?.click()} aria-label={tr("Добавить книгу")} title={tr("Добавить книгу")}>
            <Plus size={22} />
          </button>
          {canSync && <button className="icon-btn" data-on={cloud} onClick={() => setPanel("sync")} aria-label={tr("Синхронизация")} title={cloud ? tr("Облачная библиотека подключена") : tr("Синхронизация")}>
            <MonitorSmartphone size={20} />
          </button>}
        </div>
      </header>
      <LibraryScans />

      {!online && cloud && !inspecting && !opening && !panel && <p role="status" className="backup-reminder glass rounded-2xl px-3 py-2 text-xs text-[#ebd4a1]">
        {tr("Без сети · Правки синхронизируются после подключения")}
      </p>}
      {(online || !savedCode()) && !choose && reminder.due && !!books?.length && !panel && !opening && !inspecting && !importing && !queue.notice && query === null &&
        <BackupReminder open={() => setPanel("backup")} later={reminder.later} />}

      <input
        ref={fileInput}
        multiple
        type="file"
        accept=".pdf,.epub,.fb2,.txt,.cbz,application/pdf,application/epub+zip,text/plain,application/vnd.comicbook+zip"
        hidden
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (files.length) addFiles(files);
        }}
      />

      <div ref={host} className={`shelf-stage ${listView && !empty ? "invisible" : ""}`} />

      {caseView && <Bookcase key={revision} scene={scene} books={visible} names={names}
        scope={activeScope} selected={selectedId} onRead={open} onScope={name => { setScope(name); setSelected(null); }}
        onChoose={id => { setSelected(id); setView("book"); }} onMove={setMoveIds} onOrganize={organize} />}

      {!caseView && !inspecting && (!listView || empty) && <LampPull lit={lamp} onToggle={toggleLamp} />}

      {holidays.enabled && books && !inspecting && !opening && (!listView || empty) &&
        <NewYear compact={caseView || visible.length > 1} paused={!!panel || importing || !!moveIds} />}

      {!caseView && !inspecting && !listView && current && (
        <div key={current.id} className="shelf-caption" aria-live="polite">
          <h1 title={current.title}>{current.title}</h1>
          <p>{[members.length > 1 && activeFormat, current.shelf, current.author, seriesLabel(current), tr("{0} стр.", current.pageCount), progress(current) ? tr("прочитано {0}%", progress(current)) : tr("новая")].filter(Boolean).join("  ·  ")}</p>
          {progress(current) > 0 && <div className="shelf-progress" aria-hidden="true">
            <span style={{ width: Math.min(100, progress(current)) + "%" }} />
          </div>}
        </div>
      )}

      {ready && !caseView && (empty || (!listView && current)) && !inspecting && (
        <div className="shelf-rail" data-empty={empty} inert={opening}>
          {visible.length > 1 && <>
            <button className="icon-btn" disabled={index <= 0} onClick={() => setSelected(visible[index - 1].id)}
              title={tr("Предыдущая книга")} aria-label={tr("Предыдущая книга")}><ChevronLeft size={20} /></button>
            <span className="shelf-counter" aria-live="polite">
              {index + 1} <span>/</span> {visible.length}
            </span>
            <button className="icon-btn" disabled={index >= visible.length - 1} onClick={() => setSelected(visible[index + 1].id)}
              title={tr("Следующая книга")} aria-label={tr("Следующая книга")}><ChevronRight size={20} /></button>
          </>}
          <button className="inspect-trigger" ref={inspectButton} onClick={() => {
            setSortOpen(false);
            if (current) setSelected(current.id);
            setInspection(current?.id ?? "");
          }}>
            <Rotate3D size={17} /> {tr("Осмотреть")}
          </button>
          {current && <button className="icon-btn" title={tr("Переместить на полку")} aria-label={tr("Переместить на полку")}
            onClick={() => setMoveIds([current.id])}><FolderInput size={17} /></button>}
        </div>
      )}

      {inspecting && (
        <section className="shelf-inspection" aria-label={tr("Осмотр книги")}>
          <h1>{current?.title ?? "Bookworm"}</h1>
          <p>{tr("Вращайте книгу мышью, пальцем или стрелками")}</p>
          <div className="shelf-actions shelf-buttons">
            <button className="icon-btn" title={tr("Повернуть влево")} aria-label={tr("Повернуть влево")}
              onClick={() => shelf.current?.rotate(-Math.PI / 4)}><ChevronLeft size={20} /></button>
            <button className="icon-btn" title={tr("Показать обложку")} aria-label={tr("Показать обложку")}
              onClick={() => shelf.current?.resetRotation()}><RotateCcw size={18} /></button>
            <button className="icon-btn" title={tr("Повернуть вправо")} aria-label={tr("Повернуть вправо")}
              onClick={() => shelf.current?.rotate(Math.PI / 4)}><ChevronRight size={20} /></button>
            <button ref={closeInspection} className="binding-button" onClick={finishInspection}>
              <X size={16} /> {tr("На полку")}
            </button>
          </div>
        </section>
      )}

      {listView && !empty && (
        <ul className="thin-scroll relative z-10 mx-auto w-full max-w-3xl flex-1 space-y-2 overflow-y-auto px-4 pb-8">
          {visible.slice(0, listLimit).map((b, i) => (
            <li key={b.id} className="rise flex items-center gap-2" style={{ animationDelay: `${Math.min(i, 8) * 40}ms` }}>
              <button
                className="flex min-w-0 flex-1 cursor-pointer items-center gap-4 rounded-2xl border border-white/10 p-3 text-left hover:bg-white/5"
                onClick={() => open(b.id)}
              >
                <span className="h-16 w-11 flex-none rounded-r-md border-l-4 border-black/40 shadow-lg" style={{ background: b.color }} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-['Playfair_Display'] text-lg">{b.title}</span>
                  <span className="block truncate text-sm text-white/45">
                    {[groups.members.get(b.id)!.length > 1 && groups.selected.get(b.id)?.format?.toUpperCase(), b.author, seriesLabel(b), tr("{0} стр.", b.pageCount)].filter(Boolean).join(" · ")}
                  </span>
                  <span className="block truncate text-xs text-[#ebd4a1]">
                    {[...(b.collections ?? []), ...(b.genres ?? []), ...(b.tags ?? []).map(t => "#" + t)].join(" · ")}
                  </span>
                  <span className="mt-2 block h-1 rounded-full bg-white/10">
                    <span className="block h-full rounded-full bg-[#c4a362]" style={{ width: `${progress(b)}%` }} />
                  </span>
                </span>
              </button>
              {deskEnabled && !choose && <button className="btn-ghost hidden lg:block" title={tr("На стол")} aria-label={tr("На стол") + " · " + b.title}
                onClick={() => navigate(router, deskPath(groups.selected.get(b.id)?.id ?? b.id))}><LampDesk size={18}/></button>}
              {groups.members.get(b.id)!.length > 1 && <button className="btn-ghost" aria-label={tr("Форматы книги") + " · " + b.title}
                onClick={() => { setSelected(b.id); setPanel("formats"); }}>{groups.members.get(b.id)!.length}×</button>}
              <button className="icon-btn" aria-label={tr("Изменить") + " · " + b.title}
                onClick={() => { setSelected(b.id); setDirtyEdit(false); setPanel("edit"); }}><Pencil size={17} /></button>
            </li>
          ))}
          {visible.length > listLimit && <li className="text-center">
            <button className="btn-ghost" onClick={() => setListLimit(n => n + 100)}>
              {tr("Показать ещё")} · {listLimit} / {visible.length}
            </button>
          </li>}
        </ul>
      )}

      {empty && !inspecting && (
        <section className="shelf-welcome rise">
          <div className="shelf-caption">
            <h1>{holidays.enabled ? tr("С Новым годом!") : tr("Ваша книга в 3D")}</h1>
            <p title={tr("Перетащите сюда PDF, EPUB, FB2, TXT или CBZ либо выберите файл на устройстве.")}>PDF · EPUB · FB2 · TXT · CBZ</p>
          </div>
          <div className="shelf-actions">
            <div className="shelf-buttons">
              <button className="binding-button" onClick={() => fileInput.current?.click()}>
                {tr("Выбрать книги")}
              </button>
              <button className="btn-ghost" onClick={addDemo}>
                {tr("Поставить на полку демо-книгу")}
              </button>
            </div>
            {!canSync ? null : cloud ? <p className="shelf-sync"><span>{tr("Облачная библиотека подключена")}</span> · {tr("Добавьте тот же файл для синхронизации пометок.")}</p> :
            <button className="shelf-sync cursor-pointer underline underline-offset-4" onClick={() => setPanel("sync")}>
              {isStatic ? tr("Синхронизация между устройствами") : tr("У меня уже есть код библиотеки")}
            </button>}
          </div>
        </section>
      )}

      {!caseView && !empty && books !== null && !current && <p className="shelf-caption">{tr("Ничего не найдено")}</p>}
      {books === null && <p className="absolute inset-x-0 top-1/2 animate-pulse text-center text-white/40">{tr("Зажигаем лампу…")}</p>}

      {!caseView && !inspecting && !listView && current && (
        <footer
          inert={opening} className="shelf-actions shelf-buttons"
        >
          <button className="icon-btn" onClick={() => { setDirtyEdit(false); setPanel("edit"); }} aria-label={tr("Изменить обложку и название")} title={tr("Изменить")}>
            <Pencil size={18} />
          </button>
          <button className="binding-button" onClick={() => open(current.id)}>
            <BookOpen size={18} /> {choose ? tr("На стол") : current.lastOpenedAt ? tr("Продолжить чтение") : tr("Открыть книгу")}
          </button>
          {deskEnabled && !choose && <button className="btn-ghost hidden items-center gap-2 lg:flex"
            onClick={() => navigate(router, deskPath(groups.selected.get(current.id)?.id ?? current.id))}>
            <LampDesk size={18}/>{tr("На стол")}
          </button>}
          {members.length > 1 ? <button className="btn-ghost" aria-label={tr("Форматы книги")}
            onClick={() => { setSelected(current.id); setPanel("formats"); }}>{activeFormat} ▾</button> :
          <button className="icon-btn" onClick={() => setPanel("delete")} aria-label={tr("Удалить")} title={tr("Удалить")}>
            <Trash2 size={18} />
          </button>}
        </footer>
      )}

      {moveIds && <MoveDialog names={names} count={moveIds.length} busy={moving} error={moveError}
        onClose={() => { setMoveIds(null); setMoveError(""); }} onSave={move} />}
      {dragging && (
        <div className="pointer-events-none absolute inset-3 z-30 flex items-center justify-center rounded-3xl border-2 border-dashed border-[#c4a362] bg-black/70 font-['Playfair_Display'] text-3xl">
          {tr("Отпустите — переплетём")}
        </div>
      )}

      </div>
      {collecting && <p role="status" className="glass fixed bottom-6 left-1/2 z-40 -translate-x-1/2 rounded-xl p-4">{tr("Собираем файлы…")}</p>}
      {queue.batch && <ImportQueue batch={queue.batch} cancel={queue.cancel} close={queue.close} retry={startImport} />}
      {(panel === "sources" || panel === "collections") && <Modal title={tr("Библиотека")} onClose={() => setPanel(null)}>
        <div className="mb-4 flex gap-1 rounded-xl bg-black/30 p-1 text-sm">
          {(["collections", "sources"] as const).map(tab => <button key={tab} aria-pressed={panel === tab}
            className="flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-lg py-2 aria-pressed:bg-[#e8c98d] aria-pressed:text-[#241204]"
            onClick={() => setPanel(tab)}>{tab === "collections" ? <><Tags size={16} />{tr("Коллекции")}</>
              : <><FolderSync size={16} />{tr("Источники")}</>}</button>)}
        </div>
        {panel === "sources" ? <Sources sources={sources} start={startImport} /> :
          <CollectionFilters books={searched} library={books ?? []} manage={() => setPanel("duplicates")} current={filters} organize={organize} apply={next => {
            setClock(Date.now());
            if (next.name) { setScope(null); setQuery(null); }
            setFilters(next);
            if (next.series) setSort("series");
            setSelected(null);
            setPanel(null);
          }} />}
      </Modal>}
      {panel === "bulk" && books && <BulkClassification books={books} ids={bulkIds} refresh={refresh}
        close={done => { setPanel(null); if (done) setRevision(r => r + 1); }} />}
      {queue.notice && !panel && <p role="status" className="glass pointer-events-none fixed left-1/2 top-16 z-40 max-w-[90vw] -translate-x-1/2 truncate rounded-full px-4 py-2 text-sm">{queue.notice}</p>}
      {panel === "backup" && <LibraryBackup last={reminder.last} onExport={reminder.exported} onRestore={reminder.later} onClose={() => setPanel(null)} onLamp={setLamp} refresh={refresh} count={(records?.length ?? 0) + archived.length} />}

      {error && (
        <div className="glass rise fixed left-1/2 top-16 z-40 flex w-[min(440px,92vw)] -translate-x-1/2 items-center gap-2 rounded-2xl py-2 pl-4 pr-2 text-sm text-red-200">
          <span className="flex-1">{tr(error)}</span>
          <button className="icon-btn" onClick={() => setError("")} aria-label={tr("Закрыть")}>
            <X size={16} />
          </button>
        </div>
      )}

      {panel === "notes" && books && <Notebook books={records ?? []} archived={archived} refresh={refresh} onClose={() => setPanel(null)} />}
      {process.env.NEXT_PUBLIC_BOOKWORM_PRIVATE !== "true" && panel === "sync" && <SyncDialog input={syncInput} setInput={setSyncInput} onClose={() => {
        if (isStatic && cloud !== !!cloudCode()) return location.reload();
        setPanel(null);
        setSyncInput("");
        void refresh();
      }} />}
      <AppUpdate available={!panel && !importing && !moving && !moveIds && !dragging && !opening && !inspecting && !error && !queue.notice} settings={false} />
      {panel === "info" && (
        <Modal title="Bookworm" onClose={() => setPanel(null)}>
          <ul className="space-y-2 text-sm text-white/70">
            <li>{tr("← → или свайп — выбрать книгу, Enter или клик — открыть.")}</li>
            <li>{tr("Перетащите книги или папку сюда. До 300 МБ на книгу.")}</li>
            <li>{tr("Внутри: тяните страницу за край, выделяйте текст, рисуйте, ставьте закладки и заметки.")}</li>
            {canSync && <li>{tr("Значок устройств вверху — синхронизация по коду библиотеки.")}</li>}
          </ul>
          <NewYearSetting {...holidays} />
          <AppUpdate available={!importing && !moving && !opening} settings />
          <Privacy books={records ?? []} sync={() => setPanel("sync")} />
          <InstallApp />
        </Modal>
      )}
      {panel === "duplicates" && <Duplicates books={books ?? []} archived={archived} refresh={refresh}
        close={() => setPanel("collections")} />}
      {process.env.NEXT_PUBLIC_BOOKWORM_PRIVATE !== "true" && panel === "metadata" && current && <Metadata key={current.id} book={current} refresh={refresh}
        close={() => setPanel("edit")} />}
      {formatCard && <Formats key={formatCard.id} members={groups.members.get(formatCard.id)!}
        selected={groups.selected.get(formatCard.id)!} cards={groups.cards} refresh={refresh} close={() => setPanel(null)} />}
      {panel === "edit" && current && (
        <Modal title={tr("Переплёт")} onClose={() => setPanel(null)}>
          <button className="btn-ghost mb-2 w-full disabled:opacity-40" disabled={dirtyEdit} onClick={() => { setSelected(current.id); setPanel("formats"); }}>
            {tr("Форматы книги")}{activeFormat && " · " + activeFormat}{members.length > 1 && " +" + (members.length - 1)}
          </button>
          {!privateEdition && <button className="btn-ghost mb-3 w-full disabled:opacity-40" disabled={dirtyEdit} onClick={() => setPanel("metadata")}>{tr("Заполнить метаданные")}</button>}
          <form onChange={() => setDirtyEdit(true)} action={saveEdit} className="space-y-3">
            <input name="title" className="field" defaultValue={current.title} placeholder={tr("Название")} required maxLength={240} />
            <input name="author" className="field" defaultValue={current.author} placeholder={tr("Автор")} maxLength={120} />
            <Publication details={current} />
            <EditClassification book={current} books={books ?? []} />
            <fieldset className="flex flex-wrap gap-2 py-2">
              {COVER_COLORS.map((c) => (
                <label key={c} className="cursor-pointer">
                  <input type="radio" aria-label={tr("Цвет") + " " + c} name="color" value={c} defaultChecked={c === current.color} className="peer sr-only" />
                  <span
                    className="block h-9 w-9 rounded-full border-2 border-transparent peer-checked:border-[#f3d99a] peer-focus-visible:border-white"
                    style={{ background: c }}
                  />
                </label>
              ))}
            </fieldset>
            <button className="btn-gold w-full">{tr("Сохранить")}</button>
          </form>
        </Modal>
      )}
      {panel === "delete" && current && members.length === 1 && (
        <Modal title={tr("Убрать с полки?")} onClose={() => setPanel(null)}>
          <p className="mb-2 text-sm">{tr("Ссылки в выписках станут недоступны до возврата файла.")}</p>
          <p className="mb-5 text-sm text-white/65">
            {savedCode() ? tr("Удалить «{0}» с этого устройства? Синхронизированные пометки и прогресс сохранятся. Чтобы вернуть их, добавьте тот же файл.", current.title) : tr("«{0}» будет удалена вместе с закладками и заметками {1}.", current.title, tr("в этом браузере"))}
          </p>
          <div className="flex justify-end gap-2">
            <button className="btn-ghost" onClick={() => setPanel(null)}>
              {tr("Оставить")}
            </button>
            <button
              className="cursor-pointer rounded-full bg-red-800 px-5 py-2 font-bold"
              onClick={async () => {
                setPanel(null);
                try {
                  const { edits } = await createJournal(current.id, () => {}, () => {});
                  if (edits.length) throw new Error(tr("Откройте «{0}» и дождитесь сохранения пометок.", current.title));
                  await deleteBook(current.id);
                } catch (e) { setError((e as Error).message); }
                await refresh();
              }}
            >
              {tr("Удалить")}
            </button>
          </div>
        </Modal>
      )}
    </main>
  );
}
